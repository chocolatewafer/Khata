package app.khata.ledger.capture;

import android.app.Notification;
import android.content.pm.ApplicationInfo;
import android.content.pm.PackageManager;
import android.os.Bundle;
import android.service.notification.NotificationListenerService;
import android.service.notification.StatusBarNotification;

/**
 * Reads notifications from the bank and wallet apps the user switched on in Khata, and nothing else.
 * Many wallets (eSewa, Khalti, PhonePe…) confirm payments with an app notification instead of an SMS.
 * Android only binds this service after the user grants notification access in system settings.
 */
public class BankNotificationListener extends NotificationListenerService {

    private static volatile boolean connected = false;

    public static boolean isConnected() {
        return connected;
    }

    @Override
    public void onListenerConnected() {
        connected = true;
    }

    @Override
    public void onListenerDisconnected() {
        connected = false;
    }

    @Override
    public void onNotificationPosted(StatusBarNotification sbn) {
        if (sbn == null || !CaptureStore.appsEnabled(this)) return;
        String pkg = sbn.getPackageName();
        if (pkg == null || pkg.equals(getPackageName()) || !CaptureStore.packages(this).contains(pkg)) return;
        Notification n = sbn.getNotification();
        if (n == null || (n.flags & Notification.FLAG_GROUP_SUMMARY) != 0) return;

        Bundle x = n.extras;
        String title = str(x.getCharSequence(Notification.EXTRA_TITLE));
        String big = str(x.getCharSequence(Notification.EXTRA_BIG_TEXT));
        String text = big.isEmpty() ? str(x.getCharSequence(Notification.EXTRA_TEXT)) : big;
        if (text.isEmpty()) {
            CharSequence[] lines = x.getCharSequenceArray(Notification.EXTRA_TEXT_LINES);
            if (lines != null && lines.length > 0) text = str(lines[lines.length - 1]);
        }
        if (text.isEmpty()) return;
        String full = title.isEmpty() || text.startsWith(title) ? text : title + ". " + text;

        long when = n.when > 0 ? n.when : sbn.getPostTime();
        if (CaptureStore.add(this, "app", pkg, appLabel(pkg), full, when)) CapturePlugin.onCaptured(this);
    }

    private String appLabel(String pkg) {
        try {
            PackageManager pm = getPackageManager();
            ApplicationInfo ai = pm.getApplicationInfo(pkg, 0);
            return String.valueOf(pm.getApplicationLabel(ai));
        } catch (PackageManager.NameNotFoundException e) {
            return pkg;
        }
    }

    private static String str(CharSequence c) {
        return c == null ? "" : c.toString().trim();
    }
}
