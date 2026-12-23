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
import android.view.ViewGroup;
import android.view.animation.DecelerateInterpolator;
import android.widget.Switch;
import android.widget.TextView;
import java.util.EnumMap;
import java.util.Map;

public class MainActivity extends Activity {
    /** Whether the voice screen has been shown once: it can be skipped. */
    private static final String OFFERED_VOICE = "offered_voice";

    private final Map<Command, TextView> words = new EnumMap<>(Command.class);
    private final Runnable showState = this::showState;
    private boolean askedForMic;
    private ChromeView chrome;
    private TextView headline;

    @Override
    protected void onCreate(Bundle state) {
        super.onCreate(state);
        setContentView(R.layout.main);
        chrome = findViewById(R.id.chrome);
        headline = findViewById(R.id.headline);
        findViewById(R.id.stage).setOnClickListener(v -> tapChrome());

        setStep(R.id.mic, R.string.step_mic, v -> askForMic());
        setStep(R.id.touch, R.string.step_touch, v -> openAccessibility());
        setStep(R.id.voice, R.string.step_voice, v -> learnVoice());
        findViewById(R.id.app_info).setOnClickListener(v -> openAppInfo());
        findViewById(R.id.teach).setOnClickListener(v -> learnVoice());
        findViewById(R.id.forget).setOnClickListener(v -> {
            Owner.forget(this);
            // Takes effect at the next start.
            ListenService.stop(this);
            showState();
        });

        addCommand(Command.NEXT, R.string.note_next);
        addCommand(Command.PREVIOUS, R.string.note_back);
        addCommand(Command.LIKE, R.string.note_like);
        addCommand(Command.TAP, R.string.note_pause);
        addCommand(Command.LOUDER, R.string.note_louder);
        addCommand(Command.QUIETER, R.string.note_quieter);
        addCommand(Command.MUTE, R.string.note_mute);
        addCommand(Command.SOUND_ON, R.string.note_sound_on);
        addCommand(Command.EXIT, R.string.note_exit);
        addCommand(Command.STOP, R.string.note_stop);

        Switch needWord = findViewById(R.id.need_word);
        needWord.setChecked(prefs().getBoolean(ListenService.NEED_WORD, false));
        needWord.setOnCheckedChangeListener((v, on) -> {
            prefs().edit().putBoolean(ListenService.NEED_WORD, on).apply();
            ListenService.stop(this);
        });
    }

    private SharedPreferences prefs() {
        return getSharedPreferences(ListenService.PREFS, MODE_PRIVATE);
    }

    private void setStep(int row, int name, View.OnClickListener action) {
        View view = findViewById(row);
        view.<TextView>findViewById(R.id.word).setText(name);
        view.setOnClickListener(action);
    }

    private void addCommand(Command command, int note) {
        ViewGroup list = findViewById(R.id.commands);
        View row = getLayoutInflater().inflate(R.layout.row, list, false);
        TextView word = row.findViewById(R.id.word);
        word.setText(command.phrases[0]);
        row.<TextView>findViewById(R.id.note).setText(note);
        words.put(command, word);
        list.addView(row);
    }

    @Override
    protected void onResume() {
        super.onResume();
        ListenService.heard = null;
        ListenService.stranger = false;
        ListenService.onChange = this::refresh;
        showState();
    }

    @Override
    protected void onPause() {
        ListenService.onChange = null;
        headline.removeCallbacks(showState);
        super.onPause();
    }

    @Override
    public void onRequestPermissionsResult(int code, String[] permissions, int[] results) {
        refresh();
    }

    private boolean hasMic() {
        return checkSelfPermission(Manifest.permission.RECORD_AUDIO) == PackageManager.PERMISSION_GRANTED;
    }

    private boolean voiceSettled() {
        return Owner.known(this) || prefs().getBoolean(OFFERED_VOICE, false);
    }

