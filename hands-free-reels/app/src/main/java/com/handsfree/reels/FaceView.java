package com.handsfree.reels;

import android.animation.ValueAnimator;
import android.content.Context;
import android.graphics.Canvas;
import android.graphics.Paint;
import android.graphics.Path;
import android.os.SystemClock;
import android.util.AttributeSet;
import android.view.View;

/** The app's character: it sleeps, listens with a moving mouth, and acts out each command. */
public class FaceView extends View {
    enum Mood { ASLEEP, WAKING, AWAKE }

    private static final int INK = 0xFF111114;
    private static final int WHITE = 0xFFFFFFFF;
    private static final int PINK = 0xFFFF6FB0;
    private static final long REACTION_MS = 1100;
    private static final int PETALS = 12;

    private final Paint paint = new Paint(Paint.ANTI_ALIAS_FLAG);
    private final Path path = new Path();
    private final Path heart = new Path();
    private Mood mood = Mood.ASLEEP;
    private Command reaction;
    private long reactedAt;
    private float mouth;
    private float lookX;
    private float lookY;

    public FaceView(Context context, AttributeSet attrs) {
        super(context, attrs);
        paint.setStrokeCap(Paint.Cap.ROUND);
        paint.setStrokeJoin(Paint.Join.ROUND);
        // A heart one unit wide each way from its middle.
        heart.moveTo(0, 0.95f);
        heart.cubicTo(-1.5f, -0.1f, -0.95f, -1.15f, 0, -0.4f);
        heart.cubicTo(0.95f, -1.15f, 1.5f, -0.1f, 0, 0.95f);
        heart.close();
    }

    void setMood(Mood mood) {
        this.mood = mood;
        invalidate();
    }

    void react(Command command) {
        reaction = command;
        reactedAt = SystemClock.uptimeMillis();
        invalidate();
    }

    @Override
    protected void onDraw(Canvas canvas) {
        boolean moving = ValueAnimator.areAnimatorsEnabled();
        long now = SystemClock.uptimeMillis();
        float since = (now - reactedAt) / (float) REACTION_MS;
        if (since >= 1) reaction = null;
        Command act = reaction;
        float time = moving ? now / 1000f % 3600 : 0;

        float r = Math.min(getWidth(), getHeight()) * 0.42f;
        canvas.save();
        canvas.translate(getWidth() / 2f, getHeight() / 2f);
        if (moving) pose(canvas, act, since, r, time);

        drawBody(canvas, r, mood == Mood.ASLEEP ? 0 : time * (mood == Mood.WAKING ? 90 : 14));
        lookX += (targetX(act) - lookX) * 0.3f;
        lookY += (targetY(act) - lookY) * 0.3f;
        drawEyes(canvas, r, act, time);
        drawMouth(canvas, r, act);
        if (mood == Mood.ASLEEP) drawSnore(canvas, r, time);
        canvas.restore();

        if (moving || act != null) postInvalidateOnAnimation();
    }

    /** Moves the whole body: a hop in the direction of the swipe, a squeeze, or slow breathing. */
    private void pose(Canvas canvas, Command act, float since, float r, float time) {
        float hop = act == null ? 0 : (float) (Math.sin(Math.PI * Math.min(1, since * 2.2)));
        if (act == Command.NEXT) canvas.translate(0, -hop * r * 0.16f);
        else if (act == Command.PREVIOUS) canvas.translate(0, hop * r * 0.16f);
        else if (act == Command.EXIT) canvas.translate(-hop * r * 0.16f, 0);
        else if (act == Command.LIKE) canvas.scale(1 + hop * 0.1f, 1 + hop * 0.1f);
        else if (act != null) canvas.rotate((float) Math.sin(since * 14) * 6 * (1 - since));
        else {
            float breath = (float) Math.sin(time * (mood == Mood.ASLEEP ? 1.6f : 2.6f)) * 0.018f;
            canvas.scale(1 + breath, 1 - breath);
        }
    }

    private void drawBody(Canvas canvas, float r, float degrees) {
        path.rewind();
        for (int i = 0; i <= 180; i++) {
            double angle = Math.PI * 2 * i / 180;
            float radius = r * (1 + 0.07f * (float) Math.cos(angle * PETALS));
            float x = (float) Math.cos(angle) * radius;
            float y = (float) Math.sin(angle) * radius;
            if (i == 0) path.moveTo(x, y);
            else path.lineTo(x, y);
        }
        path.close();
        canvas.save();
        canvas.rotate(degrees % 360);
        fill(INK);
        canvas.drawPath(path, paint);
        canvas.restore();
    }

