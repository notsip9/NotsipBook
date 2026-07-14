package com.notsip.os;

import android.app.Activity;
import android.content.BroadcastReceiver;
import android.content.ComponentName;
import android.content.Context;
import android.content.Intent;
import android.content.IntentFilter;
import android.content.pm.PackageManager;
import android.content.pm.ResolveInfo;
import android.graphics.Color;
import android.graphics.Typeface;
import android.graphics.drawable.Drawable;
import android.media.AudioManager;
import android.net.Uri;
import android.os.BatteryManager;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.provider.MediaStore;
import android.provider.Settings;
import android.view.Gravity;
import android.view.View;
import android.view.ViewGroup;
import android.view.Window;
import android.widget.Button;
import android.widget.GridLayout;
import android.widget.LinearLayout;
import android.widget.ScrollView;
import android.widget.TextView;
import android.widget.Toast;

import java.text.SimpleDateFormat;
import java.util.ArrayList;
import java.util.Collections;
import java.util.Comparator;
import java.util.Date;
import java.util.List;
import java.util.Locale;

public class MainActivity extends Activity {
    private final Handler handler = new Handler(Looper.getMainLooper());
    private final Runnable clockTick = new Runnable() {
        @Override
        public void run() {
            updateClock();
            handler.postDelayed(this, 1000);
        }
    };