    /** The chrome is the one big button: it does whatever comes next. */
    private void tapChrome() {
        if (ListenService.isOn()) ListenService.stop(this);
        else if (!hasMic()) askForMic();
        else if (TouchService.get() == null) openAccessibility();
        else if (!voiceSettled()) learnVoice();
        else startForegroundService(new Intent(this, ListenService.class));
    }

    private void learnVoice() {
        if (!hasMic()) {
            askForMic();
            return;
        }
        prefs().edit().putBoolean(OFFERED_VOICE, true).apply();
        ListenService.stop(this);
        startActivity(new Intent(this, LearnActivity.class));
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
        boolean stranger = ListenService.stranger;
        ListenService.heard = null;
        ListenService.stranger = false;
        if (heard != null) showHeard(heard);
        else if (stranger) showFor(getString(R.string.head_stranger), 0);
        else showState();
    }

    private void showHeard(Command command) {
        chrome.react(command);
        // The word comes in the way the video goes.
        showFor(command.label, command == Command.PREVIOUS ? -0.7f : 0.7f);
        TextView word = words.get(command);
        word.setTextColor(getColor(R.color.lilac));
        word.postDelayed(() -> word.setTextColor(getColor(R.color.white)), 1200);
    }

    /** Shows a word for a moment, sliding in from this many of its own heights away. */
    private void showFor(String text, float from) {
        headline.removeCallbacks(showState);
        headline.setText(text);
        headline.setTranslationY(headline.getHeight() * from);
        headline.setAlpha(0);
        headline.animate().translationY(0).alpha(1).setDuration(260).setInterpolator(new DecelerateInterpolator(2));
        headline.postDelayed(showState, 1200);
    }

    private void showState() {
        boolean mic = hasMic();
        boolean touch = TouchService.get() != null;
        boolean owner = Owner.known(this);
        boolean ready = mic && touch && voiceSettled();
        findViewById(R.id.setup).setVisibility(ready ? View.GONE : View.VISIBLE);
        showStep(R.id.mic, R.string.do_mic, mic);
        showStep(R.id.touch, R.string.do_touch, touch);
        showStep(R.id.voice, R.string.do_voice, owner);
        findViewById(R.id.touch_help).setVisibility(touch ? View.GONE : View.VISIBLE);
        setText(R.id.owner_note, owner ? R.string.owner_known : R.string.owner_unknown);
        setText(R.id.teach, owner ? R.string.teach_again : R.string.teach);
        findViewById(R.id.forget).setVisibility(owner ? View.VISIBLE : View.GONE);

        int status = ListenService.status;
        if (status == R.string.status_on) {
            show(ChromeView.Mood.ON, R.string.empty, R.string.hint_on,
                    owner ? R.string.bar_on_owner : R.string.bar_on);
        } else if (status == R.string.status_loading) {
            show(ChromeView.Mood.LOADING, R.string.empty, R.string.hint_loading, R.string.bar_loading);
        } else if (status == R.string.status_off) {
            show(ChromeView.Mood.OFF, R.string.head_off, ready ? R.string.hint_off : R.string.hint_setup,
                    R.string.bar_off);
        } else {
            show(ChromeView.Mood.OFF, R.string.head_error, status, R.string.bar_off);
        }
        findViewById(R.id.stage).setContentDescription(getString(ListenService.isOn() ? R.string.stop
                : ready ? R.string.start : R.string.hint_setup));
    }

    private void show(ChromeView.Mood mood, int word, int hint, int bar) {
        chrome.setMood(mood);
        headline.animate().cancel();
        headline.setTranslationY(0);
        headline.setAlpha(1);
        headline.setText(word);
        setText(R.id.hint, hint);
        setText(R.id.bar, bar);
    }

    private void showStep(int row, int action, boolean done) {
        View view = findViewById(row);
        view.setAlpha(done ? 0.45f : 1);
        view.<TextView>findViewById(R.id.note).setText(done ? R.string.done : action);
    }

    private void setText(int view, int text) {
        this.<TextView>findViewById(view).setText(text);
    }
}
