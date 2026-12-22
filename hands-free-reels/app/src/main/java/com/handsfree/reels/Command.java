package com.handsfree.reels;

import java.util.Locale;

/** What the user can say, and the words that mean it. */
enum Command {
    NEXT("next!", 0xFF6C9BFF, "next", "swipe up", "scroll down"),
    PREVIOUS("back!", 0xFFFF9447, "back", "previous", "swipe down", "scroll up"),
    LIKE("love it", 0xFFFF6FB0, "like", "double tap"),
    TAP("tap", 0xFFFFF0CC, "pause", "play"),
    LOUDER("louder", 0xFFFFD83D, "louder", "volume up"),
    QUIETER("quieter", 0xFFB9A5FF, "quieter", "volume down"),
    MUTE("shhh", 0xFFB9A5FF, "mute"),
    SOUND_ON("sound on", 0xFFFFD83D, "sound on"),
    EXIT("bye", 0xFFFF9447, "exit app"),
    STOP("night night", 0xFFB9A5FF, "stop listening");

    static final String TRIGGER = "phone";

    /**
     * Everyday words that are not commands. Without them the recogniser forces almost all
     * speech into the nearest command: "next" came out as "like", and talking set it off.
     * Leave out words that sound like a command, such as "necks" or "bag": they win over it.
     */
    private static final String OTHER_WORDS =
            "the a to and of in is it you that this for on with are be have not but what all my your we"
            + " they he she do did so if can will just me about out get go how when who why where one two"
            + " three here there now then some more time day good really very look see know think want make"
            + " take come say tell people thing way nice bike black light"
            + " life liked likes place plays playing please cause because move cute meet mood moved lot"
            + " low lower loud water quite quiet white wait right sweet sleep stop step up down off over"
            + " hello friends welcome channel video videos show simple home first add little oil until hot"
            + " believe happened went market brother yesterday skin tone stays long grow page post every talk"
            + " follow subscribe share comment food love money work new old best great big small world man"
            + " woman girl boy baby car house phone school music song dance makeup hair face eyes hand head"
            + " part start end again only even also after before many much through than them their his her"
            + " our its was were been has had would could should into from by at as or an no yes okay oh hey"
            + " hi";

    /** What the app shows when it hears this. */
    final String label;
    final int color;
    private final String[] phrases;

    Command(String label, int color, String... phrases) {
        this.label = label;
        this.color = color;
        this.phrases = phrases;
    }

    /**
     * The command that the heard text ends with, or null. Only the end counts, so that
     * speech from the video before the command does not hide it.
     */
    static Command find(String heard, boolean needTrigger) {
        String text = " " + heard.toLowerCase(Locale.ROOT).trim().replaceAll("\\s+", " ");
        // Said at the start of a great many videos.
        if (text.endsWith(" welcome back")) return null;
        for (Command command : values()) {
            for (String phrase : command.phrases) {
                if (text.endsWith((needTrigger ? " " + TRIGGER : "") + " " + phrase)) return command;
            }
        }
        return null;
    }

    /** The recogniser's word list: the commands, {@link #OTHER_WORDS}, and "[unk]" for the rest. */
    static String grammar(boolean needTrigger) {
        StringBuilder json = new StringBuilder("[");
        for (Command command : values()) {
            for (String phrase : command.phrases) {
                json.append('"').append(needTrigger ? TRIGGER + " " : "").append(phrase).append("\", ");
            }
        }
        for (String word : OTHER_WORDS.split(" ")) json.append('"').append(word).append("\", ");
        return json.append("\"[unk]\"]").toString();
    }
}
