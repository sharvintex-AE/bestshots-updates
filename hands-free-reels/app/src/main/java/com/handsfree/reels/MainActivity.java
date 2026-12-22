package com.handsfree.reels;

import android.Manifest;
import android.animation.ArgbEvaluator;
import android.animation.ValueAnimator;
import android.app.Activity;
import android.content.Intent;
import android.content.SharedPreferences;
import android.content.pm.PackageManager;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.provider.Settings;
import android.view.View;
import android.view.animation.OvershootInterpolator;
import android.widget.Switch;
import android.widget.TextView;
import java.util.EnumMap;
import java.util.Map;

public class MainActivity extends Activity {
    private static final int LILAC = 0xFFB9A5FF;
    private static final int LIME = 0xFFC9FF3B;
    private static final int CREAM = 0xFFFFF0CC;
    private static final int ORANGE = 0xFFFF9447;

    private final Map<Command, View> stickers = new EnumMap<>(Command.class);
    private final Runnable showState = this::showState;
    private boolean askedForMic;
    private View page;
    private FaceView face;
    private TextView headline;
    private int pageColor = LILAC;
    private ValueAnimator recolor;

    @Override
    protected void onCreate(Bundle state) {
        super.onCreate(state);
        setContentView(R.layout.main);
        page = findViewById(R.id.page);
        face = findViewById(R.id.face);
        headline = findViewById(R.id.headline);
        face.setOnClickListener(v -> tapFace());
        findViewById(R.id.mic).setOnClickListener(v -> askForMic());
        findViewById(R.id.touch).setOnClickListener(v -> openAccessibility());
        findViewById(R.id.app_info).setOnClickListener(v -> openAppInfo());
        stickers.put(Command.NEXT, findViewById(R.id.say_next));
        stickers.put(Command.PREVIOUS, findViewById(R.id.say_back));
        stickers.put(Command.LIKE, findViewById(R.id.say_like));
        stickers.put(Command.TAP, findViewById(R.id.say_pause));
        stickers.put(Command.LOUDER, findViewById(R.id.say_louder));
        stickers.put(Command.QUIETER, findViewById(R.id.say_quieter));
        stickers.put(Command.MUTE, findViewById(R.id.say_mute));
        stickers.put(Command.SOUND_ON, findViewById(R.id.say_sound_on));
        stickers.put(Command.EXIT, findViewById(R.id.say_exit));
        stickers.put(Command.STOP, findViewById(R.id.say_stop));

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
        ListenService.heard = null;
        ListenService.onChange = this::refresh;
        showState();
    }

    @Override
    protected void onPause() {
        ListenService.onChange = null;
        page.removeCallbacks(showState);
        super.onPause();
    }

    @Override
    public void onRequestPermissionsResult(int code, String[] permissions, int[] results) {
        refresh();
    }

    private boolean hasMic() {
        return checkSelfPermission(Manifest.permission.RECORD_AUDIO) == PackageManager.PERMISSION_GRANTED;
    }

    /** The face is the one big button: it does whatever comes next. */
    private void tapFace() {
        if (ListenService.isOn()) ListenService.stop(this);
        else if (!hasMic()) askForMic();
        else if (TouchService.get() == null) openAccessibility();
        else startForegroundService(new Intent(this, ListenService.class));
    }

    private void openAccessibility() {
        startActivity(new Intent(Settings.ACTION_ACCESSIBILITY_SETTINGS));
    }

    private void askForMic() {
        if (hasMic()) return;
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
        Command heard = ListenService.heard;
        ListenService.heard = null;
        if (heard != null) showHeard(heard);
        else showState();
    }

    private void showHeard(Command command) {
        page.removeCallbacks(showState);
        face.react(command);
        headline.setText(command.label);
        recolor(command.color);
        // The word comes in the way the video goes.
        float from = headline.getHeight() * (command == Command.PREVIOUS ? -0.8f : 0.8f);
        headline.setTranslationY(from);
        headline.animate().translationY(0).setDuration(320).setInterpolator(new OvershootInterpolator(1.8f));
        View sticker = stickers.get(command);
        sticker.setScaleX(1.15f);
        sticker.setScaleY(1.15f);
        sticker.animate().scaleX(1).scaleY(1).setDuration(500).setInterpolator(new OvershootInterpolator(3));
        page.postDelayed(showState, 1200);
    }

    private void showState() {
        boolean mic = hasMic();
        boolean touch = TouchService.get() != null;
        int status = ListenService.status;
        boolean ready = mic && touch;
        findViewById(R.id.setup).setVisibility(ready ? View.GONE : View.VISIBLE);
        showStep(R.id.mic, R.id.mic_done, mic);
        showStep(R.id.touch, R.id.touch_done, touch);
        findViewById(R.id.touch_help).setVisibility(touch ? View.GONE : View.VISIBLE);

        TextView hint = findViewById(R.id.hint);
        headline.setTranslationY(0);
        if (status == R.string.status_on) {
            show(FaceView.Mood.AWAKE, R.string.head_on, LIME);
            hint.setText(R.string.hint_on);
        } else if (status == R.string.status_loading) {
            show(FaceView.Mood.WAKING, R.string.head_loading, CREAM);
            hint.setText(R.string.hint_loading);
        } else if (status == R.string.status_off) {
            show(FaceView.Mood.ASLEEP, R.string.head_off, LILAC);
            hint.setText(ready ? R.string.hint_off : R.string.hint_setup);
        } else {
            show(FaceView.Mood.ASLEEP, R.string.head_error, ORANGE);
            hint.setText(status);
        }
        face.setContentDescription(getString(ListenService.isOn() ? R.string.stop
                : ready ? R.string.start : R.string.hint_setup));
    }

    private void show(FaceView.Mood mood, int words, int color) {
        face.setMood(mood);
        headline.setText(words);
        recolor(color);
    }

    private void showStep(int row, int tick, boolean done) {
        findViewById(row).setAlpha(done ? 0.45f : 1);
        findViewById(tick).setVisibility(done ? View.VISIBLE : View.GONE);
    }

    private void recolor(int color) {
        if (recolor != null) recolor.cancel();
        recolor = ValueAnimator.ofObject(new ArgbEvaluator(), pageColor, color);
        recolor.setDuration(220);
        recolor.addUpdateListener(a -> {
            pageColor = (int) a.getAnimatedValue();
            page.setBackgroundColor(pageColor);
            getWindow().setStatusBarColor(pageColor);
        });
        recolor.start();
    }
}
