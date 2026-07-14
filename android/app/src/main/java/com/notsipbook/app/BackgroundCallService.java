package com.notsipbook.app;

import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.app.Service;
import android.content.Context;
import android.content.Intent;
import android.os.Build;
import android.os.IBinder;
import android.util.Log;

import androidx.annotation.Nullable;
import androidx.core.app.NotificationCompat;
import androidx.core.app.NotificationManagerCompat;
import androidx.core.app.Person;
import androidx.core.app.ServiceCompat;

import org.json.JSONException;
import org.json.JSONObject;

import java.io.IOException;
import java.net.URI;
import java.util.HashMap;
import java.util.Map;

import io.socket.client.IO;
import io.socket.client.Socket;
import io.socket.emitter.Emitter;
import okhttp3.MediaType;
import okhttp3.OkHttpClient;
import okhttp3.Request;
import okhttp3.RequestBody;
import okhttp3.Response;

public class BackgroundCallService extends Service {
    public static final String ACTION_SYNC_SESSION = "com.notsipbook.app.action.SYNC_BACKGROUND_CALL_SESSION";
    public static final String ACTION_STOP = "com.notsipbook.app.action.STOP_BACKGROUND_CALL_SERVICE";
    public static final String ACTION_DECLINE_CALL = "com.notsipbook.app.action.DECLINE_BACKGROUND_CALL";
    public static final String ACTION_ANSWER_CALL = "com.notsipbook.app.action.ANSWER_BACKGROUND_CALL";

    private static final String TAG = "BackgroundCallService";
    private static final String EXTRA_CALL_ID = "callId";
    private static final String STATUS_CHANNEL_ID = "notsip_background_runtime";
    private static final String CALL_CHANNEL_ID = "notsip_incoming_calls";
    private static final int STATUS_NOTIFICATION_ID = 81001;
    private static final int INCOMING_CALL_NOTIFICATION_ID = 81002;
    private static final MediaType JSON_MEDIA_TYPE = MediaType.get("application/json; charset=utf-8");

    private final OkHttpClient httpClient = new OkHttpClient();
    private Socket socket;
    private String activeOrigin;
    private String activeAccessToken;
    private boolean runningInForeground;

    public static void startOrSync(Context context) {
        Intent intent = new Intent(context, BackgroundCallService.class);
        intent.setAction(ACTION_SYNC_SESSION);
        androidx.core.content.ContextCompat.startForegroundService(context.getApplicationContext(), intent);
    }

    public static void stopService(Context context) {
        Intent intent = new Intent(context, BackgroundCallService.class);
        intent.setAction(ACTION_STOP);
        context.getApplicationContext().startService(intent);
    }

    public static void clearIncomingCallNotification(Context context) {
        NotificationManagerCompat.from(context.getApplicationContext()).cancel(INCOMING_CALL_NOTIFICATION_ID);
    }

    @Override
    public void onCreate() {
        super.onCreate();
        createNotificationChannels();
    }

    @Override
    public int onStartCommand(Intent intent, int flags, int startId) {
        String action = intent != null ? intent.getAction() : ACTION_SYNC_SESSION;
        if (ACTION_STOP.equals(action)) {
            stopRuntime();
            return START_NOT_STICKY;
        }

        if (ACTION_DECLINE_CALL.equals(action)) {
            handleDeclineAction(intent != null ? intent.getStringExtra(EXTRA_CALL_ID) : null);
            return START_STICKY;
        }

        if (ACTION_ANSWER_CALL.equals(action)) {
            handleAnswerAction(intent != null ? intent.getStringExtra(EXTRA_CALL_ID) : null);
            return START_STICKY;
        }

        ensureForeground("Background calls are ready on this phone.");
        connectFromStoredSession();
        return START_STICKY;
    }

    @Override
    public void onDestroy() {
        disconnectSocket();
        super.onDestroy();
    }

    @Nullable
    @Override
    public IBinder onBind(Intent intent) {
        return null;
    }

