package com.notsipbook.app;

import android.os.Bundle;

import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {
    @Override
    public void onCreate(Bundle savedInstanceState) {
        registerPlugin(LanRuntimePlugin.class);
        registerPlugin(BackgroundCallsPlugin.class);
        super.onCreate(savedInstanceState);
    }

    @Override
    public void onResume() {
        super.onResume();
        BackgroundCallStorage.setAppVisible(this, true);
    }

    @Override
    public void onPause() {
        BackgroundCallStorage.setAppVisible(this, false);
        super.onPause();
    }
}
