# BEST SHOTS updates

Updates for the BEST SHOTS panel.

## BestShots Motion (`motion/`)

A keyframe motion-graphics compositor for phones, in the style of a desktop compositor. It is an installable web app (add to home screen) that works offline. No build step: open `motion/index.html` through any static server.

**Animation**
- Keyframes on every property, with bezier easing per keyframe: Easy Ease (F9), Ease In/Out, Linear, Hold, Overshoot, Bounce, Elastic, and a curve library
- Graph editor: drag keyframes and bezier handles
- Twirl-down property rows in the timeline, scrubbable values, drag/marquee-select keyframes, copy/paste keyframes
- Motion paths on the canvas, with draggable position keys. Paths curve smoothly through the keys (auto-bezier) and can be switched to straight per layer
- Expressions: `wiggle()`, `loopOut()`, `loopIn()`, `time`, `value`, `linear()`, `ease()`, `random()`, plus Math

**Compositing**
- Layers: text, rectangle, ellipse, pen/brush paths, image, video, audio, null objects, adjustment layers
- Precomps: pre-compose layers into a new comp, nest comps inside comps, switch between comps from the comp bar, duplicate comps, choose the main comp
- Masks on text, photo, video and comp layers: rectangle, ellipse or pen-drawn, add/subtract, inverted, with animatable feather, expansion and opacity; drag mask points on the canvas
- Parenting (keeps the visual position), anchor points, track mattes (alpha / inverted), blend modes, solo/lock/hide, label colours
- Effects: Gaussian Blur, Color Correction, Black & White, Glow, Drop Shadow, Fill/Tint (animatable)
- Motion blur with an adjustable shutter angle
- Per-letter text animators (order, smoothness, offset, scale, rotation, opacity), typewriter reveal, tracking, caption boxes
- Shapes with trim paths (draw on/off), strokes, dashes, gradients

**Tools**: selection with scale/rotate handles and snapping, hand (pan/pinch zoom), anchor point, rectangle, ellipse, pen, brush, text. Two-finger pinch scales and rotates the selected layer. With a text, photo, video or comp layer selected, the rectangle, ellipse and pen tools draw masks on it.

**Presets**: 40 animation presets (in, out, loops, text, shape) and saving your own presets.

**Output**: 9:16 / 4:5 / 1:1 / 16:9 at 24–60 fps. Exports the comp being edited, including audio and video from nested comps. Frame-accurate MP4 export with WebCodecs when the browser supports it, otherwise real-time recording. PNG frame export. Undo/redo and autosave on the device.

Run locally: `cd motion && python3 -m http.server 8000`, then open http://localhost:8000.

Third-party: `motion/js/vendor/mp4-muxer.js` (MIT, see `mp4-muxer.LICENSE`).
