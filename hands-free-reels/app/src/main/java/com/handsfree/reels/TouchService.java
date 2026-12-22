package com.handsfree.reels;

import android.accessibilityservice.AccessibilityService;
import android.accessibilityservice.GestureDescription;
import android.accessibilityservice.GestureDescription.StrokeDescription;
import android.content.Intent;
import android.content.res.ColorStateList;
import android.graphics.Path;
import android.graphics.PixelFormat;
import android.graphics.Point;
import android.media.AudioManager;
import android.os.Handler;
import android.os.Looper;
import android.view.Gravity;
import android.view.LayoutInflater;
import android.view.View;
import android.view.WindowManager;
import android.view.accessibility.AccessibilityEvent;
import android.view.animation.OvershootInterpolator;
import android.widget.TextView;

/** Makes the touches. Everything here runs on the main thread. */
public class TouchService extends AccessibilityService {
    private static TouchService instance;

    private final Handler main = new Handler(Looper.getMainLooper());
    private final Runnable hideLabel = this::removeLabel;
    private View label;

    static TouchService get() {
        return instance;
    }

    @Override
    protected void onServiceConnected() {
        instance = this;
        ListenService.changed();
    }

    @Override
    public boolean onUnbind(Intent intent) {
        removeLabel();
        instance = null;
        ListenService.changed();
        return super.onUnbind(intent);
    }

    @Override
    public void onAccessibilityEvent(AccessibilityEvent event) {}

    @Override
    public void onInterrupt() {}

    void perform(Command command) {
        switch (command) {
            case NEXT -> swipe(0.72f, 0.22f);
            case PREVIOUS -> swipe(0.28f, 0.78f);
            case LIKE -> tap(2);
            case TAP -> tap(1);
            case LOUDER -> volume(AudioManager.ADJUST_RAISE, 2);
            case QUIETER -> volume(AudioManager.ADJUST_LOWER, 2);
            case MUTE -> volume(AudioManager.ADJUST_MUTE, 1);
            case SOUND_ON -> volume(AudioManager.ADJUST_UNMUTE, 1);
            case EXIT -> performGlobalAction(GLOBAL_ACTION_BACK);
            case STOP -> {}
        }
        showLabel(command);
    }

    private void swipe(float from, float to) {
        Point size = screen();
        Path path = new Path();
        path.moveTo(size.x * 0.5f, size.y * from);
        path.lineTo(size.x * 0.5f, size.y * to);
        dispatchGesture(new GestureDescription.Builder()
                .addStroke(new StrokeDescription(path, 0, 180)).build(), null, null);
    }

    private void tap(int times) {
        Point size = screen();
        Path path = new Path();
        path.moveTo(size.x * 0.5f, size.y * 0.45f);
        path.rLineTo(1, 0);
        GestureDescription.Builder gesture = new GestureDescription.Builder();
        for (int i = 0; i < times; i++) {
            gesture.addStroke(new StrokeDescription(path, i * 150L, 50));
        }
        dispatchGesture(gesture.build(), null, null);
    }

    private void volume(int direction, int steps) {
        AudioManager audio = getSystemService(AudioManager.class);
        for (int i = 0; i < steps; i++) {
            audio.adjustStreamVolume(AudioManager.STREAM_MUSIC, direction, AudioManager.FLAG_SHOW_UI);
        }
    }

    @SuppressWarnings("deprecation") // The replacement needs Android 11.
    private Point screen() {
        Point size = new Point();
        getSystemService(WindowManager.class).getDefaultDisplay().getRealSize(size);
        return size;
    }

    /** The face looks in over the video for a moment, without getting in the way of touches. */
    private void showLabel(Command command) {
        removeLabel();
        if (ListenService.onChange != null) return; // The app's own screen shows it.
        label = LayoutInflater.from(this).inflate(R.layout.popup, null);
        TextView word = label.findViewById(R.id.word);
        word.setText(command.label);
        word.setBackgroundTintList(ColorStateList.valueOf(command.color));
        FaceView face = label.findViewById(R.id.face);
        face.setMood(FaceView.Mood.AWAKE);
        face.react(command);
        WindowManager.LayoutParams params = new WindowManager.LayoutParams(
                WindowManager.LayoutParams.WRAP_CONTENT, WindowManager.LayoutParams.WRAP_CONTENT,
                WindowManager.LayoutParams.TYPE_ACCESSIBILITY_OVERLAY,
                WindowManager.LayoutParams.FLAG_NOT_FOCUSABLE | WindowManager.LayoutParams.FLAG_NOT_TOUCHABLE,
                PixelFormat.TRANSLUCENT);
        params.gravity = Gravity.TOP | Gravity.CENTER_HORIZONTAL;
        params.y = (int) (48 * getResources().getDisplayMetrics().density);
        getSystemService(WindowManager.class).addView(label, params);
        View content = label.findViewById(R.id.content);
        content.setScaleX(0.4f);
        content.setScaleY(0.4f);
        content.animate().scaleX(1).scaleY(1).setDuration(260).setInterpolator(new OvershootInterpolator(2.5f));
        main.postDelayed(hideLabel, 1100);
    }

    private void removeLabel() {
        main.removeCallbacks(hideLabel);
        if (label != null) getSystemService(WindowManager.class).removeView(label);
        label = null;
    }
}
