package com.handsfree.reels;

import java.util.ArrayDeque;
import java.util.Arrays;
import java.util.regex.Matcher;
import java.util.regex.Pattern;
import org.vosk.Recognizer;

/** Turns microphone audio into commands, without waiting for silence after the word. */
final class CommandSpotter {
    /** A guess must hold for this many blocks of audio in a row before it counts. */
    static final int STEADY_BLOCKS = 3;
    /**
     * After a command, blocks are skipped until the voice stops, so that the rest of the word
     * does not trigger it again: at least and at most this many.
     */
    private static final int MIN_SKIP = 4;
    private static final int MAX_SKIP = 15;
    /** Silence fed after the voice stops, for the recogniser to settle on the last word. */
    private static final int TAIL_BLOCKS = 6;
    /** The most sound kept of a command: anything before that is the video. */
    private static final int MAX_WORD = 12;

    private static final Pattern TEXT = Pattern.compile("\"(?:partial|text)\"\\s*:\\s*\"([^\"]*)\"");

    private final Recognizer recognizer;
    private final boolean needTrigger;
    private Command candidate;
    private int steady;
    /** Blocks skipped since the last command, or -1 when listening. */
    private int skipped = -1;

    private final VoiceGate gate = new VoiceGate(1.6);
    private short[] previous = new short[0];
    /** Blocks of silence still to feed after the voice stops. */
    private int tail;
    private final ArrayDeque<short[]> voice = new ArrayDeque<>();
    private short[] word;

    CommandSpotter(Recognizer recognizer, boolean needTrigger) {
        this.recognizer = recognizer;
        this.needTrigger = needTrigger;
    }

    /** Feeds one block of 16-bit mono audio. Returns a command once, when it is heard. */
    Command accept(short[] audio, int length) {
        boolean isVoice = gate.isVoice(audio, length);
        short[] block = Arrays.copyOf(audio, length);
        short[] before = previous;
        previous = block;
        if (skipped >= 0) {
            skipped++;
            if (skipped < MIN_SKIP || (isVoice && skipped < MAX_SKIP)) return null;
            skipped = -1;
        }
        if (isVoice) {
            // The start of a word is often too quiet to open the gate: include the block before it.
            if (tail == 0) {
                recognizer.acceptWaveForm(before, before.length);
                if (before.length > 0) voice.add(before);
            }
            voice.add(block);
            if (voice.size() > MAX_WORD) voice.remove();
            tail = TAIL_BLOCKS;
        } else {
            if (tail == 0) return null;
            tail--;
            block = new short[length]; // Silence in place of the video.
        }
        Command command = recognize(block);
        if (command != null) {
            word = WordCatcher.join(voice);
            reset();
            skipped = 0;
        } else if (tail == 0) {
            reset();
        }
        return command;
    }

    private Command recognize(short[] block) {
        boolean finished = recognizer.acceptWaveForm(block, block.length);
        String json = finished ? recognizer.getResult() : recognizer.getPartialResult();
        Matcher matcher = TEXT.matcher(json);
        Command heard = matcher.find() ? Command.find(matcher.group(1), needTrigger) : null;
        steady = heard != null && heard == candidate ? steady + 1 : 1;
        candidate = heard;
        return heard != null && (finished || steady >= STEADY_BLOCKS) ? heard : null;
    }

    /** The sound of the last command, to tell whose voice it was. */
    short[] word() {
        return word;
    }

    void reset() {
        recognizer.reset();
        candidate = null;
        steady = 0;
        skipped = -1;
        tail = 0;
        voice.clear();
    }
}
