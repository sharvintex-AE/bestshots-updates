package com.handsfree.reels;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertNull;

import org.junit.Test;

public class CommandTest {
    @Test
    public void findsCommandAtTheEnd() {
        assertEquals(Command.NEXT, Command.find("next", false));
        assertEquals(Command.NEXT, Command.find("[unk] [unk] swipe  up", false));
        assertEquals(Command.PREVIOUS, Command.find("back", false));
        assertEquals(Command.PREVIOUS, Command.find("swipe down", false));
        assertEquals(Command.LIKE, Command.find("Like", false));
        assertEquals(Command.STOP, Command.find("stop listening", false));
    }

    @Test
    public void ignoresOtherSpeech() {
        assertNull(Command.find("", false));
        assertNull(Command.find("[unk]", false));
        assertNull(Command.find("next [unk]", false));
        assertNull(Command.find("swipe", false));
        assertNull(Command.find("dislike", false));
        assertNull(Command.find("hello friends welcome back", false));
    }

    @Test
    public void triggerWordIsRequiredWhenAskedFor() {
        assertNull(Command.find("next", true));
        assertNull(Command.find("phone [unk] next", true));
        assertEquals(Command.NEXT, Command.find("[unk] phone next", true));
    }
}
