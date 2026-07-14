package com.notsipbook.app;

import android.content.Context;
import android.content.SharedPreferences;

import org.json.JSONException;
import org.json.JSONObject;

import java.util.Iterator;

public final class BackgroundCallStorage {
    private static final String PREFS_NAME = "notsip_background_calls_v1";
    private static final String KEY_SESSION = "session";
    private static final String KEY_PENDING_CALL = "pending_call";
    private static final String KEY_APP_VISIBLE = "app_visible";

    private BackgroundCallStorage() {
    }

    private static SharedPreferences prefs(Context context) {
        return context.getApplicationContext().getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE);
    }

    public static void writeSession(Context context, JSONObject session) {
        prefs(context).edit().putString(KEY_SESSION, session.toString()).apply();
    }

    public static JSONObject readSession(Context context) {
        return readJson(context, KEY_SESSION);
    }

    public static void clearSession(Context context) {
        prefs(context).edit().remove(KEY_SESSION).apply();
    }

    public static void writePendingCall(Context context, JSONObject pendingCall) {
        prefs(context).edit().putString(KEY_PENDING_CALL, pendingCall.toString()).apply();
    }

    public static JSONObject readPendingCall(Context context) {
        return readJson(context, KEY_PENDING_CALL);
    }

    public static void clearPendingCall(Context context) {
        prefs(context).edit().remove(KEY_PENDING_CALL).apply();
    }

    public static JSONObject mergePendingCall(Context context, JSONObject update) throws JSONException {
        JSONObject current = readPendingCall(context);
        JSONObject merged = current != null ? new JSONObject(current.toString()) : new JSONObject();
        Iterator<String> keys = update.keys();

        while (keys.hasNext()) {
            String key = keys.next();
            merged.put(key, update.opt(key));
        }

        if (!merged.has("receivedAt")) {
            merged.put("receivedAt", System.currentTimeMillis());
        }

        if (!merged.has("autoAnswerRequested")) {
            merged.put("autoAnswerRequested", false);
        }

        writePendingCall(context, merged);
        return merged;
    }

    public static void setAppVisible(Context context, boolean visible) {
        prefs(context).edit().putBoolean(KEY_APP_VISIBLE, visible).apply();
    }

    public static boolean isAppVisible(Context context) {
        return prefs(context).getBoolean(KEY_APP_VISIBLE, false);
    }

    private static JSONObject readJson(Context context, String key) {
        String raw = prefs(context).getString(key, null);
        if (raw == null || raw.isEmpty()) {
            return null;
        }

        try {
            return new JSONObject(raw);
        } catch (JSONException ignored) {
            prefs(context).edit().remove(key).apply();
            return null;
        }
    }
}
