package app.khata.ledger.capture;

import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.provider.Telephony;
import android.telephony.SmsMessage;
import java.util.LinkedHashMap;
import java.util.Map;

/**
 * Receives every incoming SMS (declared in the manifest, so it runs even when Khata is closed) and
 * keeps only ones that look like bank or wallet alerts. Long alerts arrive in parts; they're joined
 * per sender before the check.
 */
public class SmsReceiver extends BroadcastReceiver {

    @Override
    public void onReceive(Context context, Intent intent) {
        if (!Telephony.Sms.Intents.SMS_RECEIVED_ACTION.equals(intent.getAction())) return;
        if (!CaptureStore.smsEnabled(context)) return;
        SmsMessage[] parts;
        try {
            parts = Telephony.Sms.Intents.getMessagesFromIntent(intent);
        } catch (RuntimeException e) {
            return;
        }
        if (parts == null) return;

        Map<String, StringBuilder> bySender = new LinkedHashMap<>();
        Map<String, Long> times = new LinkedHashMap<>();
        for (SmsMessage m : parts) {
            if (m == null) continue;
            String from = m.getDisplayOriginatingAddress();
            if (from == null) from = "";
            StringBuilder sb = bySender.get(from);
            if (sb == null) {
                sb = new StringBuilder();
                bySender.put(from, sb);
                times.put(from, m.getTimestampMillis());
            }
            String body = m.getDisplayMessageBody();
            if (body != null) sb.append(body);
        }

        boolean any = false;
        for (Map.Entry<String, StringBuilder> e : bySender.entrySet()) {
            Long t = times.get(e.getKey());
            any |= CaptureStore.add(context, "sms", e.getKey(), e.getKey(), e.getValue().toString(), t == null ? System.currentTimeMillis() : t);
        }
        if (any) CapturePlugin.onCaptured(context);
    }
}
