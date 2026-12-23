package com.handsfree.reels;

import android.annotation.SuppressLint;
import android.media.AudioFormat;
import android.media.AudioRecord;
import android.media.MediaRecorder;
import android.media.audiofx.AcousticEchoCanceler;
import android.os.Build;
import android.util.Log;

/** The microphone, set up the same way for learning the voice and for listening to it. */
final class Mic implements AutoCloseable {
    static final int RATE = 16000;
    /** A tenth of a second. */
    static final int BLOCK = RATE / 10;

    private final AudioRecord record;
    private final AcousticEchoCanceler echo;

    private Mic(AudioRecord record) {
        this.record = record;
        // Takes the video's own sound out of what the microphone hears, where the phone can.
        echo = AcousticEchoCanceler.isAvailable() ? AcousticEchoCanceler.create(record.getAudioSessionId()) : null;
        if (echo != null) echo.setEnabled(true);
        record.startRecording();
    }

    /** Null if the microphone cannot be used now. */
    @SuppressLint("MissingPermission") // The app's screen asks first; without it, this returns null.
    static Mic open() {
        int size = Math.max(BLOCK * 2 * 16, AudioRecord.getMinBufferSize(
                RATE, AudioFormat.CHANNEL_IN_MONO, AudioFormat.ENCODING_PCM_16BIT));
        int[] sources = {MediaRecorder.AudioSource.VOICE_COMMUNICATION, MediaRecorder.AudioSource.VOICE_RECOGNITION};
        for (int source : sources) {
            try {
                AudioRecord.Builder builder = new AudioRecord.Builder()
                        .setAudioSource(source)
                        .setAudioFormat(new AudioFormat.Builder()
                                .setSampleRate(RATE)
                                .setChannelMask(AudioFormat.CHANNEL_IN_MONO)
                                .setEncoding(AudioFormat.ENCODING_PCM_16BIT).build())
                        .setBufferSizeInBytes(size);
                // Lets other apps, such as a camera, still use the microphone.
                if (Build.VERSION.SDK_INT >= 30) builder.setPrivacySensitive(false);
                AudioRecord record = builder.build();
                if (record.getState() == AudioRecord.STATE_INITIALIZED) return new Mic(record);
                record.release();
            } catch (RuntimeException e) {
                Log.w("HandsFreeReels", "Microphone source " + source + " not available", e);
            }
        }
        return null;
    }

    /** The next block of sound, or null if the microphone has stopped working. */
    short[] read() {
        short[] block = new short[BLOCK];
        return record.read(block, 0, BLOCK) == BLOCK ? block : null;
    }

    @Override
    public void close() {
        if (echo != null) echo.release();
        record.release();
    }
}
