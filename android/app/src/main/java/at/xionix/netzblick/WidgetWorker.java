package at.xionix.netzblick;

import android.content.Context;
import android.content.SharedPreferences;

import androidx.annotation.NonNull;
import androidx.work.Constraints;
import androidx.work.ExistingPeriodicWorkPolicy;
import androidx.work.ExistingWorkPolicy;
import androidx.work.NetworkType;
import androidx.work.OneTimeWorkRequest;
import androidx.work.PeriodicWorkRequest;
import androidx.work.WorkManager;
import androidx.work.Worker;
import androidx.work.WorkerParameters;

import org.json.JSONArray;
import org.json.JSONObject;

import java.io.ByteArrayOutputStream;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.net.URLEncoder;
import java.nio.charset.StandardCharsets;
import java.text.SimpleDateFormat;
import java.util.Calendar;
import java.util.Date;
import java.util.HashMap;
import java.util.Locale;
import java.util.Map;
import java.util.TimeZone;
import java.util.concurrent.TimeUnit;

/**
 * Holt die Werte für das Widget im Hintergrund (alle 4 Stunden, nur mit Internet): Anmeldung beim
 * Smart-Meter-Portal mit den verschlüsselt gespeicherten Zugangsdaten („Angemeldet bleiben“), Tageswerte
 * gestern und im laufenden Monat, höchste Viertelstunde des Monats. Ohne gespeicherte Zugangsdaten bleibt
 * es bei den Werten, die die App zuletzt geschrieben hat. Nur lesende Abfragen, wie in der App.
 */
public class WidgetWorker extends Worker {

    static final String UNIQUE = "netzblick-widget";
    static final String CONFIG = "config";
    private static final String API = "https://smartmeter.netzburgenland.at/enVIEW/enVIEW.Portal.Api/";
    private static final TimeZone VIENNA = TimeZone.getTimeZone("Europe/Vienna");

    public WidgetWorker(@NonNull Context context, @NonNull WorkerParameters params) {
        super(context, params);
    }

    /** regelmäßigen Abruf einplanen (bleibt bestehen, wenn schon geplant) und einmal sofort */
    static void schedule(Context context, boolean now) {
        Constraints net = new Constraints.Builder().setRequiredNetworkType(NetworkType.CONNECTED).build();
        WorkManager wm = WorkManager.getInstance(context);
        wm.enqueueUniquePeriodicWork(UNIQUE, ExistingPeriodicWorkPolicy.KEEP,
            new PeriodicWorkRequest.Builder(WidgetWorker.class, 4, TimeUnit.HOURS).setConstraints(net).build());
        if (now) wm.enqueueUniqueWork(UNIQUE + "-jetzt", ExistingWorkPolicy.REPLACE,
            new OneTimeWorkRequest.Builder(WidgetWorker.class).setConstraints(net).build());
    }

    static void cancel(Context context) {
        WorkManager.getInstance(context).cancelUniqueWork(UNIQUE);
    }

    @NonNull
    @Override
    public Result doWork() {
        Context ctx = getApplicationContext();
        SharedPreferences prefs = ctx.getSharedPreferences(NetzblickWidget.PREFS, Context.MODE_PRIVATE);
        String cfgRaw = prefs.getString(CONFIG, null);
        String user = SecureStorePlugin.read(ctx, "username");
        String pass = SecureStorePlugin.read(ctx, "password");
        if (cfgRaw == null || user == null || pass == null) return Result.success();
        try {
            JSONObject cfg = new JSONObject(cfgRaw);
            JSONArray meters = cfg.getJSONArray("meters");
            double limit = cfg.optDouble("limitKw", 10);
            Map<String, String> tokens = login(user, pass);

            Calendar c = Calendar.getInstance(VIENNA, Locale.GERMANY);
            c.set(Calendar.HOUR_OF_DAY, 0); c.set(Calendar.MINUTE, 0); c.set(Calendar.SECOND, 0); c.set(Calendar.MILLISECOND, 0);
            Date today = c.getTime();
            c.add(Calendar.DAY_OF_MONTH, -1);
            Date yesterday = c.getTime();
            c.setTime(today);
            c.set(Calendar.DAY_OF_MONTH, 1);
            Date monthStart = c.getTime();
            c.setTime(today);
            c.add(Calendar.DAY_OF_MONTH, 1);
            Date tomorrow = c.getTime();
            int month = Calendar.getInstance(VIENNA).get(Calendar.MONTH);

            Double yday = null, monthSum = null, peak = null;
            for (int i = 0; i < meters.length(); i++) {
                JSONObject m = meters.getJSONObject(i);
                String token = tokens.get(m.getString("account"));
                if (token == null) continue;
                JSONArray daily = m.getJSONArray("daily");
                for (int k = 0; k < daily.length(); k++) {
                    String reg = daily.getString(k);
                    Double y = sum(token, m.getString("id"), reg, m.optString("type", "MeterReadingSequence"), yesterday, today);
                    if (y != null) yday = (yday == null ? 0 : yday) + y;
                    Double s = sum(token, m.getString("id"), reg, m.optString("type", "MeterReadingSequence"), monthStart, tomorrow);
                    if (s != null) monthSum = (monthSum == null ? 0 : monthSum) + s;
                }
                if (m.has("q15")) {
                    Double kw = maxPower(token, m.getString("id"), m.getString("q15"), m.optString("type", "MeterReadingSequence"), monthStart, new Date());
                    if (kw != null && (peak == null || kw > peak)) peak = kw;
                }
            }
            String[] months = { "Jänner", "Februar", "März", "April", "Mai", "Juni", "Juli", "August", "September", "Oktober", "November", "Dezember" };
            SimpleDateFormat hm = new SimpleDateFormat("dd.MM. HH:mm", Locale.GERMANY);
            hm.setTimeZone(VIENNA);
            JSONObject out = new JSONObject();
            out.put("yesterday", yday != null ? String.format(Locale.GERMANY, "%.1f kWh", yday) : "–");
            out.put("yesterdayLabel", yday != null ? "Gestern" : "Gestern (noch keine Werte)");
            out.put("month", monthSum != null ? String.format(Locale.GERMANY, "%.0f kWh", monthSum) : "–");
            out.put("monthLabel", months[month]);
            out.put("peak", peak != null ? String.format(Locale.GERMANY, "%.1f kW", peak) : "–");
            out.put("peakOver", peak != null && peak > limit);
            out.put("stand", "Stand " + hm.format(new Date()) + " Uhr");
            prefs.edit().putString(NetzblickWidget.KEY, out.toString()).apply();
            NetzblickWidget.updateAll(ctx);
            return Result.success();
        } catch (Exception e) {
            return getRunAttemptCount() < 2 ? Result.retry() : Result.success();
        }
    }

