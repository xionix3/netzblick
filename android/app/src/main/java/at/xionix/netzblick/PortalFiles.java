package at.xionix.netzblick;

import android.util.Base64;
import android.webkit.CookieManager;
import android.webkit.JavascriptInterface;

import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;

import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.net.URLDecoder;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/**
 * Dateien, die man im Fenster des Portals herunterlädt. Sie kommen in Stücken vom Skript in der Seite
 * (src/portalfenster.js) oder, wenn die Seite selbst nicht darf, direkt vom Portal mit der Anmeldung dieses Fensters.
 * Alles bleibt im Speicher, bis Netzblick es übernimmt. Auf dem Gerät wird nichts abgelegt.
 */
final class PortalFiles {

    /** Größer ist kein Lastprofil */
    private static final int MAX_FILE = 20 * 1024 * 1024;
    private static final int MAX_ALL = 40 * 1024 * 1024;
    private static final int MAX_COUNT = 24;
    private static final Pattern NAME_STAR = Pattern.compile("filename\\*\\s*=\\s*[^']*''([^;]+)", Pattern.CASE_INSENSITIVE);
    private static final Pattern NAME = Pattern.compile("filename\\s*=\\s*\"?([^\";]+)", Pattern.CASE_INSENSITIVE);

    interface Watcher {
        /** Etwas hat begonnen, ist angekommen oder gescheitert. Kommt nicht im UI-Thread. */
        void onChange();
    }

    private static final class Entry {
        String name;
        long expected = -1;
        final ByteArrayOutputStream data = new ByteArrayOutputStream();
    }

    private static final class Done {
        final String name;
        final byte[] data;

        Done(String name, byte[] data) {
            this.name = name;
            this.data = data;
        }
    }

    private final Map<Integer, Entry> running = new HashMap<>();
    private final List<Done> done = new ArrayList<>();
    private final Watcher watcher;
    private final boolean debug;
    private int last;
    private int total;
    private boolean failed;
    private boolean closed;
    private volatile String userAgent = "";
    private volatile String page = "";

    PortalFiles(boolean debug, Watcher watcher) {
        this.debug = debug;
        this.watcher = watcher;
    }

    void setPage(String url, String agent) {
        page = url == null ? "" : url;
        userAgent = agent == null ? "" : agent;
    }

    synchronized int count() {
        return done.size();
    }

    synchronized boolean busy() {
        return !running.isEmpty();
    }

    /** Ist die letzte Datei gescheitert? */
    synchronized boolean lastFailed() {
        return failed;
    }

    /** Alles übergeben und leeren. Was noch unterwegs ist, wird verworfen. */
    synchronized JSArray take() {
        JSArray list = new JSArray();
        for (Done d : done) {
            JSObject o = new JSObject();
            o.put("name", d.name);
            o.put("data", Base64.encodeToString(d.data, Base64.NO_WRAP));
            list.put(o);
        }
        clear();
        return list;
    }

    synchronized void clear() {
        closed = true;
        running.clear();
        done.clear();
        total = 0;
    }

    /* ---- Brücke für das Skript in der Seite */

    @JavascriptInterface
    public int begin(String name) {
        int id;
        synchronized (this) {
            if (closed || done.size() + running.size() >= MAX_COUNT) return -1;
            id = ++last;
            Entry e = new Entry();
            e.name = clean(name);
            running.put(id, e);
            failed = false;
        }
        watcher.onChange();
        return id;
    }

    @JavascriptInterface
    public boolean expect(int id, double size) {
        synchronized (this) {
            Entry e = running.get(id);
            if (e == null) return false;
            if (size <= MAX_FILE && total + size <= MAX_ALL) {
                e.expected = (long) size;
                return true;
            }
        }
        failed(id);
        return false;
    }

    @JavascriptInterface
    public void part(int id, String base64) {
        byte[] bytes;
        try {
            bytes = Base64.decode(base64 == null ? "" : base64, Base64.DEFAULT);
        } catch (IllegalArgumentException e) {
            failed(id);
            return;
        }
        boolean tooBig;
        synchronized (this) {
            Entry e = running.get(id);
            if (e == null) return;
            tooBig = e.data.size() + bytes.length > MAX_FILE;
            if (!tooBig) e.data.write(bytes, 0, bytes.length);
        }
        if (tooBig) failed(id);
    }

