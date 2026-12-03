package at.xionix.netzblick;

import android.app.job.JobParameters;
import android.app.job.JobService;

import androidx.annotation.RequiresApi;

/** Ab Android 14: Download des KI-Modells als vom Nutzer gestartete Datenübertragung (läuft auch bei geschlossener App). */
@RequiresApi(34)
public class KiDownloadJob extends JobService {

    @Override
    public boolean onStartJob(JobParameters params) {
        setNotification(params, KiDownload.NOTE_ID, KiDownload.progressNotification(this), JOB_END_NOTIFICATION_POLICY_DETACH);
        KiDownload.cancel.set(false);
        new Thread(() -> {
            KiDownload.run(getApplicationContext());
            jobFinished(params, false);
        }, "ki-download-job").start();
        return true;
    }

    @Override
    public boolean onStopJob(JobParameters params) {
        // vom System gestoppt (z. B. Netz weg): Rest später erneut versuchen; vom Nutzer pausiert: nicht
        boolean retry = !KiDownload.paused;
        KiDownload.cancel.set(true);
        return retry;
    }
}