    private TextView clockView;
    private TextView batteryView;
    private TextView volumeView;
    private TextView emptyView;
    private GridLayout appGrid;
    private PackageManager packageManager;
    private AudioManager audioManager;

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        packageManager = getPackageManager();
        audioManager = (AudioManager) getSystemService(AUDIO_SERVICE);
        configureWindow();
        setContentView(buildUi());
    }

    @Override
    protected void onResume() {
        super.onResume();
        updateClock();
        updateBattery();
        updateVolume();
        loadApps();
        handler.post(clockTick);
    }

    @Override
    protected void onPause() {
        handler.removeCallbacks(clockTick);
        super.onPause();
    }

    private void configureWindow() {
        Window window = getWindow();
        window.setStatusBarColor(Color.rgb(9, 13, 16));
        window.setNavigationBarColor(Color.rgb(9, 13, 16));
    }

    private View buildUi() {
        LinearLayout root = new LinearLayout(this);
        root.setOrientation(LinearLayout.VERTICAL);
        root.setPadding(dp(16), dp(14), dp(16), dp(12));
        root.setBackgroundColor(Color.rgb(13, 18, 22));

        LinearLayout top = new LinearLayout(this);
        top.setOrientation(LinearLayout.VERTICAL);
        top.setPadding(0, 0, 0, dp(12));

        TextView title = new TextView(this);
        title.setText("NotsipOS");
        title.setTextColor(Color.rgb(246, 248, 247));
        title.setTextSize(30);
        title.setTypeface(Typeface.DEFAULT_BOLD);
        title.setGravity(Gravity.START);
        title.setOnLongClickListener(new View.OnLongClickListener() {
            @Override
            public boolean onLongClick(View view) {
                launch(new Intent(Settings.ACTION_SETTINGS));
                return true;
            }
        });
        top.addView(title, new LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT,
                ViewGroup.LayoutParams.WRAP_CONTENT));

        clockView = new TextView(this);
        clockView.setTextColor(Color.rgb(178, 188, 184));
        clockView.setTextSize(14);
        top.addView(clockView);

        batteryView = new TextView(this);
        batteryView.setTextColor(Color.rgb(178, 188, 184));
        batteryView.setTextSize(14);
        top.addView(batteryView);

        volumeView = new TextView(this);
        volumeView.setTextColor(Color.rgb(178, 188, 184));
        volumeView.setTextSize(14);
        top.addView(volumeView);

        root.addView(top);
        root.addView(buildControlRow());

        TextView modulesTitle = new TextView(this);
        modulesTitle.setText("Modules");
        modulesTitle.setTextColor(Color.rgb(246, 248, 247));
        modulesTitle.setTextSize(16);
        modulesTitle.setTypeface(Typeface.DEFAULT_BOLD);
        modulesTitle.setPadding(0, dp(14), 0, dp(8));
        root.addView(modulesTitle);

        ScrollView scrollView = new ScrollView(this);
        LinearLayout moduleContainer = new LinearLayout(this);
        moduleContainer.setOrientation(LinearLayout.VERTICAL);

        emptyView = new TextView(this);
        emptyView.setText("No custom modules installed yet.");
        emptyView.setTextColor(Color.rgb(178, 188, 184));
        emptyView.setTextSize(14);
        emptyView.setGravity(Gravity.CENTER);
        emptyView.setPadding(dp(12), dp(24), dp(12), dp(24));
        emptyView.setBackgroundColor(Color.rgb(28, 37, 43));
        moduleContainer.addView(emptyView, new LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT,
                ViewGroup.LayoutParams.WRAP_CONTENT));

        appGrid = new GridLayout(this);
        appGrid.setColumnCount(2);
        moduleContainer.addView(appGrid, new LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT,
                ViewGroup.LayoutParams.WRAP_CONTENT));
        scrollView.addView(moduleContainer, new ScrollView.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT,
                ViewGroup.LayoutParams.WRAP_CONTENT));
        root.addView(scrollView, new LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT,
                0,
                1));

        TextView footer = new TextView(this);
        footer.setText("v0.3 - Notsip modules will appear here");
        footer.setTextColor(Color.rgb(120, 132, 128));
        footer.setTextSize(12);
        footer.setGravity(Gravity.CENTER);
        footer.setPadding(0, dp(8), 0, 0);
        root.addView(footer);

        return root;
    }

    private View buildControlRow() {
        LinearLayout controls = new LinearLayout(this);
        controls.setOrientation(LinearLayout.VERTICAL);

        LinearLayout rowOne = new LinearLayout(this);
        rowOne.setOrientation(LinearLayout.HORIZONTAL);
        rowOne.addView(controlButton("Vol -", android.R.drawable.ic_media_previous, new View.OnClickListener() {
            @Override
            public void onClick(View view) {
                adjustVolume(AudioManager.ADJUST_LOWER);
            }
        }));
        rowOne.addView(controlButton("Vol +", android.R.drawable.ic_media_next, new View.OnClickListener() {
            @Override
            public void onClick(View view) {
                adjustVolume(AudioManager.ADJUST_RAISE);
            }
        }));
        controls.addView(rowOne);

        LinearLayout rowTwo = new LinearLayout(this);
        rowTwo.setOrientation(LinearLayout.HORIZONTAL);
        rowTwo.addView(controlButton("Mute", android.R.drawable.ic_lock_silent_mode, new View.OnClickListener() {
            @Override
            public void onClick(View view) {
                adjustVolume(AudioManager.ADJUST_MUTE);
            }
        }));
        rowTwo.addView(controlButton("Sound", android.R.drawable.ic_lock_silent_mode_off, new View.OnClickListener() {
            @Override
            public void onClick(View view) {
                adjustVolume(AudioManager.ADJUST_UNMUTE);
            }
        }));
        controls.addView(rowTwo);

        LinearLayout rowThree = new LinearLayout(this);
        rowThree.setOrientation(LinearLayout.HORIZONTAL);
        rowThree.addView(controlButton("Status", android.R.drawable.ic_menu_info_details, new View.OnClickListener() {
            @Override
            public void onClick(View view) {
                showStatus();
            }
        }));
        rowThree.addView(controlButton("Refresh", android.R.drawable.ic_popup_sync, new View.OnClickListener() {
            @Override
            public void onClick(View view) {
                updateBattery();
                updateVolume();
                loadApps();
            }
        }));
        controls.addView(rowThree);

        return controls;
    }

    private Button controlButton(String label, int iconRes, View.OnClickListener listener) {
        Button button = baseButton(label);
        button.setCompoundDrawablesWithIntrinsicBounds(iconRes, 0, 0, 0);
        button.setCompoundDrawablePadding(dp(8));
        button.setOnClickListener(listener);
        LinearLayout.LayoutParams params = new LinearLayout.LayoutParams(
                0,
                dp(48),
                1);
        params.setMargins(dp(3), dp(3), dp(3), dp(3));
        button.setLayoutParams(params);
        return button;
    }

    private Button appButton(final ResolveInfo info) {
        CharSequence rawLabel = info.loadLabel(packageManager);
        String label = rawLabel == null ? info.activityInfo.packageName : rawLabel.toString();
        Button button = baseButton(label);
        button.setGravity(Gravity.CENTER);
        button.setTextSize(12);
        button.setMaxLines(2);

        Drawable icon = info.loadIcon(packageManager);
        if (icon != null) {
            int iconSize = dp(24);
            icon.setBounds(0, 0, iconSize, iconSize);
            button.setCompoundDrawables(null, icon, null, null);
            button.setCompoundDrawablePadding(dp(4));
        }

        button.setOnClickListener(new View.OnClickListener() {
            @Override
            public void onClick(View view) {
                Intent intent = new Intent(Intent.ACTION_MAIN);
                intent.addCategory(Intent.CATEGORY_LAUNCHER);
                intent.setComponent(new ComponentName(
                        info.activityInfo.packageName,
                        info.activityInfo.name));
                intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
                launch(intent);
            }
        });

        button.setOnLongClickListener(new View.OnLongClickListener() {
            @Override
            public boolean onLongClick(View view) {
                Intent intent = new Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS);
                intent.setData(Uri.parse("package:" + info.activityInfo.packageName));
                launch(intent);
                return true;
            }
        });

        GridLayout.LayoutParams params = new GridLayout.LayoutParams();
        params.width = 0;
        params.height = dp(76);
        params.columnSpec = GridLayout.spec(GridLayout.UNDEFINED, 1f);
        params.setMargins(dp(3), dp(3), dp(3), dp(3));
        button.setLayoutParams(params);
        return button;
    }

    private Button baseButton(String label) {
        Button button = new Button(this);
        button.setText(label);
        button.setAllCaps(false);
        button.setTextColor(Color.rgb(246, 248, 247));
        button.setTextSize(13);
        button.setBackgroundColor(Color.rgb(28, 37, 43));
        return button;
    }

    private void adjustVolume(int direction) {
        if (audioManager == null) {
            return;
        }
        audioManager.adjustStreamVolume(AudioManager.STREAM_MUSIC, direction, AudioManager.FLAG_SHOW_UI);
        audioManager.adjustStreamVolume(AudioManager.STREAM_RING, direction, 0);
        updateVolume();
    }

    private void showStatus() {
        String volume = volumeView == null ? "volume unknown" : volumeView.getText().toString();
        String battery = batteryView == null ? "battery unknown" : batteryView.getText().toString();
        Toast.makeText(this, battery + " | " + volume, Toast.LENGTH_LONG).show();
    }

    private void loadApps() {
        if (appGrid == null) {
            return;
        }

        Intent launcherIntent = new Intent(Intent.ACTION_MAIN, null);
        launcherIntent.addCategory(Intent.CATEGORY_LAUNCHER);
        List<ResolveInfo> apps = new ArrayList<>(
                packageManager.queryIntentActivities(launcherIntent, 0));

        final String ownPackage = getPackageName();
        for (int index = apps.size() - 1; index >= 0; index--) {
            if (shouldHideFromModules(apps.get(index), ownPackage)) {
                apps.remove(index);
            }
        }

        Collections.sort(apps, new Comparator<ResolveInfo>() {
            @Override
            public int compare(ResolveInfo left, ResolveInfo right) {
                String leftLabel = String.valueOf(left.loadLabel(packageManager));
                String rightLabel = String.valueOf(right.loadLabel(packageManager));
                return leftLabel.compareToIgnoreCase(rightLabel);
            }
        });

        appGrid.removeAllViews();
        for (ResolveInfo app : apps) {
            appGrid.addView(appButton(app));
        }
        if (emptyView != null) {
            emptyView.setVisibility(apps.isEmpty() ? View.VISIBLE : View.GONE);
        }
    }

    private boolean shouldHideFromModules(ResolveInfo info, String ownPackage) {
        String packageName = info.activityInfo.packageName;
        if (ownPackage.equals(packageName)) {
            return true;
        }
        return "com.android.settings".equals(packageName)
                || "com.android.documentsui".equals(packageName)
                || packageName.startsWith("com.android.")
                || packageName.startsWith("com.google.android.")
                || packageName.startsWith("com.mediatek.")
                || packageName.startsWith("com.transsion.")
                || packageName.startsWith("com.tecno.")
                || packageName.startsWith("com.rlk.");
    }

    private void updateClock() {
        if (clockView == null) {
            return;
        }
        SimpleDateFormat format = new SimpleDateFormat("EEE, MMM d   HH:mm", Locale.getDefault());
        clockView.setText(format.format(new Date()));
    }

    private void updateBattery() {
        if (batteryView == null) {
            return;
        }
        Intent battery = registerReceiver(null, new IntentFilter(Intent.ACTION_BATTERY_CHANGED));
        if (battery == null) {
            batteryView.setText("Battery unknown");
            return;
        }
        int level = battery.getIntExtra(BatteryManager.EXTRA_LEVEL, -1);
        int scale = battery.getIntExtra(BatteryManager.EXTRA_SCALE, 100);
        int percent = scale <= 0 ? level : Math.round(level * 100f / scale);
        int plugged = battery.getIntExtra(BatteryManager.EXTRA_PLUGGED, 0);
        String charging = plugged == 0 ? "" : " - charging";
        batteryView.setText("Battery " + percent + "%" + charging);
    }

    private void updateVolume() {
        if (volumeView == null || audioManager == null) {
            return;
        }
        int current = audioManager.getStreamVolume(AudioManager.STREAM_MUSIC);
        int max = audioManager.getStreamMaxVolume(AudioManager.STREAM_MUSIC);
        volumeView.setText("Media volume " + current + "/" + max);
    }

    private void launch(Intent intent) {
        try {
            startActivity(intent);
        } catch (Exception error) {
            Toast.makeText(this, "Cannot open that yet", Toast.LENGTH_SHORT).show();
        }
    }

    private int dp(int value) {
        float density = getResources().getDisplayMetrics().density;
        return Math.round(value * density);
    }
}
