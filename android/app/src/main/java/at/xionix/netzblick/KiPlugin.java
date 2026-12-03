package at.xionix.netzblick;

import android.app.ActivityManager;
import android.content.Context;
import android.os.Build;

import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

import org.json.JSONObject;

import java.io.File;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.io.InputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.util.Locale;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.atomic.AtomicBoolean;

/**
 * Lokale KI für „Frag den Geist“: Sprachmodell (GGUF) laden, prüfen und auf dem Gerät rechnen.
 * Das Modell liegt in noBackupFiles (keine Sicherung in die Cloud). Nichts verlässt das Gerät,
 * außer dem einmaligen Download des Modells.
 */
@CapacitorPlugin(name = "Ki")
public class KiPlugin extends Plugin {

    /** ab 8 GB Arbeitsspeicher (Geräte mit 8 GB melden rund 7,3 GB) */
    private static final long MIN_RAM = 7_000_000_000L;
    private static final int CTX = 2048;

    private final ExecutorService worker = Executors.newSingleThreadExecutor();
    private final AtomicBoolean downloading = new AtomicBoolean(false);
    private final AtomicBoolean cancelDownload = new AtomicBoolean(false);
    private volatile boolean inited = false;

    private File dir() {
        File d = new File(getContext().getNoBackupFilesDir(), "ki");
        //noinspection ResultOfMethodCallIgnored
        d.mkdirs();
        return d;
    }

    private File model() { return new File(dir(), "modell.gguf"); }
    private File part() { return new File(dir(), "modell.gguf.part"); }

    private long totalRam() {
        ActivityManager am = (ActivityManager) getContext().getSystemService(Context.ACTIVITY_SERVICE);
        ActivityManager.MemoryInfo mi = new ActivityManager.MemoryInfo();
        am.getMemoryInfo(mi);
        return mi.totalMem;
    }

    private String unsupportedReason() {
        if (!KiNative.AVAILABLE) return "Auf diesem Gerät gibt es nur den Daten-Chat (Prozessor wird nicht unterstützt).";
        if (totalRam() < MIN_RAM) return "Für den KI-Chat braucht es ein Gerät mit mindestens 8 GB Arbeitsspeicher; hier antwortet der Daten-Chat.";
        return null;
    }

    @PluginMethod
    public void status(PluginCall call) {
        long size = call.getLong("size", 0L);
        JSObject r = new JSObject();
        String reason = unsupportedReason();
        r.put("supported", reason == null);
        if (reason != null) r.put("reason", reason);
        r.put("ramGb", Math.round(totalRam() / 1e8) / 10.0);
        r.put("freeGb", Math.round(dir().getUsableSpace() / 1e8) / 10.0);
        r.put("installed", model().exists() && (size <= 0 || model().length() == size));
        r.put("partBytes", part().exists() ? part().length() : 0);
        r.put("downloading", downloading.get());
        r.put("loaded", KiNative.AVAILABLE && inited && KiNative.loaded());
        r.put("abi", Build.SUPPORTED_ABIS.length > 0 ? Build.SUPPORTED_ABIS[0] : "");
        call.resolve(r);
    }

    @PluginMethod
    public void download(PluginCall call) {
        final String url = call.getString("url");
        final String sha = call.getString("sha256", "").toLowerCase(Locale.ROOT);
        final long size = call.getLong("size", 0L);
        if (url == null || !url.startsWith("https://huggingface.co/")) {
            call.reject("Download-Adresse nicht erlaubt");
            return;
        }
        if (!downloading.compareAndSet(false, true)) {
            call.reject("Download läuft schon");
            return;
        }
        cancelDownload.set(false);
        new Thread(() -> {
            try {
                fetch(url, sha, size);
                call.resolve();
            } catch (Exception e) {
                call.reject(e.getMessage() != null ? e.getMessage() : "Download fehlgeschlagen");
            } finally {
                downloading.set(false);
            }
        }, "ki-download").start();
    }

