package com.handsfree.reels;

import ai.onnxruntime.OrtException;
import android.app.Activity;
import android.os.Bundle;
import android.util.Log;
import android.view.View;
import android.view.ViewGroup;
import android.view.WindowManager;
import android.widget.LinearLayout;
import android.widget.TextView;
import java.io.IOException;
import java.util.ArrayList;
import java.util.List;

/** Has the owner say a few words, so that the app can tell their voice from others. */
public class LearnActivity extends Activity {
    private static final String[] WORDS = {
            "next", "back", "like", "pause", "swipe up", "swipe down",
            "like", "next", "back", "swipe down", "pause", "swipe up"};

    private ChromeView chrome;
    private TextView headline;
    private ViewGroup ticks;
    private volatile Thread worker;

    @Override
    protected void onCreate(Bundle state) {
        super.onCreate(state);
        setContentView(R.layout.learn);
        getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
        chrome = findViewById(R.id.chrome);
        headline = findViewById(R.id.headline);
        ticks = findViewById(R.id.ticks);
        float density = getResources().getDisplayMetrics().density;
        for (int i = 0; i < WORDS.length; i++) {
            LinearLayout.LayoutParams size = new LinearLayout.LayoutParams(0, (int) (5 * density), 1);
            size.setMarginEnd(i == WORDS.length - 1 ? 0 : (int) (6 * density));
            ticks.addView(new View(this), size);
        }
        findViewById(R.id.skip).setOnClickListener(v -> finish());
    }

    @Override
    protected void onResume() {
        super.onResume();
        chrome.setMood(ChromeView.Mood.LOADING);
        showStep(0, R.string.learn_loading);
        worker = new Thread(this::learn, "learn");
        worker.start();
    }

    @Override
    protected void onPause() {
        // The microphone is only open while this screen is showing. Coming back starts again.
        worker = null;
        super.onPause();
    }

    private boolean stopped() {
        return worker != Thread.currentThread();
    }

    private void learn() {
        try (VoicePrint voices = Owner.openModel(this); Mic mic = Mic.open()) {
            if (mic == null) {
                show(() -> showProblem(R.string.status_mic_error));
                return;
            }
            show(() -> chrome.setMood(ChromeView.Mood.ON));
            int note = R.string.learn_note;
            while (!stopped()) {
                float[] owner = VoicePrint.combine(hearWords(mic, voices, note));
                if (stopped()) return;
                if (owner != null) {
                    Owner.save(this, owner);
                    show(this::showDone);
                    return;
                }
                note = R.string.learn_again;
            }
        } catch (IOException | OrtException | RuntimeException e) {
            if (stopped()) return;
            Log.e("HandsFreeReels", "Learning the voice failed", e);
            show(() -> showProblem(R.string.learn_error));
        } finally {
            ListenService.level = 0;
        }
    }

    private List<float[]> hearWords(Mic mic, VoicePrint voices, int note) throws OrtException {
        List<float[]> prints = new ArrayList<>();
        WordCatcher catcher = new WordCatcher();
        show(() -> showStep(0, note));
        while (prints.size() < WORDS.length && !stopped()) {
            short[] block = mic.read();
            if (block == null) throw new IllegalStateException("The microphone stopped");
            ListenService.level = (float) Math.min(1, VoiceGate.level(block, block.length) / 4000);
            short[] word = catcher.accept(block);
            if (word == null) continue;
            prints.add(voices.of(word));
            int next = prints.size();
            if (next < WORDS.length) show(() -> showStep(next, note));
        }
        return prints;
    }

    /** Runs this on the screen's thread, unless the screen has gone. */
    private void show(Runnable change) {
        Thread from = Thread.currentThread();
        runOnUiThread(() -> {
            if (worker == from) change.run();
        });
    }

    private void showStep(int step, int note) {
        headline.setText(note == R.string.learn_loading ? "" : WORDS[step]);
        setText(R.id.hint, getString(note));
        setText(R.id.bar, getString(R.string.learn_count, step + 1, WORDS.length));
        for (int i = 0; i < WORDS.length; i++) {
            ticks.getChildAt(i).setBackgroundColor(getColor(
                    i < step ? R.color.white : i == step ? R.color.lilac : R.color.line));
        }
        if (step > 0) chrome.react(Command.TAP);
    }

    private void showDone() {
        showStep(WORDS.length - 1, R.string.learn_done);
        ticks.getChildAt(WORDS.length - 1).setBackgroundColor(getColor(R.color.white));
        headline.setText(R.string.learn_done_title);
        chrome.react(Command.LIKE);
        findViewById(R.id.skip).setVisibility(View.INVISIBLE);
        headline.postDelayed(this::finish, 2200);
    }

    private void showProblem(int message) {
        chrome.setMood(ChromeView.Mood.OFF);
        headline.setText(R.string.head_error);
        setText(R.id.hint, getString(message));
    }

    private void setText(int view, String text) {
        this.<TextView>findViewById(view).setText(text);
    }
}
