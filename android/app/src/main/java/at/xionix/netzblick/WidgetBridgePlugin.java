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
        ctx.getSharedPreferences(NetzblickWidget.PREFS, Context.MODE_PRIVATE).edit().remove(NetzblickWidget.KEY).apply();
        NetzblickWidget.updateAll(ctx);
        call.resolve();
    }
}