    private void fetch(String url, String sha, long size) throws Exception {
        File part = part();
        long have = part.exists() ? part.length() : 0;
        if (size > 0 && have > size) { //noinspection ResultOfMethodCallIgnored
            part.delete(); have = 0; }
        if (size > 0 && dir().getUsableSpace() < (size - have) + 200_000_000L) {
            throw new Exception("Zu wenig freier Speicher: es braucht etwa " + Math.round(size / 1e8) / 10.0 + " GB");
        }
        MessageDigest md = MessageDigest.getInstance("SHA-256");
        byte[] buf = new byte[1 << 16];
        // vorhandenen Teil in die Prüfsumme nehmen (Fortsetzen nach Abbruch)
        if (have > 0) {
            try (InputStream in = new FileInputStream(part)) {
                int n;
                while ((n = in.read(buf)) > 0) md.update(buf, 0, n);
            }
        }
        HttpURLConnection c = (HttpURLConnection) new URL(url).openConnection();
        c.setConnectTimeout(20000);
        c.setReadTimeout(60000);
        c.setInstanceFollowRedirects(true);
        c.setRequestProperty("User-Agent", "Netzblick");
        if (have > 0) c.setRequestProperty("Range", "bytes=" + have + "-");
        int code = c.getResponseCode();
        if (code == 200 && have > 0) {
            // Server setzt nicht fort: von vorne
            have = 0;
            md.reset();
        } else if (code != 200 && code != 206) {
            throw new Exception("Download fehlgeschlagen (HTTP " + code + ")");
        }
        long total = size > 0 ? size : have + Math.max(0, c.getContentLengthLong());
        long loaded = have;
        long lastEvent = 0;
        try (InputStream in = c.getInputStream(); FileOutputStream out = new FileOutputStream(part, have > 0)) {
            int n;
            while ((n = in.read(buf)) > 0) {
                if (cancelDownload.get()) throw new Exception("Download abgebrochen");
                out.write(buf, 0, n);
                md.update(buf, 0, n);
                loaded += n;
                long now = System.currentTimeMillis();
                if (now - lastEvent > 400) {
                    lastEvent = now;
                    JSObject e = new JSObject();
                    e.put("loaded", loaded);
                    e.put("total", total);
                    notifyListeners("kiDownload", e);
                }
            }
        } finally {
            c.disconnect();
        }
        if (size > 0 && loaded != size) throw new Exception("Download unvollständig, bitte nochmal versuchen");
        StringBuilder hex = new StringBuilder();
        for (byte b : md.digest()) hex.append(String.format(Locale.ROOT, "%02x", b));
        if (!sha.isEmpty() && !sha.equals(hex.toString())) {
            //noinspection ResultOfMethodCallIgnored
            part.delete();
            throw new Exception("Prüfsumme stimmt nicht, Datei verworfen");
        }
        File m = model();
        //noinspection ResultOfMethodCallIgnored
        m.delete();
        if (!part.renameTo(m)) throw new Exception("Modell lässt sich nicht speichern");
        JSObject e = new JSObject();
        e.put("loaded", loaded);
        e.put("total", total);
        notifyListeners("kiDownload", e);
    }

    @PluginMethod
    public void cancelDownload(PluginCall call) {
        cancelDownload.set(true);
        call.resolve();
    }

    @PluginMethod
    public void remove(PluginCall call) {
        cancelDownload.set(true);
        worker.execute(() -> {
            if (KiNative.AVAILABLE && inited) KiNative.unload();
            //noinspection ResultOfMethodCallIgnored
            model().delete();
            //noinspection ResultOfMethodCallIgnored
            part().delete();
            call.resolve();
        });
    }

    @PluginMethod
    public void unload(PluginCall call) {
        if (KiNative.AVAILABLE) KiNative.stop();
        worker.execute(() -> {
            if (KiNative.AVAILABLE && inited) KiNative.unload();
            call.resolve();
        });
    }

    @PluginMethod
    public void stop(PluginCall call) {
        if (KiNative.AVAILABLE) KiNative.stop();
        call.resolve();
    }

    private static int threads() {
        int n = Runtime.getRuntime().availableProcessors();
        return n >= 6 ? 4 : Math.max(1, n - 1);
    }

    @PluginMethod
    public void generate(PluginCall call) {
        String reason = unsupportedReason();
        if (reason != null) { call.reject(reason); return; }
        if (!model().exists()) { call.reject("Das Sprachmodell ist noch nicht geladen"); return; }
        final int id = call.getInt("id", 0);
        final int maxTokens = call.getInt("maxTokens", 320);
        final float temp = call.getFloat("temperature", 0.4f);
        JSArray arr = call.getArray("messages");
        final String[] roles;
        final String[] contents;
        try {
            int n = arr.length();
            roles = new String[n];
            contents = new String[n];
            for (int i = 0; i < n; i++) {
                JSONObject m = arr.getJSONObject(i);
                roles[i] = m.optString("role", "user");
                contents[i] = m.optString("content", "");
            }
        } catch (Exception e) {
            call.reject("Nachrichten ungültig");
            return;
        }
        worker.execute(() -> {
            try {
                if (!inited) {
                    KiNative.init(getContext().getApplicationInfo().nativeLibraryDir);
                    inited = true;
                }
                if (!KiNative.loaded()) {
                    String err = KiNative.load(model().getAbsolutePath(), CTX, threads());
                    if (err != null) { call.reject(err); return; }
                }
                final StringBuilder text = new StringBuilder();
                String err = KiNative.generate(roles, contents, maxTokens, temp, bytes -> {
                    String t = new String(bytes, StandardCharsets.UTF_8);
                    text.append(t);
                    JSObject e = new JSObject();
                    e.put("id", id);
                    e.put("t", t);
                    notifyListeners("kiToken", e);
                });
                if (err != null) { call.reject(err); return; }
                JSObject r = new JSObject();
                r.put("text", text.toString());
                call.resolve(r);
            } catch (Throwable t) {
                call.reject("KI-Fehler: " + t.getMessage());
            }
        });
    }

    @Override
    protected void handleOnDestroy() {
        if (KiNative.AVAILABLE) KiNative.stop();
        worker.shutdown();
        super.handleOnDestroy();
    }
}
