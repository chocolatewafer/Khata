package app.khata.ledger.capture;

import android.content.Context;
import android.content.SharedPreferences;
import java.util.ArrayList;
import java.util.HashSet;
import java.util.List;
import java.util.Set;
import java.util.UUID;
import java.util.regex.Pattern;
import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

/**
 * Holds captured alerts until the web app has filed them, plus the user's capture settings.
 * The ledger itself lives in the WebView's IndexedDB, which native code can't reach while the app
 * is closed, so alerts wait here (only on this device) and are handed over the next time Khata runs.
 */
public final class CaptureStore {

    private static final String PREFS = "khata_capture";
    private static final String K_PENDING = "pending";
    private static final String K_SEEN = "seen";
    private static final String K_SMS = "smsEnabled";
    private static final String K_APPS = "appsEnabled";
    private static final String K_PACKAGES = "packages";
    private static final int MAX_PENDING = 500;
    private static final int MAX_SEEN = 300;
    /** Same text from the same source within this window is a re-post, not a second payment. */
    private static final long REPOST_WINDOW_MS = 10 * 60 * 1000;

    /**
     * A cheap first pass so we never keep personal messages: the text has to read like a money
     * movement and contain a number. The web app's parser makes the real decision.
     */
    private static final Pattern MONEY_WORDS = Pattern.compile(
        "\\b(?:debit(?:ed)?|credit(?:ed)?|paid|spent|sent|received|withdrawn?|withdrawal|purchase[ds]?|deducted|transferred|"
            + "refund(?:ed)?|deposited|txn|transaction|payment)\\b|\\b(?:rs|inr|npr|nrs)(?![a-z])|₹|रु",
        Pattern.CASE_INSENSITIVE
    );
    /** One-time passwords are never stored, unless the text also says money has already moved ("Never share your OTP" footers). */
    private static final Pattern OTP = Pattern.compile("\\b(?:otp|one[- ]time password|verification code)\\b", Pattern.CASE_INSENSITIVE);
    private static final Pattern MOVED = Pattern.compile(
        "\\b(?:debited|credited|withdrawn|deposited|spent|deducted|received)\\b", Pattern.CASE_INSENSITIVE);
    private static final Pattern DIGIT = Pattern.compile("\\d");

    private static final Object LOCK = new Object();

    private CaptureStore() {}

    private static SharedPreferences prefs(Context c) {
        return c.getApplicationContext().getSharedPreferences(PREFS, Context.MODE_PRIVATE);
    }

    public static boolean looksFinancial(String text) {
        if (text == null || text.length() < 12) return false;
        if (OTP.matcher(text).find() && !MOVED.matcher(text).find()) return false;
        return DIGIT.matcher(text).find() && MONEY_WORDS.matcher(text).find();
    }

    public static boolean smsEnabled(Context c) {
        return prefs(c).getBoolean(K_SMS, false);
    }

    public static boolean appsEnabled(Context c) {
        return prefs(c).getBoolean(K_APPS, false);
    }

    public static Set<String> packages(Context c) {
        return new HashSet<>(prefs(c).getStringSet(K_PACKAGES, new HashSet<>()));
    }

    public static void setConfig(Context c, Boolean sms, Boolean apps, List<String> pkgs) {
        SharedPreferences.Editor e = prefs(c).edit();
        if (sms != null) e.putBoolean(K_SMS, sms);
        if (apps != null) e.putBoolean(K_APPS, apps);
        if (pkgs != null) e.putStringSet(K_PACKAGES, new HashSet<>(pkgs));
        e.apply();
    }

    /**
     * Queues an alert. Returns false when it was skipped: not financial, or the exact same text from
     * the same source was already captured (apps often re-post a notification while it updates).
     */
    public static boolean add(Context c, String channel, String source, String label, String text, long time) {
        if (!looksFinancial(text)) return false;
        String fingerprint = channel + "|" + source + "|" + text.trim();
        synchronized (LOCK) {
            SharedPreferences p = prefs(c);
            try {
                // apps re-post the same notification while it updates; a repeat hours later is a new payment
                JSONArray seen = new JSONArray(p.getString(K_SEEN, "[]"));
                String hash = Integer.toHexString(fingerprint.hashCode()) + ":" + fingerprint.length();
                long now = System.currentTimeMillis();
                JSONArray fresh = new JSONArray();
                for (int i = 0; i < seen.length(); i++) {
                    JSONObject e = seen.optJSONObject(i);
                    if (e == null || now - e.optLong("t") > REPOST_WINDOW_MS) continue;
                    if (hash.equals(e.optString("h"))) return false;
                    fresh.put(e);
                }
                fresh.put(new JSONObject().put("h", hash).put("t", now));
                while (fresh.length() > MAX_SEEN) fresh.remove(0);
                seen = fresh;

                JSONArray pending = new JSONArray(p.getString(K_PENDING, "[]"));
                JSONObject o = new JSONObject();
                o.put("id", UUID.randomUUID().toString());
                o.put("channel", channel);
                o.put("source", source == null ? "" : source);
                o.put("label", label == null ? "" : label);
                o.put("text", text.trim());
                o.put("time", time);
                pending.put(o);
                while (pending.length() > MAX_PENDING) pending.remove(0);

                p.edit().putString(K_SEEN, seen.toString()).putString(K_PENDING, pending.toString()).apply();
                return true;
            } catch (JSONException e) {
                return false;
            }
        }
    }

    public static JSONArray pending(Context c) {
        synchronized (LOCK) {
            try {
                return new JSONArray(prefs(c).getString(K_PENDING, "[]"));
            } catch (JSONException e) {
                return new JSONArray();
            }
        }
    }

    public static int pendingCount(Context c) {
        return pending(c).length();
    }

    /** Drops alerts the web app has handled (filed, or judged not to be a transaction). */
    public static void ack(Context c, List<String> ids) {
        Set<String> done = new HashSet<>(ids);
        synchronized (LOCK) {
            JSONArray pending = pending(c);
            JSONArray keep = new JSONArray();
            for (int i = 0; i < pending.length(); i++) {
                JSONObject o = pending.optJSONObject(i);
                if (o != null && !done.contains(o.optString("id"))) keep.put(o);
            }
            prefs(c).edit().putString(K_PENDING, keep.toString()).apply();
        }
    }

    public static List<String> toList(JSONArray a) {
        List<String> out = new ArrayList<>();
        if (a == null) return out;
        for (int i = 0; i < a.length(); i++) {
            String s = a.optString(i, null);
            if (s != null) out.add(s);
        }
        return out;
    }
}
