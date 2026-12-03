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
import java.nio.charset.StandardCharsets;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.TimeUnit;

/**
 * Lokale KI für „Frag den Geist“: Sprachmodell (GGUF) im Hintergrund laden (KiDownload) und auf dem Gerät rechnen.
 * Das Modell liegt in noBackupFiles/ki (keine Sicherung in die Cloud). Nichts verlässt das Gerät,
 * außer dem einmaligen Download des Modells.
 */
@CapacitorPlugin(name = "Ki")
public class KiPlugin extends Plugin {

    /** ab 8 GB Arbeitsspeicher (Geräte mit 8 GB melden rund 7,3 GB) */
    private static final long MIN_RAM = 7_000_000_000L;
    private static final int CTX = 2048;

    private final ExecutorService worker = Executors.newSingleThreadExecutor();
    private volatile boolean inited = false;
    private volatile String loadedPath = null;

    @Override
    public void load() {
        KiDownload.listener = new KiDownload.Listener() {
            @Override
            public void progress(long loaded, long total) {
                JSObject e = new JSObject();
                e.put("loaded", loaded);
                e.put("total", total);
                notifyListeners("kiDownload", e);
            }

            @Override
            public void done(String error, boolean paused) {
                JSObject e = new JSObject();
                e.put("error", error);
                e.put("paused", paused);
                e.put("loaded", KiDownload.loaded);
                e.put("total", KiDownload.total);
                notifyListeners("kiDownloadDone", e);
            }
        };
    }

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

    /** Modell für den Chat: das aktuelle, sonst das bisherige (bis das neue geladen ist) */
    private File usable(String id, long size) {
        File m = KiDownload.model(getContext(), id);
        if (m.exists() && (size <= 0 || m.length() == size)) return m;
        return KiDownload.other(getContext(), id);
    }

    @PluginMethod
    public void status(PluginCall call) {
        long size = call.getData().optLong("size", 0L);
        String id = call.getString("id", "modell");
        Context c = getContext();
        JSObject r = new JSObject();
        String reason = unsupportedReason();
        r.put("supported", reason == null);
        if (reason != null) r.put("reason", reason);
        r.put("ramGb", Math.round(totalRam() / 1e8) / 10.0);
        r.put("freeGb", Math.round(KiDownload.dir(c).getUsableSpace() / 1e8) / 10.0);
        File m = KiDownload.model(c, id);
        r.put("installed", m.exists() && (size <= 0 || m.length() == size));
        r.put("otherInstalled", KiDownload.other(c, id) != null);
        File part = KiDownload.part(c, id);
        r.put("partBytes", part.exists() ? part.length() : 0);
        r.put("downloading", KiDownload.running);
        r.put("dlLoaded", KiDownload.loaded);
        r.put("dlTotal", KiDownload.total > 0 ? KiDownload.total : size);
        r.put("error", KiDownload.error);
        r.put("loaded", KiNative.AVAILABLE && inited && KiNative.loaded());
        r.put("abi", Build.SUPPORTED_ABIS.length > 0 ? Build.SUPPORTED_ABIS[0] : "");
        call.resolve(r);
    }

    /** Download im Hintergrund starten oder fortsetzen; kehrt sofort zurück */
    @PluginMethod
    public void download(PluginCall call) {
        String url = call.getString("url");
        String sha = call.getString("sha256", "");
        long size = call.getData().optLong("size", 0L);
        String id = call.getString("id", "modell");
        if (url == null || !url.startsWith("https://huggingface.co/")) {
            call.reject("Download-Adresse nicht erlaubt");
            return;
        }
        if (KiDownload.running) { call.resolve(); return; }
        boolean removedOld = false;
        try {
            // zu wenig Platz für ein neues Modell: das bisherige zuerst entfernen, dann das neue laden
            Context c = getContext();
            File part = KiDownload.part(c, id);
            long need = Math.max(0, size - (part.exists() ? part.length() : 0)) + 300_000_000L;
            if (size > 0 && KiDownload.dir(c).getUsableSpace() < need && KiDownload.other(c, id) != null) {
                if (KiNative.AVAILABLE) KiNative.stop();
                worker.submit(() -> {
                    if (KiNative.AVAILABLE && inited) KiNative.unload();
                    loadedPath = null;
                }).get(15, TimeUnit.SECONDS);
                File[] fs = KiDownload.dir(c).listFiles();
                if (fs != null) for (File f : fs) {
                    if (f.getName().endsWith(".gguf") && !f.getName().equals(id + ".gguf")) { //noinspection ResultOfMethodCallIgnored
                        f.delete(); }
                }
                removedOld = true;
            }
            KiDownload.start(c, url, sha, size, id);
            JSObject r = new JSObject();
            r.put("removedOld", removedOld);
            call.resolve(r);
        } catch (Exception e) {
            call.reject(e.getMessage() != null ? e.getMessage() : "Download lässt sich nicht starten");
        }
    }

    /** Pausieren: Geladenes bleibt, „Fortsetzen“ lädt den Rest */
    @PluginMethod
    public void pause(PluginCall call) {
        KiDownload.pause(getContext());
        call.resolve();
    }

    @PluginMethod
    public void remove(PluginCall call) {
        KiDownload.pause(getContext());
        worker.execute(() -> {
            if (KiNative.AVAILABLE && inited) KiNative.unload();
            loadedPath = null;
            File[] fs = KiDownload.dir(getContext()).listFiles();
            if (fs != null) for (File f : fs) { //noinspection ResultOfMethodCallIgnored
                f.delete(); }
            call.resolve();
        });
    }

    @PluginMethod
    public void unload(PluginCall call) {
        if (KiNative.AVAILABLE) KiNative.stop();
        worker.execute(() -> {
            if (KiNative.AVAILABLE && inited) KiNative.unload();
            loadedPath = null;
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
        final File model = usable(call.getString("modelId", "modell"), call.getData().optLong("size", 0L));
        if (model == null) { call.reject("Das Sprachmodell ist noch nicht geladen"); return; }
        final int id = call.getInt("id", 0);
        final int maxTokens = call.getInt("maxTokens", 260);
        final float temp = (float) call.getData().optDouble("temperature", 0.3);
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
                String path = model.getAbsolutePath();
                // nach einem Modellwechsel das neue laden
                if (!KiNative.loaded() || !path.equals(loadedPath)) {
                    KiNative.unload();
                    String err = KiNative.load(path, CTX, threads());
                    if (err != null) { loadedPath = null; call.reject(err); return; }
                    loadedPath = path;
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
        KiDownload.listener = null;
        worker.shutdown();
        super.handleOnDestroy();
    }
}
