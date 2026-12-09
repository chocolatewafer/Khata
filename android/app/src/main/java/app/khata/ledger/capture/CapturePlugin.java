package app.khata.ledger.capture;

import android.Manifest;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.ComponentName;
import android.content.Context;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.content.pm.ResolveInfo;
import android.database.Cursor;
import android.net.Uri;
import android.os.Build;
import android.provider.Settings;
import android.provider.Telephony;
import androidx.core.app.NotificationCompat;
import androidx.core.app.NotificationManagerCompat;
import androidx.core.content.ContextCompat;
import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import com.getcapacitor.PermissionState;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.getcapacitor.annotation.Permission;
import com.getcapacitor.annotation.PermissionCallback;
import java.lang.ref.WeakReference;
import java.util.ArrayList;
import java.util.List;
import org.json.JSONArray;
import org.json.JSONException;

/**
 * Bridge between Khata's web app and Android: SMS capture, bank-app notification capture, reading
 * recent alerts from the inbox, and the queue of alerts waiting to be filed. Everything stays on
 * the device; nothing here talks to the network.
 */
@CapacitorPlugin(
    name = "KhataCapture",
    permissions = {
        @Permission(strings = { Manifest.permission.RECEIVE_SMS, Manifest.permission.READ_SMS }, alias = "sms"),
        @Permission(strings = { "android.permission.POST_NOTIFICATIONS" }, alias = "notify")
    }
)
public class CapturePlugin extends Plugin {

    private static final String CHANNEL = "captures";
    private static final int NOTIFICATION_ID = 4210;
    private static final long DAY = 24L * 60 * 60 * 1000;

    private static WeakReference<CapturePlugin> live = new WeakReference<>(null);
    private static volatile boolean foreground = false;

    @Override
    public void load() {
        live = new WeakReference<>(this);
    }

    @Override
    protected void handleOnResume() {
        foreground = true;
        NotificationManagerCompat.from(getContext()).cancel(NOTIFICATION_ID);
        if (CaptureStore.pendingCount(getContext()) > 0) notifyListeners("pending", new JSObject());
    }

    @Override
    protected void handleOnPause() {
        foreground = false;
    }

    /** Called by the receivers. Hands the alert to the open app, or leaves a quiet notification. */
    static void onCaptured(Context context) {
        CapturePlugin p = live.get();
        if (p != null && foreground) {
            p.getActivity().runOnUiThread(() -> p.notifyListeners("pending", new JSObject()));
            return;
        }
        showWaiting(context.getApplicationContext());
    }

    private static void showWaiting(Context c) {
        if (Build.VERSION.SDK_INT >= 33
            && ContextCompat.checkSelfPermission(c, "android.permission.POST_NOTIFICATIONS") != PackageManager.PERMISSION_GRANTED) return;
        NotificationManager nm = c.getSystemService(NotificationManager.class);
        if (nm == null) return;
        if (nm.getNotificationChannel(CHANNEL) == null) {
            NotificationChannel ch = new NotificationChannel(CHANNEL, "Captured bank alerts", NotificationManager.IMPORTANCE_LOW);
            ch.setDescription("Shows when bank or wallet alerts are waiting to be added to Khata.");
            nm.createNotificationChannel(ch);
        }
        int n = CaptureStore.pendingCount(c);
        if (n == 0) return;
        Intent open = c.getPackageManager().getLaunchIntentForPackage(c.getPackageName());
        if (open == null) return;
        open.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_SINGLE_TOP);
        PendingIntent pi = PendingIntent.getActivity(c, 0, open, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
        String title = n == 1 ? "1 bank alert captured" : n + " bank alerts captured";
        NotificationCompat.Builder b = new NotificationCompat.Builder(c, CHANNEL)
            .setSmallIcon(c.getApplicationInfo().icon)
            .setContentTitle(title)
            .setContentText("Open Khata to add it to your ledger.")
            .setNumber(n)
            .setOnlyAlertOnce(true)
            .setAutoCancel(true)
            .setContentIntent(pi);
        nm.notify(NOTIFICATION_ID, b.build());
    }

    // ---- status and settings ----

    @PluginMethod
    public void status(PluginCall call) {
        Context c = getContext();
        JSObject r = new JSObject();
        r.put("smsPermission", getPermissionState("sms") == PermissionState.GRANTED);
        r.put("smsEnabled", CaptureStore.smsEnabled(c));
        r.put("notificationAccess", hasNotificationAccess(c));
        r.put("listenerConnected", BankNotificationListener.isConnected());
        r.put("appsEnabled", CaptureStore.appsEnabled(c));
        r.put("packages", new JSArray(new ArrayList<>(CaptureStore.packages(c))));
        r.put("postNotifications", Build.VERSION.SDK_INT < 33 || getPermissionState("notify") == PermissionState.GRANTED);
        r.put("pending", CaptureStore.pendingCount(c));
        r.put("sdk", Build.VERSION.SDK_INT);
        call.resolve(r);
    }

    @PluginMethod
    public void setConfig(PluginCall call) {
        List<String> pkgs = null;
        JSArray arr = call.getArray("packages");
        if (arr != null) pkgs = CaptureStore.toList(arr);
        CaptureStore.setConfig(getContext(), call.getBoolean("smsEnabled"), call.getBoolean("appsEnabled"), pkgs);
        status(call);
    }

    // ---- SMS ----

    @PluginMethod
    public void requestSms(PluginCall call) {
        if (getPermissionState("sms") == PermissionState.GRANTED) {
            smsResult(call);
            return;
        }
        requestPermissionForAlias("sms", call, "smsResult");
    }

