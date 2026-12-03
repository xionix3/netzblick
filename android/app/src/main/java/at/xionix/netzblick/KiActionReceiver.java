package at.xionix.netzblick;

import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;

/** „Pausieren“ in der Benachrichtigung des KI-Downloads */
public class KiActionReceiver extends BroadcastReceiver {
    @Override
    public void onReceive(Context context, Intent intent) {
        if (KiDownload.ACTION_PAUSE.equals(intent.getAction())) KiDownload.pause(context);
    }
}
