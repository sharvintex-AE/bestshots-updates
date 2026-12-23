package com.handsfree.reels;

import android.animation.ValueAnimator;
import android.content.Context;
import android.graphics.SurfaceTexture;
import android.opengl.EGL14;
import android.opengl.EGLConfig;
import android.opengl.EGLContext;
import android.opengl.EGLDisplay;
import android.opengl.EGLSurface;
import android.opengl.GLES20;
import android.os.SystemClock;
import android.util.AttributeSet;
import android.util.Log;
import android.view.TextureView;
import android.view.View;
import java.nio.ByteBuffer;
import java.nio.ByteOrder;
import java.nio.FloatBuffer;

/** A blob of liquid chrome that moves with the voice and jumps at each command. */
public class ChromeView extends TextureView implements TextureView.SurfaceTextureListener {
    enum Mood { OFF, LOADING, ON }

    private static final String TAG = "HandsFreeReels";
    /** Drawn no wider than this and scaled up: the shape is smooth, so nobody can tell. */
    private static final int MAX_PIXELS = 420;
    private static final float KICK_SECONDS = 0.9f;

    private static final String VERTEX = "attribute vec2 p; void main() { gl_Position = vec4(p, 0.0, 1.0); }";
    private static final String FRAGMENT = String.join("\n",
            "precision highp float;",
            "uniform vec2 size; uniform vec2 push; uniform float t; uniform float amp; uniform float light; uniform float pink;",
            // Distance to a ball with waves running over it.
            "float shape(vec3 p) {",
            "  float d = length(p) - 1.0;",
            "  d += amp * (sin(2.6 * p.x + t) * sin(2.9 * p.y + t * 1.3) * sin(2.4 * p.z + t * 0.7)",
            "      + 0.45 * sin(4.7 * p.y + p.x * 2.0 + t * 1.7) * sin(3.9 * p.x - t));",
            "  return d * 0.6;",
            "}",
            "vec3 normal(vec3 p) {",
            "  vec2 e = vec2(0.003, 0.0);",
            "  return normalize(vec3(shape(p + e.xyy) - shape(p - e.xyy), shape(p + e.yxy) - shape(p - e.yxy),",
            "      shape(p + e.yyx) - shape(p - e.yyx)));",
            "}",
            // The studio that the metal reflects: a pale sky, a dark horizon and two lamps.
            "vec3 studio(vec3 r) {",
            "  float y = r.y + 0.18 * sin(r.x * 3.0 + 1.0) + 0.08 * sin(r.x * 7.0);",
            "  vec3 c = mix(vec3(0.02, 0.02, 0.035), vec3(0.92, 0.95, 1.0), smoothstep(-0.05, 0.5, y));",
            "  c = mix(c, vec3(0.12, 0.13, 0.2), smoothstep(0.5, 0.95, y));",
            "  c = mix(c, vec3(0.9, 0.86, 0.9), (1.0 - smoothstep(-0.5, -0.32, y)) * 0.65);",
            "  c = mix(c, vec3(0.03), 1.0 - smoothstep(-0.85, -0.6, y));",
            "  c += 1.4 * smoothstep(0.86, 0.97, dot(r, normalize(vec3(-0.5, 0.7, 0.6))));",
            "  c += 0.9 * smoothstep(0.9, 0.98, dot(r, normalize(vec3(0.8, 0.1, 0.5))));",
            "  return c;",
            "}",
            "void main() {",
            "  float side = min(size.x, size.y);",
            "  vec2 u = (gl_FragCoord.xy - 0.5 * size) / side - push;",
            "  vec3 from = vec3(0.0, 0.0, 2.85);",
            "  vec3 ray = normalize(vec3(u * 1.15, -1.0));",
            // Only looks where the shape can be: inside a ball around it.
            "  float reach = 1.02 + 1.45 * amp; float b = dot(from, ray);",
            "  float inside = b * b - dot(from, from) + reach * reach;",
            "  if (inside <= 0.0) { gl_FragColor = vec4(0.0); return; }",
            "  float s = -b - sqrt(inside); float end = -b + sqrt(inside);",
            "  float nearest = 1.0; float at = s;",
            "  for (int i = 0; i < 48; i++) {",
            "    float d = shape(from + ray * s);",
            "    if (d < nearest) { nearest = d; at = s; }",
            "    if (d < 0.0015 || s > end) break;",
            "    s += d;",
            "  }",
            "  float alpha = 1.0 - smoothstep(0.0015, 0.0015 + 5.0 / side, nearest);",
            "  if (alpha <= 0.0) { gl_FragColor = vec4(0.0); return; }",
            "  vec3 p = from + ray * at; vec3 n = normal(p); vec3 r = reflect(ray, n);",
            "  float rim = pow(1.0 - max(dot(n, -ray), 0.0), 2.2);",
            "  vec3 film = 0.5 + 0.5 * cos(6.283 * (vec3(0.0, 0.33, 0.62) + rim * 0.9 + n.y * 0.35 + n.x * 0.2));",
            "  film = mix(film, vec3(1.0, 0.25, 0.55), pink * 0.75);",
            "  vec3 c = studio(r);",
            "  c = mix(c, c * (0.45 + 1.1 * film), 0.55) + film * rim * 0.35;",
            "  c = pow(max(c, 0.0), vec3(0.85)) * light;",
            "  gl_FragColor = vec4(min(c, 1.0) * alpha, alpha);",
            "}");

