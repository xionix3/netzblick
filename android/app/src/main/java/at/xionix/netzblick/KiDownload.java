package at.xionix.netzblick;

import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.app.job.JobInfo;
import android.app.job.JobScheduler;
import android.content.ComponentName;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.os.Build;

import androidx.core.app.NotificationCompat;

import java.io.File;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.io.InputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.security.MessageDigest;
import java.util.Locale;
import java.util.concurrent.atomic.AtomicBoolean;
import java.util.concurrent.locks.ReentrantLock;

/**
 * Download des KI-Modells im Hintergrund, mit Fortsetzen, Pausieren und Benachrichtigung.
 * Ab Android 14 als vom Nutzer gestartete Datenübertragung (JobScheduler, läuft auch bei geschlossener App),
 * davor in einem eigenen Thread der App. Jede Modellversion hat ihre eigene Datei (&lt;id&gt;.gguf);
 * die bisherige bleibt nutzbar, bis die neue fertig und geprüft ist.
 */
final class KiDownload {

    interface Listener {
        void progress(long loaded, long total);
        void done(String error, boolean paused);
    }

    static final String CHANNEL = "ki";
    static final int NOTE_ID = 4740;
    static final int JOB_ID = 4741;
    static final String ACTION_PAUSE = "at.xionix.netzblick.KI_PAUSE";
    private static final String PREFS = "netzblick_ki";

    static volatile boolean running = false;
    static volatile boolean paused = false;
    static volatile long loaded = 0;
    static volatile long total = 0;
    static volatile String error = null;
    static volatile Listener listener = null;
    static final AtomicBoolean cancel = new AtomicBoolean(false);
    private static final ReentrantLock lock = new ReentrantLock();

    private KiDownload() {}

    static File dir(Context c) {
        File d = new File(c.getNoBackupFilesDir(), "ki");
        //noinspection ResultOfMethodCallIgnored
        d.mkdirs();
        return d;
    }

    static File model(Context c, String id) { return new File(dir(c), id + ".gguf"); }
    static File part(Context c, String id) { return new File(dir(c), id + ".gguf.part"); }

    /** neueste vorhandene Modelldatei außer der angegebenen (älteres Modell bis zum Wechsel) */
    static File other(Context c, String id) {
        File best = null;
        File[] fs = dir(c).listFiles();
        if (fs == null) return null;
        for (File f : fs) {
            if (!f.getName().endsWith(".gguf") || f.getName().equals(id + ".gguf")) continue;
            if (best == null || f.lastModified() > best.lastModified()) best = f;
        }
        return best;
    }

    static SharedPreferences prefs(Context c) {
        return c.getSharedPreferences(PREFS, Context.MODE_PRIVATE);
    }

    /** Download starten oder fortsetzen. Wirft bei zu wenig Speicher. */
    static void start(Context c, String url, String sha, long size, String id) throws Exception {
        long have = part(c, id).exists() ? part(c, id).length() : 0;
        if (size > 0 && dir(c).getUsableSpace() < (size - have) + 300_000_000L) {
            throw new Exception("Zu wenig freier Speicher: es braucht etwa " + Math.round((size - have) / 1e8) / 10.0 + " GB");
        }
        prefs(c).edit().putString("url", url).putString("sha", sha).putLong("size", size).putString("id", id).apply();
        cancel.set(false);
        paused = false;
        error = null;
        total = size;
        loaded = have;
        running = true;
        notifyProgress(c);
        if (Build.VERSION.SDK_INT >= 34) {
            JobScheduler js = (JobScheduler) c.getSystemService(Context.JOB_SCHEDULER_SERVICE);
            JobInfo job = new JobInfo.Builder(JOB_ID, new ComponentName(c, KiDownloadJob.class))
                .setUserInitiated(true)
                .setRequiredNetworkType(JobInfo.NETWORK_TYPE_ANY)
                .setEstimatedNetworkBytes(Math.max(0, size - have), 0)
                .build();
            if (js.schedule(job) != JobScheduler.RESULT_SUCCESS) {
                running = false;
                throw new Exception("Download lässt sich nicht starten");
            }
        } else {
            Context app = c.getApplicationContext();
            new Thread(() -> run(app), "ki-download").start();
        }
    }

