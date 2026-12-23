package in.safeconlifesciences.exitform;

import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.app.job.JobInfo;
import android.app.job.JobParameters;
import android.app.job.JobScheduler;
import android.app.job.JobService;
import android.content.ComponentName;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.os.Build;
import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

/** Admin login only: asks the server about every 15 minutes for new exits and clearances, and shows a phone notification. */
public class AlertJob extends JobService {
    static final int JOB = 41;
    static final int NOTE = 42;
    static final String CHANNEL = "entries";
    private volatile Thread worker;

    /** Empty token = not an admin, or logged out: stop asking. */
    static void set(Context c, String token) {
        SharedPreferences p = MainActivity.prefs(c);
        JobScheduler jobs = (JobScheduler) c.getSystemService(Context.JOB_SCHEDULER_SERVICE);
        if (token.isEmpty()) {
            p.edit().remove("adminToken").remove("alertAt").apply();
            jobs.cancel(JOB);
            clear(c);
            return;
        }
        p.edit().putString("adminToken", token).apply();
        for (JobInfo j : jobs.getAllPendingJobs()) if (j.getId() == JOB) return;
        jobs.schedule(new JobInfo.Builder(JOB, new ComponentName(c, AlertJob.class))
                .setRequiredNetworkType(JobInfo.NETWORK_TYPE_ANY)
                .setPeriodic(15 * 60 * 1000L)
                .setPersisted(true)
                .build());
    }

    static void clear(Context c) {
        ((NotificationManager) c.getSystemService(Context.NOTIFICATION_SERVICE)).cancel(NOTE);
    }

    @Override
    public boolean onStartJob(final JobParameters params) {
        final String token = MainActivity.prefs(this).getString("adminToken", "");
        if (token.isEmpty() || MainActivity.visible) return false; // the open app checks by itself
        worker = new Thread(new Runnable() {
            @Override
            public void run() {
                try {
                    check(token);
                } catch (JSONException e) {
                    // server not ready: the next run tries again
                }
                jobFinished(params, false);
            }
        });
        worker.start();
        return true;
    }

    @Override
    public boolean onStopJob(JobParameters params) {
        return false;
    }

    private void check(String token) throws JSONException {
        SharedPreferences p = MainActivity.prefs(this);
        long told = p.getLong("alertAt", 0);
        JSONObject ask = new JSONObject().put("fn", "adminAlerts").put("args", new JSONArray().put(token).put(told));
        JSONObject got = new JSONObject(Api.post(MainActivity.serverUrl(this), ask.toString()));
        if (!token.equals(p.getString("adminToken", ""))) return; // logged out meanwhile
        if (!got.optBoolean("ok")) {
            if (got.optString("error").contains("SESSION_EXPIRED")) set(this, "");
            return;
        }
        JSONObject r = got.getJSONObject("result");
        JSONArray items = r.getJSONArray("items");
        long seen = r.optLong("seen");
        Notification.InboxStyle lines = new Notification.InboxStyle();
        String title = "", text = "";
        int count = 0;
        for (int i = 0; i < items.length(); i++) {
            JSONObject x = items.getJSONObject(i);
            if (x.getLong("at") <= seen) continue; // already seen inside the app
            JSONObject e = x.getJSONObject("item");
            boolean exit = "exit".equals(x.getString("type"));
            String name = exit ? name(e.optString("employee")) : e.optString("name");
            String line = (exit ? "New exit: " : "New clearance: ") + name;
            if (count == 0) {
                title = line;
                text = "Filled by " + e.optString("email");
            }
            if (count < 6) lines.addLine(line);
            count++;
        }
        if (count == 0) return;
        if (count > 1) {
            text = title;
            title = count + " new entries";
        }
        show(title, text, count > 1 ? lines : null);
        p.edit().putLong("alertAt", items.getJSONObject(0).getLong("at")).apply();
    }

    /** "WAH/1828/25 @ Dileep Tripathi @ DGM" -> "Dileep Tripathi" */
    static String name(String label) {
        String[] parts = label.split("\\s*@\\s*");
        return parts.length > 1 ? parts[1] : label;
    }

    @SuppressWarnings("deprecation")
    private void show(String title, String text, Notification.Style style) {
        NotificationManager nm = (NotificationManager) getSystemService(NOTIFICATION_SERVICE);
        Notification.Builder b;
        if (Build.VERSION.SDK_INT >= 26) {
            nm.createNotificationChannel(new NotificationChannel(CHANNEL, "New exits and clearances", NotificationManager.IMPORTANCE_HIGH));
            b = new Notification.Builder(this, CHANNEL);
        } else {
            b = new Notification.Builder(this).setPriority(Notification.PRIORITY_HIGH).setDefaults(Notification.DEFAULT_ALL);
        }
        Intent open = new Intent(this, MainActivity.class).putExtra("alerts", true)
                .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_SINGLE_TOP);
        b.setSmallIcon(R.drawable.ic_note).setColor(0xff0b4632).setContentTitle(title).setContentText(text)
                .setAutoCancel(true)
                .setContentIntent(PendingIntent.getActivity(this, 0, open, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE));
        if (style != null) b.setStyle(style);
        nm.notify(NOTE, b.build());
    }
}
