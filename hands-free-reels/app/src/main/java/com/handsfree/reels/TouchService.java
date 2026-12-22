package com.handsfree.reels;

import android.accessibilityservice.AccessibilityService;
import android.accessibilityservice.GestureDescription;
import android.accessibilityservice.GestureDescription.StrokeDescription;
import android.content.Intent;
import android.graphics.Color;
import android.graphics.Path;
import android.graphics.PixelFormat;
import android.graphics.Point;
import android.graphics.drawable.GradientDrawable;
import android.media.AudioManager;
import android.os.Handler;
import android.os.Looper;
import android.view.Gravity;
import android.view.WindowManager;
import android.view.accessibility.AccessibilityEvent;
import android.widget.TextView;

/** Makes the touches. Everything here runs on the main thread. */
public class TouchService extends AccessibilityService {
    private static TouchService instance;

    private final Handler main = new Handler(Looper.getMainLooper());
    private final Runnable hideLabel = this::removeLabel;
    private TextView label;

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
        showLabel(command.label);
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

    /** Shows for a moment what was heard, without getting in the way of touches. */
    private void showLabel(String text) {
        removeLabel();
        float dp = getResources().getDisplayMetrics().density;
        GradientDrawable background = new GradientDrawable();
        background.setColor(0xCC000000);
        background.setCornerRadius(20 * dp);
        label = new TextView(this);
        label.setText(text);
        label.setTextColor(Color.WHITE);
        label.setTextSize(16);
        label.setBackground(background);
        label.setPadding((int) (18 * dp), (int) (8 * dp), (int) (18 * dp), (int) (8 * dp));
        WindowManager.LayoutParams params = new WindowManager.LayoutParams(
                WindowManager.LayoutParams.WRAP_CONTENT, WindowManager.LayoutParams.WRAP_CONTENT,
                WindowManager.LayoutParams.TYPE_ACCESSIBILITY_OVERLAY,
                WindowManager.LayoutParams.FLAG_NOT_FOCUSABLE | WindowManager.LayoutParams.FLAG_NOT_TOUCHABLE,
                PixelFormat.TRANSLUCENT);
        params.gravity = Gravity.TOP | Gravity.CENTER_HORIZONTAL;
        params.y = (int) (56 * dp);
        getSystemService(WindowManager.class).addView(label, params);
        main.postDelayed(hideLabel, 900);
    }

    private void removeLabel() {
        main.removeCallbacks(hideLabel);
        if (label != null) getSystemService(WindowManager.class).removeView(label);
        label = null;
    }
}
