package com.handsfree.reels;

import java.util.ArrayDeque;

/** Cuts single spoken words out of the sound, for learning the owner's voice. */
final class WordCatcher {
    private static final int MIN_BLOCKS = 5;
    private static final int MAX_BLOCKS = 18;

    private final VoiceGate gate = new VoiceGate(1.6);
    private final ArrayDeque<short[]> word = new ArrayDeque<>();
    private short[] before;

    /** Feeds one block of sound. Returns a word once it has ended. */
    short[] accept(short[] block) {
        short[] done = null;
        if (gate.isVoice(block, block.length)) {
            if (word.isEmpty() && before != null) word.add(before);
            word.add(block);
        } else {
            // Shorter is a click, longer is a conversation.
            if (word.size() >= MIN_BLOCKS && word.size() <= MAX_BLOCKS) done = join(word);
            word.clear();
        }
        before = block;
        return done;
    }

    static short[] join(ArrayDeque<short[]> blocks) {
        int length = 0;
        for (short[] block : blocks) length += block.length;
        short[] all = new short[length];
        int at = 0;
        for (short[] block : blocks) {
            System.arraycopy(block, 0, all, at, block.length);
            at += block.length;
        }
        return all;
    }
}