    private volatile Mood mood = Mood.OFF;
    private volatile Command kick;
    private volatile long kickedAt;
    private volatile boolean visible = true;
    private Drawer drawer;

    public ChromeView(Context context, AttributeSet attrs) {
        super(context, attrs);
        setOpaque(false);
        setSurfaceTextureListener(this);
    }

    void setMood(Mood mood) {
        this.mood = mood;
    }

    void react(Command command) {
        kickedAt = SystemClock.uptimeMillis();
        kick = command;
    }

    @Override
    protected void onWindowVisibilityChanged(int visibility) {
        super.onWindowVisibilityChanged(visibility);
        visible = visibility == View.VISIBLE;
    }

    @Override
    public void onSurfaceTextureAvailable(SurfaceTexture surface, int width, int height) {
        float scale = Math.min(1, MAX_PIXELS / (float) Math.min(width, height));
        drawer = new Drawer(surface, Math.round(width * scale), Math.round(height * scale));
        drawer.start();
    }

    @Override
    public void onSurfaceTextureSizeChanged(SurfaceTexture surface, int width, int height) {}

    @Override
    public boolean onSurfaceTextureDestroyed(SurfaceTexture surface) {
        // The drawing thread lets go of the surface once it has finished with it.
        drawer.running = false;
        return false;
    }

    @Override
    public void onSurfaceTextureUpdated(SurfaceTexture surface) {}

    private final class Drawer extends Thread {
        volatile boolean running = true;
        private final SurfaceTexture surface;
        private final int width;
        private final int height;
        private float time = 1.3f;
        private float amp = 0.05f;
        private float light = 0.6f;

        Drawer(SurfaceTexture surface, int width, int height) {
            super("chrome");
            this.surface = surface;
            this.width = width;
            this.height = height;
        }

        @Override
        public void run() {
            EGLDisplay display = EGL14.eglGetDisplay(EGL14.EGL_DEFAULT_DISPLAY);
            EGLContext context = EGL14.EGL_NO_CONTEXT;
            EGLSurface window = EGL14.EGL_NO_SURFACE;
            try {
                int[] version = new int[2];
                check(EGL14.eglInitialize(display, version, 0, version, 1), "initialize");
                int[] wanted = {EGL14.EGL_RED_SIZE, 8, EGL14.EGL_GREEN_SIZE, 8, EGL14.EGL_BLUE_SIZE, 8,
                        EGL14.EGL_ALPHA_SIZE, 8, EGL14.EGL_RENDERABLE_TYPE, EGL14.EGL_OPENGL_ES2_BIT, EGL14.EGL_NONE};
                EGLConfig[] config = new EGLConfig[1];
                int[] count = new int[1];
                check(EGL14.eglChooseConfig(display, wanted, 0, config, 0, 1, count, 0) && count[0] > 0, "config");
                context = EGL14.eglCreateContext(display, config[0], EGL14.EGL_NO_CONTEXT,
                        new int[] {EGL14.EGL_CONTEXT_CLIENT_VERSION, 2, EGL14.EGL_NONE}, 0);
                surface.setDefaultBufferSize(width, height);
                window = EGL14.eglCreateWindowSurface(display, config[0], surface, new int[] {EGL14.EGL_NONE}, 0);
                check(EGL14.eglMakeCurrent(display, window, window, context), "context");
                int program = program();
                long last = SystemClock.uptimeMillis();
                while (running) {
                    if (!visible) {
                        SystemClock.sleep(100);
                        last = SystemClock.uptimeMillis();
                        continue;
                    }
                    long now = SystemClock.uptimeMillis();
                    draw(program, now, Math.min(0.1f, (now - last) / 1000f));
                    last = now;
                    if (!EGL14.eglSwapBuffers(display, window)) break;
                }
            } catch (RuntimeException e) {
                // The words and buttons work without it.
                Log.w(TAG, "Cannot draw the chrome", e);
            } finally {
                EGL14.eglMakeCurrent(display, EGL14.EGL_NO_SURFACE, EGL14.EGL_NO_SURFACE, EGL14.EGL_NO_CONTEXT);
                if (window != EGL14.EGL_NO_SURFACE) EGL14.eglDestroySurface(display, window);
                if (context != EGL14.EGL_NO_CONTEXT) EGL14.eglDestroyContext(display, context);
                EGL14.eglReleaseThread();
                surface.release();
            }
        }

