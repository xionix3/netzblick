package at.xionix.netzblick;

import android.app.Activity;
import android.app.Dialog;
import android.content.ClipData;
import android.content.Intent;
import android.content.pm.ApplicationInfo;
import android.graphics.Bitmap;
import android.graphics.Color;
import android.net.Uri;
import android.os.Build;
import android.os.SystemClock;
import android.text.TextUtils;
import android.view.Gravity;
import android.view.KeyEvent;
import android.view.View;
import android.view.ViewGroup;
import android.view.WindowManager;
import android.webkit.CookieManager;
import android.webkit.JavascriptInterface;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceRequest;
import android.webkit.WebSettings;
import android.webkit.WebStorage;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.Button;
import android.widget.LinearLayout;
import android.widget.ProgressBar;
import android.widget.TextView;
import android.window.OnBackInvokedDispatcher;

import androidx.annotation.RequiresApi;
import androidx.core.content.FileProvider;
import androidx.core.graphics.Insets;
import androidx.core.view.ViewCompat;
import androidx.core.view.WindowInsetsCompat;
import androidx.core.view.WindowInsetsControllerCompat;
import androidx.webkit.WebViewCompat;
import androidx.webkit.WebViewFeature;

import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

import org.json.JSONObject;

import java.io.File;
import java.io.FileOutputStream;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.Collections;
import java.util.HashSet;
import java.util.List;
import java.util.Set;

/**
 * Portal erkunden: zeigt die Seite eines Netzbetreibers in einem eigenen Fenster über der App. Die Testerin meldet
 * sich dort selbst an, direkt beim Netzbetreiber. Ein eingeschleustes Skript (src/erkundung.js) notiert, wie das
 * Portal seine Daten holt (Adressen, Feldnamen, Art der Werte) und ersetzt alle Inhalte schon in der Seite.
 * Netzblick liest keine Eingaben und kein Passwort. Am Ende werden Cookies und Speicher des Portals gelöscht.
 *
 * Dasselbe Fenster dient auch dazu, die Datei mit den Messwerten zu holen (files: true): Man meldet sich an und lädt
 * herunter wie im Browser, die Datei geht gleich an Netzblick (PortalFiles). Notiert wird dabei nichts.
 */
@CapacitorPlugin(name = "PortalScout")
public class PortalScoutPlugin extends Plugin {

    private static final int MAX_RECORDS = 600;
    private static final int MAX_RECORD_CHARS = 80000;
    /** So lange darf eine Datei nach „Fertig“ noch fertig laden */
    private static final int WAIT_FOR_FILES_MS = 20000;

    private final List<String> records = new ArrayList<>();
    private final List<String> nav = new ArrayList<>();
    private Dialog dialog;
    private WebView web;
    private PluginCall pending;
    private boolean finishing;
    private PortalFiles files; // nur beim Holen einer Datei
    private TextView label;
    private TextView host;

    /** Brücke für das Skript in der Seite: nimmt nur fertige, schon bereinigte Einträge entgegen */
    public static class Bridge {
        private final PortalScoutPlugin owner;

        Bridge(PortalScoutPlugin owner) {
            this.owner = owner;
        }

        @JavascriptInterface
        public void record(String json) {
            owner.addRecord(json);
        }
    }

    void addRecord(String json) {
        if (json == null || json.length() > MAX_RECORD_CHARS) return;
        synchronized (records) {
            if (records.size() < MAX_RECORDS) records.add(json);
        }
    }