    private void ensureForeground(String statusText) {
        NotificationCompat.Builder builder = new NotificationCompat.Builder(this, STATUS_CHANNEL_ID)
            .setSmallIcon(R.mipmap.ic_launcher_round)
            .setContentTitle("NotsipBook background calls")
            .setContentText(statusText)
            .setPriority(NotificationCompat.PRIORITY_LOW)
            .setCategory(NotificationCompat.CATEGORY_SERVICE)
            .setOngoing(true)
            .setOnlyAlertOnce(true)
            .setSilent(true);

        if (!runningInForeground) {
            ServiceCompat.startForeground(
                this,
                STATUS_NOTIFICATION_ID,
                builder.build(),
                Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q ? android.content.pm.ServiceInfo.FOREGROUND_SERVICE_TYPE_DATA_SYNC : 0
            );
            runningInForeground = true;
            return;
        }

        NotificationManagerCompat.from(this).notify(STATUS_NOTIFICATION_ID, builder.build());
    }

    private void connectFromStoredSession() {
        JSONObject session = BackgroundCallStorage.readSession(this);
        if (session == null) {
            stopRuntime();
            return;
        }

        String origin = normalizeOrigin(session.optString("backendOrigin", ""));
        String accessToken = session.optString("accessToken", "");

        if (origin.isEmpty() || accessToken.isEmpty()) {
            stopRuntime();
            return;
        }

        if (socket != null && origin.equals(activeOrigin) && accessToken.equals(activeAccessToken) && socket.connected()) {
            return;
        }

        disconnectSocket();
        activeOrigin = origin;
        activeAccessToken = accessToken;

        try {
            Map<String, String> auth = new HashMap<>();
            auth.put("token", accessToken);
            auth.put("mode", "background_calls");

            IO.Options options = IO.Options.builder()
                .setAuth(auth)
                .setForceNew(true)
                .setMultiplex(false)
                .setReconnection(true)
                .setReconnectionAttempts(Integer.MAX_VALUE)
                .setReconnectionDelay(1000)
                .setReconnectionDelayMax(5000)
                .setTimeout(20000)
                .setPath("/socket.io/")
                .setTransports(new String[] { "polling", "websocket" })
                .setUpgrade(true)
                .build();

            socket = IO.socket(URI.create(origin), options);
            bindSocketListeners(socket);
            socket.connect();
            ensureForeground("Listening for incoming calls in the background.");
        } catch (Exception error) {
            Log.e(TAG, "Unable to connect the background call socket.", error);
            ensureForeground("Background calls are reconnecting.");
        }
    }

    private void bindSocketListeners(Socket nextSocket) {
        nextSocket.on(Socket.EVENT_CONNECT, args -> ensureForeground("Background calls are connected."));
        nextSocket.on(Socket.EVENT_DISCONNECT, args -> ensureForeground("Background calls are reconnecting."));
        nextSocket.on(Socket.EVENT_CONNECT_ERROR, args -> {
            Log.w(TAG, "Background call socket connect error: " + describeSocketError(args));
            ensureForeground("Background calls are reconnecting.");
        });

        nextSocket.on("calling_system", args -> {
            JSONObject payload = extractJson(args);
            if (payload == null) {
                return;
            }

            try {
                JSONObject pending = BackgroundCallStorage.mergePendingCall(this, payload);
                if (!BackgroundCallStorage.isAppVisible(this)) {
                    showIncomingCallNotification(pending);
                }
            } catch (JSONException error) {
                Log.e(TAG, "Unable to persist an incoming background call.", error);
            }
        });

        nextSocket.on("call_offer", args -> {
            JSONObject payload = extractJson(args);
            if (payload == null) {
                return;
            }

            try {
                JSONObject pending = BackgroundCallStorage.readPendingCall(this);
                if (pending == null || !pending.optString("callId").equals(payload.optString("callId"))) {
                    return;
                }

                JSONObject merged = BackgroundCallStorage.mergePendingCall(this, payload);
                if (!BackgroundCallStorage.isAppVisible(this)) {
                    showIncomingCallNotification(merged);
                }
            } catch (JSONException error) {
                Log.e(TAG, "Unable to merge a background call offer.", error);
            }
        });

        Emitter.Listener clearPendingCall = args -> {
            JSONObject payload = extractJson(args);
            if (payload == null) {
                return;
            }

            clearPendingCallIfMatches(payload.optString("callId", ""));
        };

        nextSocket.on("call_hangup", clearPendingCall);
        nextSocket.on("calling_system_update", args -> {
            JSONObject payload = extractJson(args);
            if (payload == null) {
                return;
            }

            String status = payload.optString("status", "");
            if ("COMPLETED".equals(status) || "CANCELLED".equals(status) || "MISSED".equals(status) || "REJECTED".equals(status)) {
                clearPendingCallIfMatches(payload.optString("callId", ""));
            }
        });
    }