    /** Anmeldung → Token je Konto (identifier → "Bearer …") */
    private Map<String, String> login(String user, String pass) throws Exception {
        JSONObject body = new JSONObject();
        body.put("usernameOrEMail", user);
        body.put("password", pass);
        body.put("rememberMe", false);
        JSONObject r = new JSONObject(request("POST", API + "api/account/login", null, body.toString()));
        if (!r.optBoolean("success")) throw new Exception("Anmeldung fehlgeschlagen");
        JSONArray accounts = r.getJSONObject("data").getJSONArray("linkedAccounts");
        Map<String, String> out = new HashMap<>();
        for (int i = 0; i < accounts.length(); i++) {
            JSONObject a = accounts.getJSONObject(i);
            out.put(a.getString("identifier"), a.getString("token"));
        }
        return out;
    }

    /** Summe der Tageswerte in [from, to) */
    private Double sum(String token, String meter, String reg, String type, Date from, Date to) throws Exception {
        String q = "meteringPointIdentifier=" + enc(meter) + "&valueIdentifier=" + enc(reg) + "&from=" + enc(iso(from)) + "&to=" + enc(iso(to))
            + "&name=Verbrauch&timeParameter=daily";
        JSONArray arr = new JSONArray(request("GET", API + "api/" + type + "/values/normal?" + q, token, null));
        if (arr.length() == 0) return null;
        JSONArray data = arr.getJSONObject(0).optJSONArray("data");
        if (data == null) return null;
        Double s = null;
        for (int i = 0; i < data.length(); i++) {
            JSONObject d = data.getJSONObject(i);
            if (d.isNull("value")) continue;
            s = (s == null ? 0 : s) + d.getDouble("value");
        }
        return s;
    }

    private Double maxPower(String token, String meter, String reg, String type, Date from, Date to) throws Exception {
        String q = "meteringPointIdentifier=" + enc(meter) + "&valueIdentifier=" + enc(reg) + "&name=" + enc(reg) + "&from=" + enc(iso(from)) + "&to=" + enc(iso(to));
        String raw = request("GET", API + "api/maxPower/" + type + "?" + q, token, null);
        if (raw == null || raw.trim().isEmpty() || raw.trim().equals("null")) return null;
        JSONObject d = new JSONObject(raw);
        return d.isNull("value") ? null : d.getDouble("value");
    }

    private static String iso(Date d) {
        SimpleDateFormat f = new SimpleDateFormat("yyyy-MM-dd'T'HH:mm:ss.SSS'Z'", Locale.ROOT);
        f.setTimeZone(TimeZone.getTimeZone("UTC"));
        return f.format(d);
    }

    private static String enc(String s) throws Exception {
        return URLEncoder.encode(s, "UTF-8");
    }

    private static String request(String method, String url, String token, String body) throws Exception {
        HttpURLConnection c = (HttpURLConnection) new URL(url).openConnection();
        c.setRequestMethod(method);
        c.setConnectTimeout(20000);
        c.setReadTimeout(60000);
        c.setRequestProperty("Accept", "application/json");
        if (token != null) c.setRequestProperty("Authorization", token);
        if (body != null) {
            c.setDoOutput(true);
            c.setRequestProperty("Content-Type", "application/json");
            try (OutputStream os = c.getOutputStream()) { os.write(body.getBytes(StandardCharsets.UTF_8)); }
        }
        int status = c.getResponseCode();
        InputStream in = status >= 400 ? c.getErrorStream() : c.getInputStream();
        ByteArrayOutputStream buf = new ByteArrayOutputStream();
        if (in != null) {
            byte[] b = new byte[8192];
            int n;
            while ((n = in.read(b)) > 0) buf.write(b, 0, n);
            in.close();
        }
        c.disconnect();
        if (status >= 400 && !(method.equals("POST") && status == 400)) throw new Exception("HTTP " + status);
        return buf.toString("UTF-8");
    }
}
