package com.handsfree.reels;

import java.util.Arrays;

/**
 * Tells the user's voice from the sound of the video, which the microphone also picks up, by
 * loudness: the user is clearly louder than what has been playing for the last few seconds.
 */
final class VoiceGate {
    private static final int HISTORY = 30;
    /** Sound that stays loud for this many blocks is a louder video, not a command. */
    private static final int MAX_OPEN = 25;
    /** Blocks the gate stays open after the voice drops, so that word endings are kept. */
    private static final int HOLD = 2;
    private static final double MIN_LEVEL = 60;

    private final double factor;
    private final double[] history = new double[HISTORY];
    /** Levels since the gate opened. */
    private final double[] open = new double[MAX_OPEN];
    private int count;
    private int openFor;
    private int hold;
    /** The loudest level since the gate opened. */
    private double peak;

    VoiceGate(double factor) {
        this.factor = factor;
    }

    /** Whether this block of audio has the user's voice in it. */
    boolean isVoice(short[] audio, int length) {
        double level = level(audio, length);
        double background = background();
        double needed = Math.max(MIN_LEVEL, background * factor);
        if (openFor > 0) {
            // Lower once open, as words fade towards their end, but not so low after a loud
            // word that the video keeps the gate open.
            needed = Math.max(needed * 0.7, peak * 0.05);
        } else {
            peak = 0;
        }
        peak = Math.max(peak, level);
        if (level > needed) hold = HOLD + 1;
        if (hold > 0) {
            hold--;
            if (openFor < MAX_OPEN) {
                open[openFor++] = level;
                return true;
            }
            // This is the new background.
            System.arraycopy(open, 0, history, 0, MAX_OPEN);
            count = MAX_OPEN;
            hold = 0;
        }
        openFor = 0;
        history[count++ % HISTORY] = level;
        return false;
    }

    /** How loud the louder parts of the recent background were. */
    private double background() {
        int size = Math.min(count, HISTORY);
        if (size == 0) return 0;
        double[] sorted = Arrays.copyOf(history, size);
        Arrays.sort(sorted);
        return sorted[(int) (size * 0.8)];
    }

    private static double level(short[] audio, int length) {
        double sum = 0;
        for (int i = 0; i < length; i++) sum += audio[i] * audio[i];
        return Math.sqrt(sum / Math.max(1, length));
    }
}