    @JavascriptInterface
    public void end(int id, String name) {
        synchronized (this) {
            Entry e = running.get(id);
            if (e == null) return;
            boolean whole = e.data.size() > 0 && (e.expected < 0 || e.expected == e.data.size());
            if (whole) {
                running.remove(id);
                String n = clean(name);
                done.add(new Done(n.isEmpty() ? (e.name.isEmpty() ? "Datei" : e.name) : n, e.data.toByteArray()));
                total += e.data.size();
                failed = false;
            }
        }
        // unvollständig oder leer: noch als laufend vermerkt
        failedIfOpen(id);
        watcher.onChange();
    }

    @JavascriptInterface
    public void failed(int id) {
        synchronized (this) {
            if (running.remove(id) == null) return;
            failed = true;
        }
        watcher.onChange();
    }

    private void failedIfOpen(int id) {
        synchronized (this) {
            if (running.remove(id) != null) failed = true;
        }
    }

    /** Die Seite darf die Datei selbst nicht lesen: hier mit den Cookies und der Kennung des Fensters holen */
    @JavascriptInterface
    public void fallback(final int id, final String url) {
        new Thread(() -> {
            try {
                String[] name = new String[1];
                byte[] data = load(url, name);
                synchronized (this) {
                    Entry e = running.get(id);
                    if (e == null) return;
                    if (total + data.length > MAX_ALL) throw new IOException("zu viel");
                    e.data.write(data, 0, data.length);
                }
                end(id, name[0]);
            } catch (Exception e) {
                failed(id);
            }
        }, "Portal-Datei").start();
    }

    /** Ohne Skript in der Seite (sehr alte Web-Ansicht): die gemeldete Adresse direkt holen */
    void load(String url) {
        int id = begin("");
        if (id >= 0) fallback(id, url);
    }

    /** Nur verschlüsselt. Zum Testen darf der Entwicklungsstand auch eine Seite auf dem Gerät selbst öffnen. */
    static boolean allowed(String url, boolean debug) {
        return url != null && (url.startsWith("https://") || (debug && url.startsWith("http://127.0.0.1:")));
    }

    private byte[] load(String address, String[] name) throws IOException {
        String url = address;
        for (int hop = 0; hop < 6; hop++) {
            if (!allowed(url, debug)) throw new IOException("Adresse nicht erlaubt");
            HttpURLConnection c = (HttpURLConnection) new URL(url).openConnection();
            try {
                c.setInstanceFollowRedirects(false); // Cookies gelten nur für ihre eigene Adresse
                c.setConnectTimeout(20000);
                c.setReadTimeout(60000);
                String cookies = CookieManager.getInstance().getCookie(url);
                if (cookies != null && !cookies.isEmpty()) c.setRequestProperty("Cookie", cookies);
                if (!userAgent.isEmpty()) c.setRequestProperty("User-Agent", userAgent);
                if (!page.isEmpty()) c.setRequestProperty("Referer", page);
                c.setRequestProperty("Accept", "*/*");
                int status = c.getResponseCode();
                String next = c.getHeaderField("Location");
                if (status >= 300 && status < 400 && next != null) {
                    url = new URL(new URL(url), next).toString();
                    continue;
                }
                if (status != 200) throw new IOException("Antwort " + status);
                name[0] = fileName(c.getHeaderField("Content-Disposition"), url);
                try (InputStream in = c.getInputStream()) {
                    ByteArrayOutputStream out = new ByteArrayOutputStream();
                    byte[] buffer = new byte[65536];
                    int n;
                    while ((n = in.read(buffer)) > 0) {
                        if (out.size() + n > MAX_FILE) throw new IOException("zu groß");
                        out.write(buffer, 0, n);
                    }
                    return out.toByteArray();
                }
            } finally {
                c.disconnect();
            }
        }
        throw new IOException("zu viele Weiterleitungen");
    }

    /** Name aus der Antwort des Portals, sonst das Ende der Adresse */
    static String fileName(String disposition, String url) {
        if (disposition != null) {
            Matcher m = NAME_STAR.matcher(disposition);
            if (m.find()) {
                try {
                    return clean(URLDecoder.decode(m.group(1).trim().replace("+", "%2B"), "UTF-8"));
                } catch (Exception ignored) {
                    // unten weiter
                }
            }
            m = NAME.matcher(disposition);
            if (m.find()) return clean(m.group(1));
        }
        if (url == null || !url.startsWith("http")) return "";
        String path = url.split("[?#]", 2)[0];
        return clean(path.substring(path.lastIndexOf('/') + 1));
    }

    private static String clean(String name) {
        String n = name == null ? "" : name.replaceAll("[\\p{Cntrl}/\\\\]", "_").trim();
        return n.length() > 120 ? n.substring(n.length() - 120) : n;
    }
}
