package at.xionix.netzblick;

import android.app.PendingIntent;
import android.appwidget.AppWidgetManager;
import android.appwidget.AppWidgetProvider;
import android.content.ComponentName;
import android.content.Context;
import android.content.Intent;
import android.view.View;
import android.widget.RemoteViews;

import org.json.JSONObject;

/**
 * Widget für den Startbildschirm: Verbrauch gestern, im laufenden Monat und die höchste Viertelstunde.
 * Die Werte schreibt die App (WidgetBridgePlugin), wenn sie Daten lädt; das Widget fragt selbst nichts ab.
 * Antippen öffnet Netzblick.
 */
public class NetzblickWidget extends AppWidgetProvider {

    static final String PREFS = "netzblick_widget";
    static final String KEY = "data";

    @Override
    public void onUpdate(Context context, AppWidgetManager manager, int[] ids) {
        for (int id : ids) manager.updateAppWidget(id, build(context));
    }

    /** erstes Widget hinzugefügt: Abruf im Hintergrund einplanen und gleich einmal holen */
    @Override
    public void onEnabled(Context context) {
        WidgetWorker.schedule(context, true);
    }

    /** letztes Widget entfernt: kein Abruf mehr */
    @Override
    public void onDisabled(Context context) {
        WidgetWorker.cancel(context);
    }

    static int count(Context context) {
        int[] ids = AppWidgetManager.getInstance(context).getAppWidgetIds(new ComponentName(context, NetzblickWidget.class));
        return ids == null ? 0 : ids.length;
    }

    /** Alle Widgets neu zeichnen */
    static void updateAll(Context context) {
        AppWidgetManager manager = AppWidgetManager.getInstance(context);
        int[] ids = manager.getAppWidgetIds(new ComponentName(context, NetzblickWidget.class));
        if (ids == null || ids.length == 0) return;
        RemoteViews views = build(context);
        for (int id : ids) manager.updateAppWidget(id, views);
    }

    private static RemoteViews build(Context context) {
        RemoteViews v = new RemoteViews(context.getPackageName(), R.layout.widget_netzblick);
        Intent open = new Intent(context, MainActivity.class);
        open.setFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_CLEAR_TOP);
        PendingIntent pi = PendingIntent.getActivity(context, 0, open, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
        v.setOnClickPendingIntent(R.id.widget_root, pi);

        String raw = context.getSharedPreferences(PREFS, Context.MODE_PRIVATE).getString(KEY, null);
        JSONObject d = null;
        if (raw != null) {
            try { d = new JSONObject(raw); } catch (Exception ignored) { d = null; }
        }
        if (d == null) {
            v.setViewVisibility(R.id.widget_values, View.GONE);
            v.setViewVisibility(R.id.widget_empty, View.VISIBLE);
            return v;
        }
        v.setViewVisibility(R.id.widget_values, View.VISIBLE);
        v.setViewVisibility(R.id.widget_empty, View.GONE);
        v.setTextViewText(R.id.widget_yesterday, d.optString("yesterday", "–"));
        v.setTextViewText(R.id.widget_yesterday_label, d.optString("yesterdayLabel", "Gestern"));
        v.setTextViewText(R.id.widget_month, d.optString("month", "–"));
        v.setTextViewText(R.id.widget_month_label, d.optString("monthLabel", "Dieser Monat"));
        v.setTextViewText(R.id.widget_peak, d.optString("peak", "–"));
        v.setTextViewText(R.id.widget_stand, d.optString("stand", ""));
        boolean over = d.optBoolean("peakOver", false);
        v.setTextColor(R.id.widget_peak, context.getResources().getColor(over ? R.color.widget_warn : R.color.widget_ink, context.getTheme()));
        return v;
    }
}