    private void handleAnswerAction(@Nullable String callId) {
        JSONObject pending = BackgroundCallStorage.readPendingCall(this);
        if (pending == null || callId == null || !callId.equals(pending.optString("callId"))) {
            return;
        }

        try {
            pending.put("autoAnswerRequested", true);
            BackgroundCallStorage.writePendingCall(this, pending);
        } catch (JSONException error) {
            Log.e(TAG, "Unable to mark the pending call for auto-answer.", error);
        }

        clearIncomingCallNotification(this);
        launchCallActivity(true);
    }

    private void handleDeclineAction(@Nullable String callId) {
        JSONObject pending = BackgroundCallStorage.readPendingCall(this);
        if (pending == null || callId == null || !callId.equals(pending.optString("callId"))) {
            clearPendingCallIfMatches(callId == null ? "" : callId);
            return;
        }

        String callerId = pending.optString("callerId", "");
        if (!callerId.isEmpty() && socket != null) {
            try {
                JSONObject hangupPayload = new JSONObject();
                hangupPayload.put("targetUserId", callerId);
                hangupPayload.put("callId", callId);
                hangupPayload.put("reason", "rejected");
                socket.emit("call_hangup", hangupPayload);
            } catch (JSONException error) {
                Log.e(TAG, "Unable to emit the native call rejection.", error);
            }
        }

        patchCallStatus(callId, "REJECTED", "declinedAt");
        clearPendingCallIfMatches(callId);
    }

    private void clearPendingCallIfMatches(String callId) {
        if (callId == null || callId.isEmpty()) {
            return;
        }

        JSONObject pending = BackgroundCallStorage.readPendingCall(this);
        if (pending != null && callId.equals(pending.optString("callId"))) {
            BackgroundCallStorage.clearPendingCall(this);
            clearIncomingCallNotification(this);
        }
    }

