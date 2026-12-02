package at.xionix.netzblick;

import android.content.Context;

import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

/**
 * Brücke zum Startbildschirm-Widget: Die App schickt nach dem Laden ein paar Kennzahlen als JSON,
 * das Widget zeigt sie an. Die Werte bleiben nur auf dem Gerät (eigene SharedPreferences).
 */
@CapacitorPlugin(name = "WidgetBridge")
public class WidgetBridgePlugin extends Plugin {

    @PluginMethod
    public void update(PluginCall call) {
        String data = call.getString("data");
        if (data == null) {
            call.reject("data fehlt");
            return;
        }
        Context ctx = getContext();
        ctx.getSharedPreferences(NetzblickWidget.PREFS, Context.MODE_PRIVATE).edit().putString(NetzblickWidget.KEY, data).apply();
        NetzblickWidget.updateAll(ctx);
        call.resolve();
    }

    @PluginMethod
    public void clear(PluginCall call) {
        Context ctx = getContext();
        ctx.getSharedPreferences(NetzblickWidget.PREFS, Context.MODE_PRIVATE).edit().remove(NetzblickWidget.KEY).remove(WidgetWorker.CONFIG).apply();
        WidgetWorker.cancel(ctx);
        NetzblickWidget.updateAll(ctx);
        call.resolve();
    }

    /** Zählpunkte für den Abruf im Hintergrund (keine Geheimnisse: Konto-, Zählpunkt- und Register-IDs) */
    @PluginMethod
    public void configure(PluginCall call) {
        String config = call.getString("config");
        if (config == null) {
            call.reject("config fehlt");
            return;
        }
        Context ctx = getContext();
        ctx.getSharedPreferences(NetzblickWidget.PREFS, Context.MODE_PRIVATE).edit().putString(WidgetWorker.CONFIG, config).apply();
        if (NetzblickWidget.count(ctx) > 0) WidgetWorker.schedule(ctx, false);
        call.resolve();
    }
}
