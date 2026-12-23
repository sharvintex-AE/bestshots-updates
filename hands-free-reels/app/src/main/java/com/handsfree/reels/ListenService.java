package com.handsfree.reels;

import ai.onnxruntime.OrtException;
import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.app.Service;
import android.content.Context;
import android.content.Intent;
import android.media.AudioManager;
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

    // For the app's own screen; used on the main thread only.
    static int status = R.string.status_off;
    /** The command just heard, until the screen has shown it. */
    static Command heard;
    /** Whether someone else just said a command, until the screen has shown it. */
    static boolean stranger;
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
        float[] owner = Owner.load(this);
        try (Model model = new Model(StorageService.sync(this, "model", "model"));
                Recognizer recognizer = new Recognizer(model, Mic.RATE, Command.grammar(needWord));
                VoicePrint voices = owner == null ? null : Owner.openModel(this)) {
            hear(new CommandSpotter(recognizer, needWord), owner, voices);
        } catch (IOException | OrtException | RuntimeException e) {
            Log.e(TAG, "Speech recognition failed", e);
            fail(R.string.status_model_error);
        }
    }

    private void hear(CommandSpotter spotter, float[] owner, VoicePrint voices) throws OrtException {
        PowerManager power = getSystemService(PowerManager.class);
        AudioManager audio = getSystemService(AudioManager.class);
        try (Mic mic = Mic.open()) {
            if (mic == null) {
                fail(R.string.status_mic_error);
                return;
            }
            main.post(() -> {
                if (running) setStatus(R.string.status_on);
            });
            while (running) {
                short[] block = mic.read();
                if (block == null) {
                    fail(R.string.status_mic_error);
                    return;
                }
                level = (float) Math.min(1, VoiceGate.level(block, block.length) / 4000);
                // Not with the screen off, and not during a call.
                if (!power.isInteractive() || audio.getMode() != AudioManager.MODE_NORMAL) {
                    spotter.reset();
                    continue;
                }
                Command command = spotter.accept(block, block.length);
                if (command == null) continue;
                boolean known = owner == null
                        || VoicePrint.likeness(owner, voices.of(spotter.word())) >= VoicePrint.SAME_VOICE;
                main.post(() -> {
                    if (known) obey(command);
                    else ignore();
                });
            }
        } finally {
            level = 0;
        }
    }

    private void obey(Command command) {
        if (!running) return;
        heard = command;
        changed();
        TouchService touch = TouchService.get();
        if (touch != null) touch.perform(command);
        if (command == Command.STOP) stopSelf();
    }

    private void ignore() {
        if (!running) return;
        stranger = true;
        changed();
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