    private void drawEyes(Canvas canvas, float r, Command act, float time) {
        float y = -r * 0.2f;
        boolean blink = time % 3.7f > 3.55f;
        for (int side = -1; side <= 1; side += 2) {
            float x = side * r * 0.34f;
            if (act == Command.LIKE) {
                canvas.save();
                canvas.translate(x, y);
                canvas.scale(r * 0.27f, r * 0.27f);
                fill(PINK);
                canvas.drawPath(heart, paint);
                canvas.restore();
            } else if (act == Command.TAP) {
                fill(WHITE);
                canvas.drawRoundRect(x - r * 0.1f, y - r * 0.26f, x + r * 0.1f, y + r * 0.26f, r * 0.05f, r * 0.05f, paint);
            } else if (mood == Mood.ASLEEP || act == Command.STOP || blink) {
                stroke(WHITE, r * 0.06f);
                canvas.drawArc(x - r * 0.19f, y - r * 0.12f, x + r * 0.19f, y + r * 0.14f, 20, 140, false, paint);
            } else {
                fill(WHITE);
                canvas.drawCircle(x, y, r * 0.24f, paint);
                fill(INK);
                canvas.drawCircle(x + lookX * r * 0.11f, y + lookY * r * 0.11f, r * 0.12f, paint);
                fill(WHITE);
                canvas.drawCircle(x + lookX * r * 0.11f + r * 0.04f, y + lookY * r * 0.11f - r * 0.05f, r * 0.035f, paint);
            }
        }
    }

    private void drawMouth(Canvas canvas, float r, Command act) {
        float target = mood == Mood.AWAKE ? (float) Math.sqrt(ListenService.level) : 0;
        if (act == Command.LOUDER || act == Command.SOUND_ON) target = 1;
        else if (act == Command.LIKE || act == Command.NEXT || act == Command.PREVIOUS) target = 0.55f;
        else if (act == Command.QUIETER) target = 0;
        mouth += (target - mouth) * 0.35f;
        float top = r * 0.2f;
        if (act == Command.MUTE) {
            // Zipped shut.
            stroke(WHITE, r * 0.05f);
            canvas.drawLine(-r * 0.32f, top + r * 0.1f, r * 0.32f, top + r * 0.1f, paint);
            for (int i = -2; i <= 2; i++) {
                canvas.drawLine(i * r * 0.13f, top + r * 0.02f, i * r * 0.13f, top + r * 0.18f, paint);
            }
        } else if (mood == Mood.ASLEEP || act == Command.STOP || act == Command.QUIETER) {
            fill(PINK);
            canvas.drawOval(-r * 0.09f, top + r * 0.03f, r * 0.09f, top + r * 0.19f, paint);
        } else if (mouth < 0.08f) {
            stroke(WHITE, r * 0.06f);
            canvas.drawArc(-r * 0.26f, top - r * 0.2f, r * 0.26f, top + r * 0.2f, 25, 130, false, paint);
        } else {
            float half = r * 0.32f;
            float depth = r * (0.12f + 0.5f * mouth);
            path.rewind();
            path.moveTo(-half, top);
            path.lineTo(half, top);
            path.cubicTo(half, top + depth * 1.25f, -half, top + depth * 1.25f, -half, top);
            path.close();
            fill(WHITE);
            canvas.drawPath(path, paint);
            stroke(WHITE, r * 0.06f);
            canvas.drawPath(path, paint);
            canvas.save();
            canvas.clipPath(path);
            fill(PINK);
            canvas.drawCircle(0, top + depth * 1.05f, half * 0.62f, paint);
            canvas.restore();
        }
    }

    private void drawSnore(Canvas canvas, float r, float time) {
        for (int i = 0; i < 3; i++) {
            float phase = (time * 0.35f + i / 3f) % 1;
            float size = r * (0.07f + 0.09f * phase);
            float x = r * (0.72f + 0.3f * phase);
            float y = -r * (0.62f + 0.48f * phase);
            stroke(INK, size * 0.45f);
            paint.setAlpha((int) (255 * Math.min(1, 3 * (1 - phase))));
            path.rewind();
            path.moveTo(x - size, y - size);
            path.lineTo(x + size, y - size);
            path.lineTo(x - size, y + size);
            path.lineTo(x + size, y + size);
            canvas.drawPath(path, paint);
        }
    }

    private static float targetX(Command act) {
        return act == Command.EXIT ? -1 : 0;
    }

    private static float targetY(Command act) {
        return act == Command.NEXT ? -1 : act == Command.PREVIOUS ? 1 : 0;
    }

    private void fill(int color) {
        paint.setStyle(Paint.Style.FILL);
        paint.setColor(color);
    }

    private void stroke(int color, float width) {
        paint.setStyle(Paint.Style.STROKE);
        paint.setStrokeWidth(width);
        paint.setColor(color);
    }
}
