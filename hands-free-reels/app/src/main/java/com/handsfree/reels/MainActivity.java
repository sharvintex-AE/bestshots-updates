package com.handsfree.reels;

import android.Manifest;
import android.app.Activity;
import android.content.Intent;
import android.content.SharedPreferences;
import android.content.pm.PackageManager;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.provider.Settings;
import android.view.View;
import android.widget.Button;
import android.widget.Switch;
import android.widget.TextView;

public class MainActivity extends Activity {
    private boolean askedForMic;

    @Override
    protected void onCreate(Bundle state) {
        super.onCreate(state);
        setContentView(R.layout.main);
        findViewById(R.id.mic).setOnClickListener(v -> askForMic());
        findViewById(R.id.touch).setOnClickListener(
                v -> startActivity(new Intent(Settings.ACTION_ACCESSIBILITY_SETTINGS)));
        findViewById(R.id.app_info).setOnClickListener(v -> openAppInfo());
        findViewById(R.id.start).setOnClickListener(v -> {
            if (ListenService.isOn()) ListenService.stop(this);
            else startForegroundService(new Intent(this, ListenService.class));
        });
        SharedPreferences prefs = getSharedPreferences(ListenService.PREFS, MODE_PRIVATE);
        Switch needWord = findViewById(R.id.need_word);
        needWord.setChecked(prefs.getBoolean(ListenService.NEED_WORD, false));
        needWord.setOnCheckedChangeListener((v, on) -> {
            prefs.edit().putBoolean(ListenService.NEED_WORD, on).apply();
            // Takes effect at the next start.
            ListenService.stop(this);
        });
    }

    @Override
    protected void onResume() {
        super.onResume();
        ListenService.onChange = this::refresh;
        refresh();
    }

    @Override
    protected void onPause() {
        ListenService.onChange = null;
        super.onPause();
    }

    // Also covers coming back from the split-screen or the accessibility shortcut.
    @Override
    public void onWindowFocusChanged(boolean focused) {
        super.onWindowFocusChanged(focused);
        if (focused) refresh();
    }

    @Override
    public void onRequestPermissionsResult(int code, String[] permissions, int[] results) {
        refresh();
    }

    private void askForMic() {
        // After a second "no", Android stops showing the question: then only App info helps.
        if (askedForMic && !shouldShowRequestPermissionRationale(Manifest.permission.RECORD_AUDIO)) {
            openAppInfo();
            return;
        }
        askedForMic = true;
        requestPermissions(Build.VERSION.SDK_INT >= 33
                ? new String[] {Manifest.permission.RECORD_AUDIO, Manifest.permission.POST_NOTIFICATIONS}
                : new String[] {Manifest.permission.RECORD_AUDIO}, 1);
    }

    private void openAppInfo() {
        startActivity(new Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS,
                Uri.fromParts("package", getPackageName(), null)));
    }

    private void refresh() {
        boolean mic = checkSelfPermission(Manifest.permission.RECORD_AUDIO) == PackageManager.PERMISSION_GRANTED;
        boolean touch = TouchService.get() != null;
        boolean on = ListenService.isOn();
        Button micButton = findViewById(R.id.mic);
        micButton.setText(mic ? R.string.mic_ok : R.string.mic_needed);
        micButton.setEnabled(!mic);
        this.<Button>findViewById(R.id.touch).setText(touch ? R.string.touch_ok : R.string.touch_needed);
        findViewById(R.id.touch_help).setVisibility(touch ? View.GONE : View.VISIBLE);
        Button start = findViewById(R.id.start);
        start.setText(on ? R.string.stop : R.string.start);
        start.setEnabled(on || (mic && touch));
        this.<TextView>findViewById(R.id.status).setText(ListenService.status);
        this.<TextView>findViewById(R.id.heard).setText(on && ListenService.lastHeard != null
                ? getString(R.string.heard, ListenService.lastHeard) : "");
    }
}