    /** Pausieren: bisher Geladenes bleibt, „Fortsetzen“ lädt nur den Rest */
    static void pause(Context c) {
        paused = true;
        cancel.set(true);
        if (Build.VERSION.SDK_INT >= 34) {
            JobScheduler js = (JobScheduler) c.getSystemService(Context.JOB_SCHEDULER_SERVICE);
            js.cancel(JOB_ID);
        }
    }

    /** Eigentlicher Download (im Job oder Thread). true = fertig und geprüft. */
    static boolean run(Context c) {
        lock.lock();
        try {
            SharedPreferences p = prefs(c);
            String url = p.getString("url", null);
            String sha = p.getString("sha", "").toLowerCase(Locale.ROOT);
            long size = p.getLong("size", 0);
            String id = p.getString("id", null);
            if (url == null || id == null) { finish(c, "Kein Download geplant", false); return false; }
            // schon fertig (z. B. ein früherer Lauf hat gerade abgeschlossen)?
            File done = model(c, id);
            if (done.exists() && (size <= 0 || done.length() == size)) { finish(c, null, false); return true; }
            running = true;
            try {
                fetch(c, url, sha, size, id);
                finish(c, null, false);
                return true;
            } catch (Exception e) {
                if (cancel.get()) finish(c, null, true);
                else finish(c, e.getMessage() != null ? e.getMessage() : "Download fehlgeschlagen", false);
                return false;
            }
        } finally {
            lock.unlock();
        }
    }

    private static void fetch(Context c, String url, String sha, long size, String id) throws Exception {
        File part = part(c, id);
        long have = part.exists() ? part.length() : 0;
        if (size > 0 && have > size) { //noinspection ResultOfMethodCallIgnored
            part.delete();
            have = 0;
        }
        MessageDigest md = MessageDigest.getInstance("SHA-256");
        byte[] buf = new byte[1 << 16];
        if (have > 0) {
            try (InputStream in = new FileInputStream(part)) {
                int n;
                while ((n = in.read(buf)) > 0) {
                    if (cancel.get()) throw new Exception("pausiert");
                    md.update(buf, 0, n);
                }
            }
        }
        HttpURLConnection con = (HttpURLConnection) new URL(url).openConnection();
        con.setConnectTimeout(20000);
        con.setReadTimeout(60000);
        con.setInstanceFollowRedirects(true);
        con.setRequestProperty("User-Agent", "Netzblick");
        if (have > 0) con.setRequestProperty("Range", "bytes=" + have + "-");
        int code = con.getResponseCode();
        if (code == 200 && have > 0) {
            have = 0;
            md.reset();
        } else if (code != 200 && code != 206) {
            throw new Exception("Download fehlgeschlagen (HTTP " + code + ")");
        }
        total = size > 0 ? size : have + Math.max(0, con.getContentLengthLong());
        loaded = have;
        long last = 0;
        try (InputStream in = con.getInputStream(); FileOutputStream out = new FileOutputStream(part, have > 0)) {
            int n;
            while ((n = in.read(buf)) > 0) {
                if (cancel.get()) throw new Exception("pausiert");
                out.write(buf, 0, n);
                md.update(buf, 0, n);
                loaded += n;
                long now = System.currentTimeMillis();
                if (now - last > 700) {
                    last = now;
                    notifyProgress(c);
                    Listener l = listener;
                    if (l != null) l.progress(loaded, total);
                }
            }
        } finally {
            con.disconnect();
        }
        if (size > 0 && loaded != size) throw new Exception("Download unvollständig, bitte fortsetzen");
        StringBuilder hex = new StringBuilder();
        for (byte b : md.digest()) hex.append(String.format(Locale.ROOT, "%02x", b));
        if (!sha.isEmpty() && !sha.equals(hex.toString())) {
            //noinspection ResultOfMethodCallIgnored
            part.delete();
            throw new Exception("Prüfsumme stimmt nicht, Datei verworfen");
        }
        File m = model(c, id);
        //noinspection ResultOfMethodCallIgnored
        m.delete();
        if (!part.renameTo(m)) throw new Exception("Modell lässt sich nicht speichern");
        // ältere Modelle und angefangene Downloads anderer Versionen entfernen
        File[] fs = dir(c).listFiles();
        if (fs != null) for (File f : fs) if (!f.equals(m)) { //noinspection ResultOfMethodCallIgnored
            f.delete(); }
    }

