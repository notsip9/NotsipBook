package com.notsipbook.app;

import android.content.Context;
import android.net.DhcpInfo;
import android.net.wifi.WifiInfo;
import android.net.wifi.WifiManager;

import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

import java.net.InetAddress;
import java.net.NetworkInterface;
import java.util.Collections;

@CapacitorPlugin(name = "LanRuntime")
public class LanRuntimePlugin extends Plugin {
    @PluginMethod
    public void getNetworkHints(PluginCall call) {
        JSObject result = new JSObject();

        try {
            Context context = getContext().getApplicationContext();
            WifiManager wifiManager = (WifiManager) context.getSystemService(Context.WIFI_SERVICE);
            DhcpInfo dhcpInfo = wifiManager != null ? wifiManager.getDhcpInfo() : null;
            WifiInfo wifiInfo = wifiManager != null ? wifiManager.getConnectionInfo() : null;

            result.put("ipAddress", firstNonEmpty(
                wifiInfo != null ? intToIp(wifiInfo.getIpAddress()) : null,
                dhcpInfo != null ? intToIp(dhcpInfo.ipAddress) : null,
                detectInterfaceIp()
            ));
            result.put("gateway", dhcpInfo != null ? intToIp(dhcpInfo.gateway) : null);
            result.put("netmask", dhcpInfo != null ? intToIp(dhcpInfo.netmask) : null);
        } catch (Exception error) {
            result.put("error", error.getMessage());
        }

        call.resolve(result);
    }

    private static String firstNonEmpty(String... candidates) {
        for (String candidate : candidates) {
            if (candidate != null && !candidate.isEmpty() && !"0.0.0.0".equals(candidate)) {
                return candidate;
            }
        }

        return null;
    }

    private static String intToIp(int value) {
        if (value == 0) {
            return null;
        }

        return (value & 0xff) + "."
            + ((value >> 8) & 0xff) + "."
            + ((value >> 16) & 0xff) + "."
            + ((value >> 24) & 0xff);
    }

    private static String detectInterfaceIp() {
        try {
            for (NetworkInterface networkInterface : Collections.list(NetworkInterface.getNetworkInterfaces())) {
                for (InetAddress address : Collections.list(networkInterface.getInetAddresses())) {
                    String hostAddress = address.getHostAddress();
                    if (!address.isLoopbackAddress() && hostAddress != null && hostAddress.matches("^\\d+\\.\\d+\\.\\d+\\.\\d+$")) {
                        return hostAddress;
                    }
                }
            }
        } catch (Exception ignored) {
            return null;
        }

        return null;
    }
}