    @PluginMethod
    public void open(PluginCall call) {
        final String url = call.getString("url", "");
        final String script = call.getString("script", "");
        final String title = call.getString("title", "Portal");
        final String done = call.getString("done", "Fertig");
        final boolean wantFiles = Boolean.TRUE.equals(call.getBoolean("files", false));
        final boolean debug = (getContext().getApplicationInfo().flags & ApplicationInfo.FLAG_DEBUGGABLE) != 0;
        if (!PortalFiles.allowed(url, debug)) {
            call.reject("Nur https-Adressen");
            return;
        }
        if (pending != null) {
            call.reject("Das Fenster ist schon offen");
            return;
        }
        call.setKeepAlive(true);
        pending = call;
        synchronized (records) {
            records.clear();
        }
        nav.clear();
        finishing = false;
        final String got = call.getString("got", "");
        final String busy = call.getString("busy", "");
        final String fail = call.getString("fail", "");
        getActivity().runOnUiThread(() -> {
            try {
                files = wantFiles ? new PortalFiles(debug, () -> getActivity().runOnUiThread(() -> tell(title, got, busy, fail))) : null;
                show(url, script == null ? "" : script, title, done);
            } catch (Exception e) {
                PluginCall c = pending;
                pending = null;
                tearDown();
                if (c != null) {
                    c.setKeepAlive(false);
                    c.reject("Das Fenster konnte nicht geöffnet werden: " + e.getMessage());
                }
            }
        });
    }

    /** Leiste oben: was mit der Datei ist. Der Titel bleibt, solange noch nichts geschehen ist. */
    private void tell(String title, String got, String busy, String fail) {
        if (label == null || files == null) return;
        int n = files.count();
        String text = files.busy() ? busy : files.lastFailed() ? fail : n > 0 ? got.replace("{n}", String.valueOf(n)) : title;
        if (!text.contentEquals(label.getText())) label.setText(text);
    }