        private void draw(int program, long now, float seconds) {
            Mood mood = ChromeView.this.mood;
            Command command = kick;
            float since = (now - kickedAt) / 1000f / KICK_SECONDS;
            float jump = command == null || since >= 1 ? 0 : (float) Math.sin(Math.PI * Math.sqrt(since));
            boolean still = !ValueAnimator.areAnimatorsEnabled();
            float ease = Math.min(1, seconds * 9);
            float wave = mood == Mood.OFF ? 0.06f : 0.1f;
            if (mood == Mood.ON) wave += 0.2f * (float) Math.sqrt(ListenService.level);
            amp += (wave - amp) * ease;
            light += ((mood == Mood.OFF ? 0.62f : 1) - light) * ease;
            if (still) jump = 0;
            else time += seconds * (mood == Mood.OFF ? 0.35f : mood == Mood.LOADING ? 2.8f : 0.9f) + seconds * jump * 2;

            float y = command == Command.NEXT ? jump : command == Command.PREVIOUS ? -jump : 0;
            float x = command == Command.EXIT ? -jump : 0;
            GLES20.glViewport(0, 0, width, height);
            GLES20.glClear(GLES20.GL_COLOR_BUFFER_BIT);
            GLES20.glUniform2f(GLES20.glGetUniformLocation(program, "size"), width, height);
            GLES20.glUniform2f(GLES20.glGetUniformLocation(program, "push"), x * 0.04f, y * 0.04f);
            GLES20.glUniform1f(GLES20.glGetUniformLocation(program, "t"), time);
            GLES20.glUniform1f(GLES20.glGetUniformLocation(program, "amp"), still ? 0.12f : Math.min(0.28f, amp + jump * 0.1f));
            GLES20.glUniform1f(GLES20.glGetUniformLocation(program, "light"), light);
            GLES20.glUniform1f(GLES20.glGetUniformLocation(program, "pink"), command == Command.LIKE ? jump : 0);
            GLES20.glDrawArrays(GLES20.GL_TRIANGLES, 0, 3);
        }

        private int program() {
            int program = GLES20.glCreateProgram();
            GLES20.glAttachShader(program, shader(GLES20.GL_VERTEX_SHADER, VERTEX));
            GLES20.glAttachShader(program, shader(GLES20.GL_FRAGMENT_SHADER, FRAGMENT));
            GLES20.glLinkProgram(program);
            int[] ok = new int[1];
            GLES20.glGetProgramiv(program, GLES20.GL_LINK_STATUS, ok, 0);
            if (ok[0] == 0) throw new IllegalStateException(GLES20.glGetProgramInfoLog(program));
            GLES20.glUseProgram(program);
            // One triangle that covers the whole view.
            float[] corners = {-1, -1, 3, -1, -1, 3};
            FloatBuffer buffer = ByteBuffer.allocateDirect(corners.length * 4)
                    .order(ByteOrder.nativeOrder()).asFloatBuffer().put(corners);
            buffer.position(0);
            int p = GLES20.glGetAttribLocation(program, "p");
            GLES20.glEnableVertexAttribArray(p);
            GLES20.glVertexAttribPointer(p, 2, GLES20.GL_FLOAT, false, 0, buffer);
            return program;
        }

        private int shader(int type, String source) {
            int shader = GLES20.glCreateShader(type);
            GLES20.glShaderSource(shader, source);
            GLES20.glCompileShader(shader);
            int[] ok = new int[1];
            GLES20.glGetShaderiv(shader, GLES20.GL_COMPILE_STATUS, ok, 0);
            if (ok[0] == 0) throw new IllegalStateException(GLES20.glGetShaderInfoLog(shader));
            return shader;
        }

        private void check(boolean ok, String step) {
            if (!ok) throw new IllegalStateException(step + " failed: " + EGL14.eglGetError());
        }
    }
}
