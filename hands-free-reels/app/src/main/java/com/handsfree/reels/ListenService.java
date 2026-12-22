package com.handsfree.reels;

import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.app.Service;
import android.content.Context;
import android.content.Intent;
import android.media.AudioFormat;
import android.media.AudioManager;
import android.media.AudioRecord;
import android.media.MediaRecorder;
import android.media.audiofx.AcousticEchoCanceler;
import android.os.Build;
import android.os.Handler;
import android.os.IBinder;
import android.os.Looper;
import android.os.PowerManager;
import android.util.Log;
import java.io.IOException;
import org.vosk.Model;
import org.vosk.Recognizer;
import org.vosk.android.StorageService;

/** Keeps the microphone open and passes each command it hears to {@link TouchService}. */
public class ListenService extends Service {
    static final String PREFS = "settings";
    static final String NEED_WORD = "need_word";

    private static final String TAG = "HandsFreeReels";
    private static final String ACTION_STOP = "stop";
    private static final String CHANNEL = "listening";
    private static final int RATE = 16000;
    private static final int BLOCK = RATE / 10;

    // For the app's own screen; used on the main thread only.
    static int status = R.string.status_off;
    /** The command just heard, until the screen has shown it. */
    static Command heard;
    static Runnable onChange;
    /** How loud the microphone is now, from 0 to 1. */
    static volatile float level;

    private final Handler main = new Handler(Looper.getMainLooper());
    private volatile boolean running;
    private Thread worker;

    static boolean isOn() {
        return status == R.string.status_on || status == R.string.status_loading;
    }

    static void stop(Context context) {
        context.stopService(new Intent(context, ListenService.class));
    }

    @Override
    public IBinder onBind(Intent intent) {
        return null;
    }

    @Override
    public int onStartCommand(Intent intent, int flags, int startId) {
        if (intent != null && ACTION_STOP.equals(intent.getAction())) {
            stopSelf();
            return START_NOT_STICKY;
        }
        startForeground(1, notification());
        if (!running) {
            running = true;
            setStatus(R.string.status_loading);
            worker = new Thread(this::listen, "listen");
            worker.start();
        }
        return START_NOT_STICKY;
    }

    @Override
    public void onDestroy() {
        running = false;
        if (isOn()) setStatus(R.string.status_off);
        super.onDestroy();
    }

    private void listen() {
        boolean needWord = getSharedPreferences(PREFS, MODE_PRIVATE).getBoolean(NEED_WORD, false);
        try (Model model = new Model(StorageService.sync(this, "model", "model"));
                Recognizer recognizer = new Recognizer(model, RATE, Command.grammar(needWord))) {
            hear(new CommandSpotter(recognizer, needWord));
        } catch (IOException | RuntimeException e) {
            Log.e(TAG, "Speech recognition failed", e);
            fail(R.string.status_model_error);
        }
    }

    private void hear(CommandSpotter spotter) {
        AudioRecord mic = openMic();
        if (mic == null) {
            fail(R.string.status_mic_error);
            return;
        }
        // Takes the video's own sound out of what the microphone hears, where the phone can.
        AcousticEchoCanceler echo = AcousticEchoCanceler.isAvailable()
                ? AcousticEchoCanceler.create(mic.getAudioSessionId()) : null;
        if (echo != null) echo.setEnabled(true);
        PowerManager power = getSystemService(PowerManager.class);
        AudioManager audio = getSystemService(AudioManager.class);
        try {
            mic.startRecording();
            main.post(() -> {
                if (running) setStatus(R.string.status_on);
            });
            short[] block = new short[BLOCK];
            while (running) {
                int length = mic.read(block, 0, block.length);
                if (length < 0) {
                    fail(R.string.status_mic_error);
                    return;
                }
                level = (float) Math.min(1, VoiceGate.level(block, length) / 4000);
                // Not with the screen off, and not during a call.
                if (!power.isInteractive() || audio.getMode() != AudioManager.MODE_NORMAL) {
                    spotter.reset();
                    continue;
                }
                Command command = spotter.accept(block, length);
                if (command != null) main.post(() -> obey(command));
            }
        } finally {
            level = 0;
            if (echo != null) echo.release();
            mic.release();
        }
    }

    @SuppressWarnings("MissingPermission") // The app's screen asks before it starts this service.
    private AudioRecord openMic() {
        int size = Math.max(BLOCK * 2 * 4, AudioRecord.getMinBufferSize(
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
                AudioRecord mic = builder.build();
                if (mic.getState() == AudioRecord.STATE_INITIALIZED) return mic;
                mic.release();
            } catch (RuntimeException e) {
                Log.w(TAG, "Microphone source " + source + " not available", e);
            }
        }
        return null;
    }

    private void obey(Command command) {
        if (!running) return;
        heard = command;
        changed();
        TouchService touch = TouchService.get();
        if (touch != null) touch.perform(command);
        if (command == Command.STOP) stopSelf();
    }

    private void fail(int message) {
        main.post(() -> {
            if (!running) return;
            setStatus(message);
            stopSelf();
        });
    }

    private static void setStatus(int value) {
        status = value;
        changed();
    }

    /** Tells the app's own screen, if it is open, to show the current state. */
    static void changed() {
        if (onChange != null) onChange.run();
    }

    private Notification notification() {
        getSystemService(NotificationManager.class).createNotificationChannel(new NotificationChannel(
                CHANNEL, getString(R.string.app_name), NotificationManager.IMPORTANCE_LOW));
        PendingIntent open = PendingIntent.getActivity(this, 0,
                new Intent(this, MainActivity.class), PendingIntent.FLAG_IMMUTABLE);
        PendingIntent stop = PendingIntent.getService(this, 0,
                new Intent(this, ListenService.class).setAction(ACTION_STOP), PendingIntent.FLAG_IMMUTABLE);
        return new Notification.Builder(this, CHANNEL)
                .setSmallIcon(R.drawable.ic_mic)
                .setContentTitle(getString(R.string.status_on))
                .setContentIntent(open)
                .setOngoing(true)
                .addAction(new Notification.Action.Builder(null, getString(R.string.stop), stop).build())
                .build();
    }
}