    private void show(String url, final String script, String title, String done) {
        Activity a = getActivity();
        float dp = a.getResources().getDisplayMetrics().density;
        dialog = new Dialog(a, android.R.style.Theme_DeviceDefault_Light_NoActionBar);

        LinearLayout root = new LinearLayout(a);
        root.setOrientation(LinearLayout.VERTICAL);
        root.setBackgroundColor(Color.parseColor("#14202E"));

        LinearLayout bar = new LinearLayout(a);
        bar.setOrientation(LinearLayout.HORIZONTAL);
        bar.setGravity(Gravity.CENTER_VERTICAL);
        bar.setBackgroundColor(Color.parseColor("#14202E"));
        int pad = (int) (12 * dp);
        bar.setPadding(pad, (int) (6 * dp), pad, (int) (6 * dp));
        LinearLayout texts = new LinearLayout(a);
        texts.setOrientation(LinearLayout.VERTICAL);
        texts.setPadding(0, 0, pad, 0);
        label = new TextView(a);
        label.setText(title);
        label.setTextColor(Color.WHITE);
        label.setTextSize(files == null ? 15 : 14); // mit dem Weg zur Datei wird es länger
        label.setMaxLines(5);
        label.setAccessibilityLiveRegion(View.ACCESSIBILITY_LIVE_REGION_POLITE);
        texts.addView(label);
        // auf welcher Seite man gerade ist: wer sein Passwort eingibt, soll das sehen
        host = new TextView(a);
        host.setTextColor(Color.parseColor("#B8C7D9"));
        host.setTextSize(12);
        host.setSingleLine(true);
        host.setEllipsize(TextUtils.TruncateAt.START);
        host.setText(hostOf(url));
        texts.addView(host);
        bar.addView(texts, new LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 1f));
        Button finish = new Button(a);
        finish.setText(done);
        finish.setAllCaps(false);
        finish.setOnClickListener(v -> finish());
        bar.addView(finish, new LinearLayout.LayoutParams(ViewGroup.LayoutParams.WRAP_CONTENT, ViewGroup.LayoutParams.WRAP_CONTENT));
        root.addView(bar, new LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT));

        final ProgressBar progress = new ProgressBar(a, null, android.R.attr.progressBarStyleHorizontal);
        progress.setMax(100);
        root.addView(progress, new LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, (int) (3 * dp)));

        web = new WebView(a);
        web.setBackgroundColor(Color.WHITE);
        WebSettings s = web.getSettings();
        s.setJavaScriptEnabled(true);
        s.setDomStorageEnabled(true);
        s.setSupportMultipleWindows(false);
        s.setJavaScriptCanOpenWindowsAutomatically(false);
        s.setBuiltInZoomControls(true);
        s.setDisplayZoomControls(false);
        s.setLoadWithOverviewMode(true);
        s.setUseWideViewPort(true);
        CookieManager cookies = CookieManager.getInstance();
        cookies.setAcceptCookie(true);
        cookies.setAcceptThirdPartyCookies(web, true);
        final PortalFiles taking = files;
        if (taking != null) web.addJavascriptInterface(taking, "NetzblickPortal");
        else web.addJavascriptInterface(new Bridge(this), "NetzblickScout");
        final String agent = s.getUserAgentString();
        if (taking != null) taking.setPage(url, agent);
        // Das Skript muss vor den Skripten des Portals laufen. Ältere Web-Ansichten können das nicht:
        // dort wird es beim Start jeder Seite nachgereicht.
        final boolean early = WebViewFeature.isFeatureSupported(WebViewFeature.DOCUMENT_START_SCRIPT);
        if (early) WebViewCompat.addDocumentStartJavaScript(web, script, Collections.singleton("*"));
        web.setWebViewClient(new WebViewClient() {
            @Override
            public void onPageStarted(WebView view, String pageUrl, Bitmap favicon) {
                if (nav.size() < 200) nav.add(pageUrl);
                if (host != null) host.setText(hostOf(pageUrl));
                if (taking != null) taking.setPage(pageUrl, agent);
                if (!early) view.evaluateJavascript(script, null);
            }

            @Override
            public void onPageFinished(WebView view, String pageUrl) {
                // beim Start der Seite kann das Skript noch in der alten gelandet sein; doppelt schadet nicht
                if (!early && taking != null) view.evaluateJavascript(script, null);
            }

            @Override
            public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
                String scheme = request.getUrl().getScheme();
                // eine Datei, die die Seite selbst gebaut hat und als Adresse öffnet
                if (taking != null && ("blob".equals(scheme) || "data".equals(scheme))) {
                    fetchFile(taking, request.getUrl().toString(), "");
                    return true;
                }
                // nur Webseiten; mailto:, tel: und App-Links bleiben hier wirkungslos
                return !("https".equals(scheme) || "http".equals(scheme));
            }
        });
        web.setWebChromeClient(new WebChromeClient() {
            @Override
            public void onProgressChanged(WebView view, int p) {
                progress.setProgress(p);
                progress.setVisibility(p >= 100 ? View.INVISIBLE : View.VISIBLE);
            }
        });
        web.setDownloadListener((downloadUrl, userAgent, disposition, mime, length) -> {
            if (taking != null) {
                fetchFile(taking, downloadUrl, PortalFiles.fileName(disposition, downloadUrl));
                return;
            }
            // Portal erkunden: nur festhalten, dass und als was ein Download angeboten wird. Geladen wird nichts.
            try {
                JSONObject o = new JSONObject();
                o.put("kind", "download");
                o.put("url", downloadUrl);
                o.put("type", mime);
                o.put("size", length);
                o.put("disposition", disposition == null ? "" : disposition.replaceAll("\\d", "9"));
                addRecord(o.toString());
            } catch (Exception ignored) {
                // ohne Eintrag weiter
            }
        });
        root.addView(web, new LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, 0, 1f));

        // Platz für Statusleiste, Navigationsleiste und Tastatur lassen
        ViewCompat.setOnApplyWindowInsetsListener(root, (v, insets) -> {
            Insets i = insets.getInsets(WindowInsetsCompat.Type.systemBars() | WindowInsetsCompat.Type.displayCutout() | WindowInsetsCompat.Type.ime());
            v.setPadding(i.left, i.top, i.right, i.bottom);
            return WindowInsetsCompat.CONSUMED;
        });

        dialog.setContentView(root);
        dialog.setCancelable(false);
        dialog.setOnKeyListener((d, keyCode, event) -> {
            if (keyCode != KeyEvent.KEYCODE_BACK) return false;
            if (event.getAction() == KeyEvent.ACTION_UP) back();
            return true;
        });
        if (dialog.getWindow() != null) {
            dialog.getWindow().setSoftInputMode(WindowManager.LayoutParams.SOFT_INPUT_ADJUST_RESIZE);
            dialog.getWindow().setLayout(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT);
            // dunkle Leiste oben und unten: helle Symbole
            WindowInsetsControllerCompat bars = new WindowInsetsControllerCompat(dialog.getWindow(), root);
            bars.setAppearanceLightStatusBars(false);
            bars.setAppearanceLightNavigationBars(false);
        }
        dialog.show();
        // Ab Android 16 kommt die Zurück-Geste nicht mehr als Taste an. Nach show(), sonst hat der Dialog selbst Vorrang.
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) BackGesture.listen(dialog, this::back);
        web.loadUrl(url);
    }

    @RequiresApi(Build.VERSION_CODES.TIRAMISU)
    private static final class BackGesture {
        static void listen(Dialog dialog, Runnable back) {
            dialog.getOnBackInvokedDispatcher().registerOnBackInvokedCallback(OnBackInvokedDispatcher.PRIORITY_DEFAULT, back::run);
        }
    }

    /** Zurück: eine Seite im Portal, auf der ersten Seite das Fenster zu */
    private void back() {
        if (web != null && web.canGoBack()) web.goBack();
        else finish();
    }

    private static String hostOf(String url) {
        Uri u = Uri.parse(url == null ? "" : url);
        String h = u.getHost() == null ? "" : u.getHost();
        return "https".equals(u.getScheme()) ? h : (u.getScheme() == null ? h : u.getScheme() + "://" + h);
    }

    /** Eine Datei, die das Portal anbietet: das Skript in der Seite holt sie, sonst Netzblick mit derselben Anmeldung */
    private void fetchFile(final PortalFiles taking, final String downloadUrl, String name) {
        final WebView w = web;
        if (w == null || downloadUrl == null) return;
        String code = "(function(){try{return !!(window.__nbGrab&&window.__nbGrab(" + JSONObject.quote(downloadUrl) + "," + JSONObject.quote(name) + "))}catch(e){return false}})()";
        w.evaluateJavascript(code, value -> {
            if (!"true".equals(value)) taking.load(downloadUrl);
        });
    }

    /** Das Fenster von Netzblick aus schließen, wie „Fertig“ */
    @PluginMethod
    public void close(PluginCall call) {
        getActivity().runOnUiThread(() -> {
            finish();
            call.resolve();
        });
    }

    /** Fertig: die Seite ihren Stand festhalten lassen oder eine laufende Datei abwarten, dann schließen */
    private void finish() {
        if (finishing || web == null) return;
        finishing = true;
        final WebView w = web;
        if (files != null) {
            waitForFiles(w, SystemClock.elapsedRealtime() + WAIT_FOR_FILES_MS);
            return;
        }
        try {
            w.evaluateJavascript("(function(){try{return window.__nbScoutFlush?window.__nbScoutFlush():'none'}catch(e){return 'err'}})()", value -> close());
        } catch (Exception e) {
            close();
            return;
        }
        // falls die Seite nicht antwortet
        w.postDelayed(this::close, 2500);
    }

    private void waitForFiles(final WebView w, final long until) {
        if (files != null && files.busy() && SystemClock.elapsedRealtime() < until) w.postDelayed(() -> waitForFiles(w, until), 200);
        else close();
    }

    private void close() {
        PluginCall call = pending;
        if (call == null) return;
        pending = null;
        if (files != null) {
            JSObject taken = new JSObject();
            taken.put("files", files.take());
            tearDown();
            nav.clear();
            call.setKeepAlive(false);
            call.resolve(taken);
            return;
        }
        JSObject res = new JSObject();
        JSArray recs = new JSArray();
        synchronized (records) {
            for (String r : records) recs.put(r);
            records.clear();
        }
        JSArray navs = new JSArray();
        for (String n : nav) navs.put(n);
        res.put("records", recs);
        res.put("nav", navs);
        tearDown();
        nav.clear();
        call.setKeepAlive(false);
        call.resolve(res);
    }

    /** Fenster abbauen und die Sitzung im Portal beenden: Cookies und Speicher der besuchten Seiten löschen */
    private void tearDown() {
        try {
            Set<String> origins = new HashSet<>();
            for (String n : nav) {
                Uri u = Uri.parse(n);
                if (u.getScheme() != null && u.getHost() != null) {
                    origins.add(u.getScheme() + "://" + u.getHost() + (u.getPort() > 0 ? ":" + u.getPort() : ""));
                }
            }
            for (String o : origins) WebStorage.getInstance().deleteOrigin(o);
            CookieManager.getInstance().removeAllCookies(null);
            CookieManager.getInstance().flush();
        } catch (Exception ignored) {
            // weiter abbauen
        }
        try {
            if (web != null) {
                web.stopLoading();
                if (web.getParent() instanceof ViewGroup) ((ViewGroup) web.getParent()).removeView(web);
                web.removeJavascriptInterface("NetzblickScout");
                web.removeJavascriptInterface("NetzblickPortal");
                web.destroy();
            }
        } catch (Exception ignored) {
            // weiter
        }
        web = null;
        label = null;
        host = null;
        if (files != null) files.clear();
        files = null;
        try {
            if (dialog != null) dialog.dismiss();
        } catch (Exception ignored) {
            // weiter
        }
        dialog = null;
    }

    /** Bericht als Anhang an ein E-Mail-Programm übergeben; die Empfängeradresse ist schon eingetragen */
    @PluginMethod
    public void sendMail(PluginCall call) {
        String to = call.getString("to", "");
        String subject = call.getString("subject", "");
        String body = call.getString("body", "");
        String name = call.getString("filename", "bericht.txt");
        String text = call.getString("text", "");
        try {
            File dir = new File(getContext().getCacheDir(), "berichte");
            if (!dir.exists() && !dir.mkdirs()) throw new IllegalStateException("kein Ordner");
            File f = new File(dir, (name == null ? "bericht.txt" : name).replaceAll("[^A-Za-z0-9._-]", "_"));
            try (FileOutputStream out = new FileOutputStream(f)) {
                out.write((text == null ? "" : text).getBytes(StandardCharsets.UTF_8));
            }
            Uri uri = FileProvider.getUriForFile(getContext(), getContext().getPackageName() + ".fileprovider", f);
            Intent i = new Intent(Intent.ACTION_SEND);
            i.setType("message/rfc822");
            i.putExtra(Intent.EXTRA_EMAIL, new String[] { to });
            i.putExtra(Intent.EXTRA_SUBJECT, subject);
            i.putExtra(Intent.EXTRA_TEXT, body);
            i.putExtra(Intent.EXTRA_STREAM, uri);
            i.setClipData(ClipData.newRawUri("", uri));
            i.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
            getActivity().startActivity(Intent.createChooser(i, subject));
            call.resolve();
        } catch (Exception e) {
            call.reject("Der Bericht konnte nicht übergeben werden: " + e.getMessage());
        }
    }

    @Override
    protected void handleOnDestroy() {
        PluginCall c = pending;
        pending = null;
        tearDown();
        if (c != null) {
            c.setKeepAlive(false);
            c.reject("abgebrochen");
        }
        super.handleOnDestroy();
    }
}