    @PermissionCallback
    private void smsResult(PluginCall call) {
        // granting access doesn't switch capture on: "Add past alerts" asks for the same permission
        boolean ok = getPermissionState("sms") == PermissionState.GRANTED;
        JSObject r = new JSObject();
        r.put("granted", ok);
        call.resolve(r);
    }

    @PluginMethod
    public void requestNotify(PluginCall call) {
        if (Build.VERSION.SDK_INT < 33 || getPermissionState("notify") == PermissionState.GRANTED) {
            notifyResult(call);
            return;
        }
        requestPermissionForAlias("notify", call, "notifyResult");
    }

    @PermissionCallback
    private void notifyResult(PluginCall call) {
        JSObject r = new JSObject();
        r.put("granted", Build.VERSION.SDK_INT < 33 || getPermissionState("notify") == PermissionState.GRANTED);
        call.resolve(r);
    }

    /** Alerts already in the inbox from the last `days` days (default 90), newest first, money-looking ones only. */
    @PluginMethod
    public void readInbox(PluginCall call) {
        if (getPermissionState("sms") != PermissionState.GRANTED) {
            call.reject("SMS permission not granted", "NO_PERMISSION");
            return;
        }
        int days = Math.max(1, Math.min(365, call.getInt("days", 90)));
        int limit = Math.max(1, Math.min(5000, call.getInt("limit", 2000)));
        long since = System.currentTimeMillis() - days * DAY;
        Context c = getContext();
        getBridge().execute(() -> {
            JSArray out = new JSArray();
            String[] cols = { Telephony.Sms.ADDRESS, Telephony.Sms.BODY, Telephony.Sms.DATE };
            try (Cursor cur = c.getContentResolver().query(
                Telephony.Sms.Inbox.CONTENT_URI, cols, Telephony.Sms.DATE + " >= ?", new String[] { String.valueOf(since) },
                Telephony.Sms.DATE + " DESC")) {
                if (cur != null) {
                    while (cur.moveToNext() && out.length() < limit) {
                        String body = cur.getString(1);
                        if (!CaptureStore.looksFinancial(body)) continue;
                        JSObject o = new JSObject();
                        o.put("sender", cur.getString(0) == null ? "" : cur.getString(0));
                        o.put("text", body);
                        o.put("time", cur.getLong(2));
                        out.put(o);
                    }
                }
            } catch (RuntimeException e) {
                call.reject("Couldn't read messages", "READ_FAILED", e);
                return;
            }
            JSObject r = new JSObject();
            r.put("messages", out);
            call.resolve(r);
        });
    }

    // ---- bank and wallet apps ----

    @PluginMethod
    public void openNotificationAccess(PluginCall call) {
        Context c = getContext();
        Intent i;
        if (Build.VERSION.SDK_INT >= 30) {
            i = new Intent(Settings.ACTION_NOTIFICATION_LISTENER_DETAIL_SETTINGS);
            i.putExtra(Settings.EXTRA_NOTIFICATION_LISTENER_COMPONENT_NAME, new ComponentName(c, BankNotificationListener.class).flattenToString());
        } else {
            i = new Intent(Settings.ACTION_NOTIFICATION_LISTENER_SETTINGS);
        }
        i.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
        try {
            c.startActivity(i);
        } catch (RuntimeException e) {
            c.startActivity(new Intent(Settings.ACTION_NOTIFICATION_LISTENER_SETTINGS).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK));
        }
        call.resolve();
    }

    /** App info page, where "Allow restricted settings" lives for apps installed outside the Play Store. */
    @PluginMethod
    public void openAppSettings(PluginCall call) {
        Intent i = new Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS, Uri.fromParts("package", getContext().getPackageName(), null));
        i.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
        getContext().startActivity(i);
        call.resolve();
    }

    /** Apps on the home screen, so the user can pick their bank and wallet apps. Names only, no icons or usage. */
    @PluginMethod
    public void listApps(PluginCall call) {
        Context c = getContext();
        getBridge().execute(() -> {
            PackageManager pm = c.getPackageManager();
            Intent launcher = new Intent(Intent.ACTION_MAIN).addCategory(Intent.CATEGORY_LAUNCHER);
            List<ResolveInfo> found = pm.queryIntentActivities(launcher, 0);
            JSArray out = new JSArray();
            List<String> seen = new ArrayList<>();
            for (ResolveInfo ri : found) {
                String pkg = ri.activityInfo.packageName;
                if (pkg.equals(c.getPackageName()) || seen.contains(pkg)) continue;
                seen.add(pkg);
                JSObject o = new JSObject();
                o.put("package", pkg);
                o.put("label", String.valueOf(ri.loadLabel(pm)));
                out.put(o);
            }
            JSObject r = new JSObject();
            r.put("apps", out);
            call.resolve(r);
        });
    }

    // ---- queue ----

    @PluginMethod
    public void pending(PluginCall call) {
        JSObject r = new JSObject();
        try {
            r.put("items", new JSArray(CaptureStore.pending(getContext()).toString()));
        } catch (JSONException e) {
            r.put("items", new JSArray());
        }
        call.resolve(r);
    }

    @PluginMethod
    public void ack(PluginCall call) {
        JSONArray ids = call.getArray("ids");
        CaptureStore.ack(getContext(), CaptureStore.toList(ids));
        if (CaptureStore.pendingCount(getContext()) == 0) NotificationManagerCompat.from(getContext()).cancel(NOTIFICATION_ID);
        call.resolve();
    }

    private static boolean hasNotificationAccess(Context c) {
        return NotificationManagerCompat.getEnabledListenerPackages(c).contains(c.getPackageName());
    }
}