    private void launchCallActivity(boolean autoAnswer) {
        Intent launchIntent = new Intent(this, MainActivity.class);
        launchIntent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_SINGLE_TOP | Intent.FLAG_ACTIVITY_CLEAR_TOP);
        launchIntent.putExtra("notsip_background_call", true);
        launchIntent.putExtra("notsip_background_call_auto_answer", autoAnswer);
        startActivity(launchIntent);
    }

    private void showIncomingCallNotification(JSONObject call) {
        String callId = call.optString("callId", String.valueOf(System.currentTimeMillis()));
        String callerUsername = call.optString("callerUsername", "NotsipBook");
        boolean isVideo = "VIDEO".equalsIgnoreCase(call.optString("callType", "VOICE"));
        String callKind = isVideo ? "Video call" : "Voice call";

        Person caller = new Person.Builder()
            .setName("@" + callerUsername)
            .setImportant(true)
            .build();

        Intent openIntent = new Intent(this, MainActivity.class);
        openIntent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_SINGLE_TOP | Intent.FLAG_ACTIVITY_CLEAR_TOP);
        openIntent.putExtra("notsip_background_call", true);
        PendingIntent contentIntent = PendingIntent.getActivity(
            this,
            ("open:" + callId).hashCode(),
            openIntent,
            PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE
        );

        Intent answerIntent = new Intent(this, BackgroundCallService.class);
        answerIntent.setAction(ACTION_ANSWER_CALL);
        answerIntent.putExtra(EXTRA_CALL_ID, callId);
        PendingIntent answerPendingIntent = PendingIntent.getService(
            this,
            ("answer:" + callId).hashCode(),
            answerIntent,
            PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE
        );

        Intent declineIntent = new Intent(this, BackgroundCallService.class);
        declineIntent.setAction(ACTION_DECLINE_CALL);
        declineIntent.putExtra(EXTRA_CALL_ID, callId);
        PendingIntent declinePendingIntent = PendingIntent.getService(
            this,
            ("decline:" + callId).hashCode(),
            declineIntent,
            PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE
        );

        NotificationCompat.Builder builder = new NotificationCompat.Builder(this, CALL_CHANNEL_ID)
            .setSmallIcon(R.mipmap.ic_launcher_round)
            .setContentTitle(caller.getName())
            .setContentText(callKind + " on NotsipBook")
            .setPriority(NotificationCompat.PRIORITY_MAX)
            .setCategory(NotificationCompat.CATEGORY_CALL)
            .setVisibility(NotificationCompat.VISIBILITY_PUBLIC)
            .setOngoing(true)
            .setAutoCancel(false)
            .setContentIntent(contentIntent)
            .setFullScreenIntent(contentIntent, true)
            .setStyle(new NotificationCompat.BigTextStyle().bigText(callKind + " from @" + callerUsername))
            .addAction(0, "Decline", declinePendingIntent)
            .addAction(0, "Answer", answerPendingIntent)
            .setSound(android.provider.Settings.System.DEFAULT_RINGTONE_URI)
            .setVibrate(new long[] { 0, 350, 200, 350, 200, 500 });

        NotificationManagerCompat.from(this).notify(INCOMING_CALL_NOTIFICATION_ID, builder.build());
    }

    private void patchCallStatus(String callId, String status, String timestampKey) {
        JSONObject session = BackgroundCallStorage.readSession(this);
        if (session == null) {
            return;
        }

        String origin = normalizeOrigin(session.optString("backendOrigin", ""));
        String accessToken = session.optString("accessToken", "");
        if (origin.isEmpty() || accessToken.isEmpty()) {
            return;
        }

        JSONObject metadata = new JSONObject();
        JSONObject body = new JSONObject();

        try {
            metadata.put(timestampKey, System.currentTimeMillis());
            body.put("status", status);
            body.put("endedAt", new java.util.Date().toInstant().toString());
            body.put("metadata", metadata);
        } catch (JSONException error) {
            Log.e(TAG, "Unable to build the background call status payload.", error);
            return;
        }

        Request request = new Request.Builder()
            .url(origin + "/api/v1/calls/" + callId)
            .header("Authorization", "Bearer " + accessToken)
            .patch(RequestBody.create(body.toString(), JSON_MEDIA_TYPE))
            .build();

        try (Response response = httpClient.newCall(request).execute()) {
            if (!response.isSuccessful()) {
                Log.w(TAG, "Background call status update failed: HTTP " + response.code());
            }
        } catch (IOException error) {
            Log.e(TAG, "Unable to persist the background call status.", error);
        }
    }

    private void stopRuntime() {
        disconnectSocket();
        clearIncomingCallNotification(this);
        stopForeground(STOP_FOREGROUND_REMOVE);
        runningInForeground = false;
        stopSelf();
    }

    private void disconnectSocket() {
        if (socket != null) {
            socket.off();
            socket.disconnect();
            socket.close();
            socket = null;
        }
    }

    private JSONObject extractJson(Object... args) {
        if (args == null || args.length == 0 || !(args[0] instanceof JSONObject)) {
            return null;
        }

        return (JSONObject) args[0];
    }

    private String normalizeOrigin(String value) {
        if (value == null) {
            return "";
        }

        String trimmed = value.trim();
        while (trimmed.endsWith("/")) {
            trimmed = trimmed.substring(0, trimmed.length() - 1);
        }

        return trimmed;
    }

    private String describeSocketError(Object... args) {
        if (args == null || args.length == 0 || args[0] == null) {
            return "unknown";
        }

        return String.valueOf(args[0]);
    }

    private void createNotificationChannels() {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) {
            return;
        }

        NotificationManager manager = getSystemService(NotificationManager.class);
        if (manager == null) {
            return;
        }

        NotificationChannel statusChannel = new NotificationChannel(
            STATUS_CHANNEL_ID,
            "NotsipBook background calls",
            NotificationManager.IMPORTANCE_LOW
        );
        statusChannel.setDescription("Keeps NotsipBook incoming calls available while the app is in the background.");
        statusChannel.setSound(null, null);
        statusChannel.enableVibration(false);

        NotificationChannel callChannel = new NotificationChannel(
            CALL_CHANNEL_ID,
            "NotsipBook incoming calls",
            NotificationManager.IMPORTANCE_HIGH
        );
        callChannel.setDescription("Incoming NotsipBook calls");
        callChannel.enableVibration(true);
        callChannel.setLockscreenVisibility(android.app.Notification.VISIBILITY_PUBLIC);

        manager.createNotificationChannel(statusChannel);
        manager.createNotificationChannel(callChannel);
    }
}
