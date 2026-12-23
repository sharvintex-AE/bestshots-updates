package com.handsfree.reels;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertNotNull;
import static org.junit.Assert.assertNull;

import java.util.ArrayList;
import java.util.List;
import org.junit.Test;

public class VoiceTest {
    @Test
    public void cutsOutWordsButNotClicksOrConversations() {
        assertEquals(1, wordsIn(6));
        assertEquals(0, wordsIn(1) + wordsIn(24));
    }

    @Test
    public void combineLeavesOutOneOddRecording() {
        List<float[]> prints = new ArrayList<>();
        for (int i = 0; i < 11; i++) prints.add(new float[] {1, 0});
        prints.add(new float[] {0, 1});
        assertEquals(1, VoicePrint.likeness(new float[] {1, 0}, VoicePrint.combine(prints)), 0.001);
    }

    @Test
    public void combineRefusesTwoVoices() {
        List<float[]> prints = new ArrayList<>();
        for (int i = 0; i < 12; i++) prints.add(i < 7 ? new float[] {1, 0} : new float[] {-1, 0});
        assertNull(VoicePrint.combine(prints));
        assertNotNull(VoicePrint.combine(prints.subList(0, 7)));
    }

    /** How many words are caught when this many blocks of loud sound come after a quiet spell. */
    private static int wordsIn(int loud) {
        WordCatcher catcher = new WordCatcher();
        int words = 0;
        for (int i = 0; i < 20 + loud + 20; i++) {
            short[] block = new short[Mic.BLOCK];
            short level = (short) (i >= 20 && i < 20 + loud ? 4000 : 20);
            for (int j = 0; j < block.length; j++) block[j] = j % 2 == 0 ? level : (short) -level;
            if (catcher.accept(block) != null) words++;
        }
        return words;
    }
}
