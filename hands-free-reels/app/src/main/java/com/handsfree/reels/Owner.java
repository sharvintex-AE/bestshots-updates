package com.handsfree.reels;

import ai.onnxruntime.OrtException;
import android.content.Context;
import android.content.SharedPreferences;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.InputStream;

/** The one voice that the app obeys. Only numbers describing it are kept, never a recording. */
final class Owner {
    private static final String KEY = "owner";

    private Owner() {}

    /** Null if no voice has been learned: then anyone is obeyed. */
    static float[] load(Context context) {
        String saved = prefs(context).getString(KEY, null);
        if (saved == null) return null;
        String[] parts = saved.split(" ");
        float[] print = new float[parts.length];
        for (int i = 0; i < parts.length; i++) print[i] = Float.parseFloat(parts[i]);
        return print;
    }

    static boolean known(Context context) {
        return prefs(context).contains(KEY);
    }

    static void save(Context context, float[] print) {
        StringBuilder text = new StringBuilder();
        for (float value : print) text.append(text.length() == 0 ? "" : " ").append(value);
        prefs(context).edit().putString(KEY, text.toString()).apply();
    }

    static void forget(Context context) {
        prefs(context).edit().remove(KEY).apply();
    }

    static VoicePrint openModel(Context context) throws IOException, OrtException {
        try (InputStream in = context.getAssets().open("voice.onnx")) {
            ByteArrayOutputStream out = new ByteArrayOutputStream(30_000_000);
            byte[] buffer = new byte[1 << 16];
            for (int n; (n = in.read(buffer)) > 0; ) out.write(buffer, 0, n);
            return new VoicePrint(out.toByteArray());
        }
    }

    private static SharedPreferences prefs(Context context) {
        return context.getSharedPreferences(ListenService.PREFS, Context.MODE_PRIVATE);
    }
}