    private static void finish(Context c, String err, boolean wasPaused) {
        running = false;
        error = err;
        paused = wasPaused;
        NotificationManager nm = (NotificationManager) c.getSystemService(Context.NOTIFICATION_SERVICE);
        ensureChannel(c);
        if (wasPaused) {
            nm.notify(NOTE_ID, base(c).setContentTitle("KI-Modell pausiert")
                .setContentText(pct() + " geladen. In Netzblick fortsetzen.").setAutoCancel(true).build());
        } else if (err == null) {
            nm.notify(NOTE_ID, base(c).setSmallIcon(R.drawable.ic_stat_netzblick).setContentTitle("Der Geist ist bereit")
                .setContentText("Das Sprachmodell ist geladen. Frag den Geist jetzt alles zu deinem Strom.").setAutoCancel(true).build());
        } else {
            nm.notify(NOTE_ID, base(c).setContentTitle("KI-Modell nicht fertig geladen")
                .setContentText(err + ". In Netzblick fortsetzen.").setAutoCancel(true).build());
        }
        Listener l = listener;
        if (l != null) l.done(err, wasPaused);
    }

    private static String pct() {
        return total > 0 ? Math.round(loaded * 100.0 / total) + " %" : "Ein Teil";
    }

    static void ensureChannel(Context c) {
        if (Build.VERSION.SDK_INT < 26) return;
        NotificationManager nm = (NotificationManager) c.getSystemService(Context.NOTIFICATION_SERVICE);
        if (nm.getNotificationChannel(CHANNEL) != null) return;
        NotificationChannel ch = new NotificationChannel(CHANNEL, "KI-Modell laden", NotificationManager.IMPORTANCE_LOW);
        ch.setDescription("Fortschritt beim Laden des Sprachmodells für den KI-Chat");
        nm.createNotificationChannel(ch);
    }

    static NotificationCompat.Builder base(Context c) {
        ensureChannel(c);
        Intent open = c.getPackageManager().getLaunchIntentForPackage(c.getPackageName());
        PendingIntent pi = open != null ? PendingIntent.getActivity(c, 0, open, PendingIntent.FLAG_IMMUTABLE | PendingIntent.FLAG_UPDATE_CURRENT) : null;
        NotificationCompat.Builder b = new NotificationCompat.Builder(c, CHANNEL)
            .setSmallIcon(R.drawable.ic_stat_netzblick)
            .setOnlyAlertOnce(true)
            .setPriority(NotificationCompat.PRIORITY_LOW);
        if (pi != null) b.setContentIntent(pi);
        return b;
    }

    /** Fortschritt mit „Pausieren“ */
    static android.app.Notification progressNotification(Context c) {
        int p = total > 0 ? (int) Math.min(100, loaded * 100 / total) : 0;
        PendingIntent pause = PendingIntent.getBroadcast(c, 1, new Intent(c, KiActionReceiver.class).setAction(ACTION_PAUSE),
            PendingIntent.FLAG_IMMUTABLE | PendingIntent.FLAG_UPDATE_CURRENT);
        return base(c)
            .setContentTitle("KI-Modell wird geladen")
            .setContentText(String.format(Locale.GERMAN, "%.1f von %.1f GB", loaded / 1e9, total / 1e9))
            .setProgress(100, p, total <= 0)
            .setOngoing(true)
            .addAction(0, "Pausieren", pause)
            .build();
    }

    static void notifyProgress(Context c) {
        try {
            NotificationManager nm = (NotificationManager) c.getSystemService(Context.NOTIFICATION_SERVICE);
            nm.notify(NOTE_ID, progressNotification(c));
        } catch (SecurityException ignored) {
            // ohne Erlaubnis für Benachrichtigungen läuft der Download trotzdem
        }
    }
}
