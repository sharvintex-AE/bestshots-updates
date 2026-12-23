package com.handsfree.reels;

import ai.onnxruntime.OnnxTensor;
import ai.onnxruntime.OrtEnvironment;
import ai.onnxruntime.OrtException;
import ai.onnxruntime.OrtSession;
import java.nio.FloatBuffer;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;

/** Turns a spoken word into numbers that say whose voice it is, and compares them. */
final class VoicePrint implements AutoCloseable {
    /** How alike a word must be to the owner's voice, from -1 to 1. Measured on real speakers. */
    static final float SAME_VOICE = 0.4f;

    /** One word is too short for the model: it hears it this many times over. */
    private static final int REPEATS = 3;
    private static final int FRAME = 400;
    private static final int STEP = 160;
    private static final int FFT = 512;
    private static final int MELS = 80;

    private static final float[] WINDOW = window();
    private static final float[][] MEL = melBank();
    private static final int[] MEL_START = melStart();
    private static final float[] COS = new float[FFT / 2];
    private static final float[] SIN = new float[FFT / 2];

    static {
        for (int i = 0; i < FFT / 2; i++) {
            COS[i] = (float) Math.cos(-2 * Math.PI * i / FFT);
            SIN[i] = (float) Math.sin(-2 * Math.PI * i / FFT);
        }
    }

    private final OrtEnvironment environment = OrtEnvironment.getEnvironment();
    private final OrtSession session;

    VoicePrint(byte[] model) throws OrtException {
        environment.setTelemetry(false);
        OrtSession.SessionOptions options = new OrtSession.SessionOptions();
        // More threads wait for each other by spinning, which can be very slow on a busy phone.
        options.setIntraOpNumThreads(1);
        session = environment.createSession(model, options);
    }

    @Override
    public void close() throws OrtException {
        session.close();
    }

    /** The voice in 16 kHz audio, as a vector of length one. */
    float[] of(short[] audio) throws OrtException {
        float[] samples = new float[Math.max(audio.length * REPEATS, FRAME)];
        for (int i = 0; i < audio.length * REPEATS; i++) samples[i] = audio[i % audio.length] / 32768f;
        float[] features = features(samples);
        long[] shape = {1, features.length / MELS, MELS};
        try (OnnxTensor input = OnnxTensor.createTensor(environment, FloatBuffer.wrap(features), shape);
                OrtSession.Result result = session.run(Map.of("x", input))) {
            return unit(((float[][]) result.get(0).getValue())[0]);
        }
    }

    /**
     * One voice out of several recordings of it, leaving out those that do not sound like the
     * rest, such as a cough or someone else. Null if too few are left.
     */
    static float[] combine(List<float[]> prints) {
        List<float[]> good = new ArrayList<>();
        for (float[] print : prints) {
            float[] others = new float[print.length];
            for (float[] other : prints) if (other != print) add(others, other);
            if (likeness(print, unit(others)) >= SAME_VOICE - 0.1f) good.add(print);
        }
        if (good.size() * 4 < prints.size() * 3) return null;
        float[] sum = new float[prints.get(0).length];
        for (float[] print : good) add(sum, print);
        return unit(sum);
    }

    static float likeness(float[] a, float[] b) {
        float sum = 0;
        for (int i = 0; i < a.length; i++) sum += a[i] * b[i];
        return sum;
    }

    private static void add(float[] sum, float[] more) {
        for (int i = 0; i < sum.length; i++) sum[i] += more[i];
    }

    private static float[] unit(float[] vector) {
        float length = (float) Math.sqrt(likeness(vector, vector));
        for (int i = 0; i < vector.length; i++) vector[i] /= Math.max(length, 1e-9f);
        return vector;
    }

    /** Log mel energies as Kaldi computes them, which is what the model was trained on. */
    private static float[] features(float[] samples) {
        int frames = 1 + (samples.length - FRAME) / STEP;
        float[] out = new float[frames * MELS];
        float[] re = new float[FFT];
        float[] im = new float[FFT];
        for (int f = 0; f < frames; f++) {
            float mean = 0;
            for (int i = 0; i < FRAME; i++) mean += samples[f * STEP + i] / FRAME;
            java.util.Arrays.fill(re, 0);
            java.util.Arrays.fill(im, 0);
            for (int i = 0; i < FRAME; i++) {
                float now = samples[f * STEP + i] - mean;
                float before = samples[f * STEP + Math.max(0, i - 1)] - mean;
                re[i] = (now - 0.97f * before) * WINDOW[i];
            }
            fft(re, im);
            for (int m = 0; m < MELS; m++) {
                float energy = 0;
                for (int k = MEL_START[m]; k < FFT / 2 && MEL[m][k] > 0; k++) {
                    energy += MEL[m][k] * (re[k] * re[k] + im[k] * im[k]);
                }
                out[f * MELS + m] = (float) Math.log(Math.max(energy, 1.1920929e-7f));
            }
        }
        for (int m = 0; m < MELS; m++) {
            float mean = 0;
            for (int f = 0; f < frames; f++) mean += out[f * MELS + m] / frames;
            for (int f = 0; f < frames; f++) out[f * MELS + m] -= mean;
        }
        return out;
    }

    private static float[] window() {
        float[] window = new float[FRAME];
        for (int i = 0; i < FRAME; i++) {
            window[i] = (float) Math.pow(0.5 - 0.5 * Math.cos(2 * Math.PI * i / (FRAME - 1)), 0.85);
        }
        return window;
    }

    private static float[][] melBank() {
        float[][] bank = new float[MELS][FFT / 2];
        double low = mel(20);
        double width = (mel(8000) - low) / (MELS + 1);
        for (int m = 0; m < MELS; m++) {
            for (int k = 0; k < FFT / 2; k++) {
                double at = (mel(k * 16000.0 / FFT) - low) / width - m;
                bank[m][k] = (float) Math.max(0, Math.min(at, 2 - at));
            }
        }
        return bank;
    }

    /** Where each band begins. */
    private static int[] melStart() {
        int[] start = new int[MELS];
        for (int m = 0; m < MELS; m++) {
            while (start[m] < FFT / 2 && MEL[m][start[m]] <= 0) start[m]++;
        }
        return start;
    }

    private static double mel(double hertz) {
        return 1127 * Math.log(1 + hertz / 700);
    }

    private static void fft(float[] re, float[] im) {
        for (int i = 1, j = 0; i < FFT; i++) {
            int bit = FFT >> 1;
            for (; (j & bit) != 0; bit >>= 1) j ^= bit;
            j ^= bit;
            if (i < j) {
                float swap = re[i];
                re[i] = re[j];
                re[j] = swap;
            }
        }
        for (int size = 2; size <= FFT; size <<= 1) {
            for (int k = 0; k < size / 2; k++) {
                float cos = COS[k * (FFT / size)];
                float sin = SIN[k * (FFT / size)];
                for (int a = k; a < FFT; a += size) {
                    int b = a + size / 2;
                    float x = re[b] * cos - im[b] * sin;
                    float y = re[b] * sin + im[b] * cos;
                    re[b] = re[a] - x;
                    im[b] = im[a] - y;
                    re[a] += x;
                    im[a] += y;
                }
            }
        }
    }
}
