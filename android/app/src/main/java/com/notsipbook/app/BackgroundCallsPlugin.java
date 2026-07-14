package com.notsipbook.app;

import android.Manifest;
import android.os.Build;

import com.getcapacitor.JSObject;
import com.getcapacitor.PermissionState;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.annotation.Permission;
import com.getcapacitor.annotation.PermissionCallback;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

import org.json.JSONException;
import org.json.JSONObject;

@CapacitorPlugin(
    name = "BackgroundCalls",
    permissions = {
        @Permission(strings = { Manifest.permission.POST_NOTIFICATIONS }, alias = "notifications")
    }
)
public class BackgroundCallsPlugin extends Plugin {
    @PluginMethod
    public void configure(PluginCall call) {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU && getPermissionState("notifications") != PermissionState.GRANTED) {
            requestPermissionForAlias("notifications", call, "finishConfigure");
            return;
        }

        completeConfigureSession(call);
    }

    @PermissionCallback
    private void finishConfigure(PluginCall call) {
        completeConfigureSession(call);
    }

    private void completeConfigureSession(PluginCall call) {
        String backendOrigin = call.getString("backendOrigin");
        String accessToken = call.getString("accessToken");
        String userId = call.getString("userId");
        String username = call.getString("username");

        if (backendOrigin == null || accessToken == null || userId == null || username == null) {
            call.reject("backendOrigin, accessToken, userId, and username are required.");
            return;
        }

        try {
            JSONObject session = new JSONObject();
            session.put("backendOrigin", backendOrigin);
            session.put("accessToken", accessToken);
            session.put("userId", userId);
            session.put("username", username);
            session.put("updatedAt", System.currentTimeMillis());
            BackgroundCallStorage.writeSession(getContext(), session);
            BackgroundCallService.startOrSync(getContext());

            JSObject result = new JSObject();
            result.put("configured", true);
            result.put(
                "notificationsEnabled",
                Build.VERSION.SDK_INT < Build.VERSION_CODES.TIRAMISU || getPermissionState("notifications") == PermissionState.GRANTED
            );
            call.resolve(result);
        } catch (JSONException error) {
            call.reject(error.getMessage(), error);
        }
    }

    @PluginMethod
    public void stop(PluginCall call) {
        BackgroundCallStorage.clearPendingCall(getContext());
        BackgroundCallStorage.clearSession(getContext());
        BackgroundCallService.stopService(getContext());
        call.resolve();
    }

    @PluginMethod
    public void getPendingCall(PluginCall call) {
        JSONObject pending = BackgroundCallStorage.readPendingCall(getContext());
        JSObject result = new JSObject();
        if (pending != null) {
            result.put("payloadJson", pending.toString());
        }
        call.resolve(result);
    }

    @PluginMethod
    public void clearPendingCall(PluginCall call) {
        String callId = call.getString("callId");
        JSONObject pending = BackgroundCallStorage.readPendingCall(getContext());
        if (pending == null || callId == null || callId.equals(pending.optString("callId"))) {
            BackgroundCallStorage.clearPendingCall(getContext());
            BackgroundCallService.clearIncomingCallNotification(getContext());
        }
        call.resolve();
    }

    @PluginMethod
    public void getStatus(PluginCall call) {
        JSObject result = new JSObject();
        result.put("hasSession", BackgroundCallStorage.readSession(getContext()) != null);
        result.put("hasPendingCall", BackgroundCallStorage.readPendingCall(getContext()) != null);
        result.put("appVisible", BackgroundCallStorage.isAppVisible(getContext()));
        call.resolve(result);
    }
}
