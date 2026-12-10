'use strict';
/* =====================================================================
   BestShots Motion — rendering engine: media, geometry, text layout,
   effects, track mattes, motion blur, adjustment layers.
   ===================================================================== */
const cv = document.getElementById('cv');
const ctx = cv.getContext('2d');
let Q = 1;                 // preview resolution factor (1, .5, .25)
let exporting = false;
const media = {};          // mediaId -> {url, kind, name, w, h, dur, img}
const els = {};            // layer id -> HTMLMediaElement

/* ---------------- Media ---------------- */
function loadMediaMeta(id, blob, kind, name){
  return new Promise(res => {
    const url = URL.createObjectURL(blob);
    const m = media[id] = {url, kind, name, blob, w: 1080, h: 1080, dur: 0};
    if (kind === 'image'){
      const img = new Image(); img.onload = () => { m.w = img.naturalWidth; m.h = img.naturalHeight; m.img = img; res(m); };
      img.onerror = () => res(m); img.src = url;
    } else {
      const el = document.createElement(kind === 'video' ? 'video' : 'audio');
      el.preload = 'metadata'; el.muted = true; el.playsInline = true;
      el.onloadedmetadata = () => { m.w = el.videoWidth || 1080; m.h = el.videoHeight || 1080; m.dur = el.duration || 0; res(m); };
      el.onerror = () => res(m); el.src = url;
    }
  });
}
let AC = null, audioDest = null;
function connectAudio(el){
  if (!AC || el._gain) return;
  try { const s = AC.createMediaElementSource(el), g = AC.createGain(); s.connect(g); g.connect(AC.destination); g.connect(audioDest); el._gain = g; } catch(e){}
}
function ensureAudio(){
  if (AC){ if (AC.state === 'suspended') AC.resume(); return; }
  try { AC = new (window.AudioContext || window.webkitAudioContext)(); audioDest = AC.createMediaStreamDestination(); for (const id in els) connectAudio(els[id]); } catch(e){ AC = null; }
}
function elFor(L){
  if (els[L.id]) return els[L.id];
  const m = media[L.style.mediaId]; if (!m || m.kind === 'image') return null;
  const el = document.createElement(m.kind === 'video' ? 'video' : 'audio');
  el.src = m.url; el.playsInline = true; el.setAttribute('playsinline', ''); el.preload = 'auto';
  el.addEventListener('seeked', () => { if (!playing) requestRender(); });
  el.addEventListener('loadeddata', () => { if (!playing){ syncMedia(false); requestRender(); } });
  els[L.id] = el; connectAudio(el); return el;
}
let playing = false;
// Visit every video/audio layer, including those inside nested comps, with the
// layer's own comp time and whether it is audible/visible right now.
function walkMedia(C, t, ok, cb, depth = 0){
  for (const L of C.layers){
    const act = ok && !L.hidden && t >= L.in && t < L.out;
    if (L.type === 'video' || L.type === 'audio') cb(L, t, act);
    else if (L.type === 'comp' && depth < 4){ const S = compById(L.style.compId); if (S && S !== C) walkMedia(S, t - start(L), act, cb, depth + 1); }
  }
}
function syncMedia(play){
  const seen = new Set();
  walkMedia(P, time, true, (L, t, active) => {
    if (seen.has(L.id) && !active) return; seen.add(L.id);
    const el = elFor(L); if (!el) return;
    const mt = t - start(L);
    const vol = clamp((L.style.volume ?? 100) / 100, 0, 1);
    if (el._gain) el._gain.gain.value = vol; else el.volume = vol;
    if (play && active){
      if (el.paused){ el.currentTime = mt; el.play().catch(() => {}); }
      else if (Math.abs(el.currentTime - mt) > .25) el.currentTime = mt;
    } else {
      if (!el.paused) el.pause();
      if (!play && active && Math.abs(el.currentTime - mt) > .03) el.currentTime = Math.max(0, mt);
    }
  });
  // media of comps that are no longer reachable from here
  for (const id in els) if (!seen.has(id) && !els[id].paused) els[id].pause();
}

/* ---------------- Text layout ---------------- */
const mctx = document.createElement('canvas').getContext('2d');
const layoutCache = new Map();
const fontStr = st => `${st.weight} ${st.size}px ${st.font}`;
function layoutText(st, tracking){
  const key = fontStr(st) + '|' + tracking + '|' + st.lineH + '|' + st.align + '|' + st.text;
  let lay = layoutCache.get(key); if (lay) return lay;
  if (layoutCache.size > 300) layoutCache.clear();
  mctx.font = fontStr(st);
  const lines = st.text.split('\n').map(ln => {
    const chars = []; let x = 0;
    for (let i = 0; i < ln.length; i++){
      const pre = mctx.measureText(ln.slice(0, i)).width + i * tracking;
      chars.push({ch: ln[i], x: pre, w: mctx.measureText(ln[i]).width});
      x = pre + mctx.measureText(ln[i]).width;
    }
    return {text: ln, chars, w: Math.max(0, x)};
  });
  const w = Math.max(20, ...lines.map(l => l.w)), lh = st.size * st.lineH, h = lines.length * lh;
  lines.forEach((l, i) => { l.x = st.align === 'left' ? -w/2 : st.align === 'right' ? w/2 - l.w : -l.w/2; l.y = -h/2 + lh * (i + .5); });
  // order keys for per-character animators
  let n = 0, word = 0; const all = [];
  for (const l of lines){ let prevSpace = true; for (const c of l.chars){ const sp = /\s/.test(c.ch); if (!sp && prevSpace) word++; prevSpace = sp; c.i = n++; c.word = word - 1; all.push(c); } }
  lay = {lines, w, h, n, words: word, all}; layoutCache.set(key, lay); return lay;
}

/* ---------------- Shape geometry ---------------- */
function shapePts(L){
  const st = L.style, pts = [];
  if (L.type === 'ellipse'){
    const N = 96; for (let i = 0; i < N; i++){ const a = -Math.PI/2 + i / N * Math.PI * 2; pts.push([Math.cos(a) * st.w/2, Math.sin(a) * st.h/2]); }
    return {pts, closed: true};
  }
  if (L.type === 'rect'){
    const w = st.w, h = st.h, r = clamp(st.radius, 0, Math.min(w, h) / 2);
    const corner = (cx, cy, a0) => { if (!r) { pts.push([cx + (a0 === 0 || a0 === 270 ? 0 : 0), cy]); return; } for (let i = 0; i <= 8; i++){ const a = (a0 + i * 90 / 8) * Math.PI / 180; pts.push([cx + Math.cos(a) * r, cy + Math.sin(a) * r]); } };
    pts.push([0, -h/2]);
    if (r){ corner(w/2 - r, -h/2 + r, 270); corner(w/2 - r, h/2 - r, 0); corner(-w/2 + r, h/2 - r, 90); corner(-w/2 + r, -h/2 + r, 180); }
    else pts.push([w/2, -h/2], [w/2, h/2], [-w/2, h/2], [-w/2, -h/2]);
    return {pts, closed: true};
  }
  // path
  const P0 = st.points || [];
  if (!st.smooth || P0.length < 3) return {pts: P0.map(p => [p[0], p[1]]), closed: st.closed};
  const n = P0.length, get = i => st.closed ? P0[(i + n) % n] : P0[clamp(i, 0, n - 1)];
  const segs = st.closed ? n : n - 1;
  for (let i = 0; i < segs; i++){
    const p0 = get(i - 1), p1 = get(i), p2 = get(i + 1), p3 = get(i + 2);
    for (let s = 0; s < 12; s++){
      const t = s / 12, t2 = t * t, t3 = t2 * t;
      pts.push([0, 1].map(d => .5 * ((2*p1[d]) + (-p0[d] + p2[d]) * t + (2*p0[d] - 5*p1[d] + 4*p2[d] - p3[d]) * t2 + (-p0[d] + 3*p1[d] - 3*p2[d] + p3[d]) * t3)));
    }
  }
  if (!st.closed) pts.push(P0[n - 1].slice());
  return {pts, closed: st.closed};
}
function trimPts(pts, closed, s, e){
  if (s <= 0 && e >= 100) return pts;
  const ring = closed ? pts.concat([pts[0]]) : pts, cum = [0];
  for (let i = 1; i < ring.length; i++) cum.push(cum[i-1] + Math.hypot(ring[i][0] - ring[i-1][0], ring[i][1] - ring[i-1][1]));
  const total = cum[cum.length - 1]; if (total <= 0) return [];
  const a = Math.min(s, e) / 100 * total, b = Math.max(s, e) / 100 * total, out = [];
  const at = d => { let i = 1; while (i < cum.length - 1 && cum[i] < d) i++; const f = (d - cum[i-1]) / ((cum[i] - cum[i-1]) || 1); return [lerp(ring[i-1][0], ring[i][0], f), lerp(ring[i-1][1], ring[i][1], f)]; };
  out.push(at(a)); for (let i = 0; i < ring.length; i++) if (cum[i] > a && cum[i] < b) out.push(ring[i]); out.push(at(b));
  return out;
}
function bounds(L){
  const st = L.style;
  if (L.type === 'text'){ const lay = layoutText(st, rawOrVal(L, 'tracking')); const p = st.bgOn ? st.bgPad : 0; return {x: -lay.w/2 - p, y: -lay.h/2 - p, w: lay.w + 2*p, h: lay.h + 2*p}; }
  if (L.type === 'rect' || L.type === 'ellipse') return {x: -st.w/2, y: -st.h/2, w: st.w, h: st.h};
  if (L.type === 'path'){
    const p = st.points || []; if (!p.length) return {x: -50, y: -50, w: 100, h: 100};
    const xs = p.map(q => q[0]), ys = p.map(q => q[1]), x0 = Math.min(...xs), y0 = Math.min(...ys);
    return {x: x0, y: y0, w: Math.max(...xs) - x0 || 1, h: Math.max(...ys) - y0 || 1};
  }
  if (L.type === 'null') return {x: -60, y: -60, w: 120, h: 120};
  if (L.type === 'adjust') return {x: -P.w/2, y: -P.h/2, w: P.w, h: P.h};
  if (L.type === 'comp'){ const C = compById(st.compId); const w = C ? C.w : 600, h = C ? C.h : 600; return {x: -w/2, y: -h/2, w, h}; }
  const m = media[st.mediaId]; const w = m ? m.w : 600, h = m ? m.h : 600;
  return {x: -w/2, y: -h/2, w, h};
}
const rawOrVal = (L, k) => val(L, k);

/* ---------------- Drawing ---------------- */
function rrect(c, x, y, w, h, r){
  r = Math.max(0, Math.min(r, w/2, h/2));
  c.beginPath(); c.moveTo(x + r, y); c.arcTo(x + w, y, x + w, y + h, r); c.arcTo(x + w, y + h, x, y + h, r);
  c.arcTo(x, y + h, x, y, r); c.arcTo(x, y, x + w, y, r); c.closePath();
}
function polyPath(c, pts, close){ c.beginPath(); pts.forEach((p, i) => i ? c.lineTo(p[0], p[1]) : c.moveTo(p[0], p[1])); if (close) c.closePath(); }
function paintFill(c, L, b){
  const st = L.style;
  if (st.fill2){ const g = c.createLinearGradient(0, b.y, 0, b.y + b.h); g.addColorStop(0, st.fill); g.addColorStop(1, st.fill2); return g; }
  return st.fill;
}
function drawContent(c, L, t){
  const st = L.style;
  if (L.type === 'text'){
    const tr = val(L, 'tracking', t), lay = layoutText(st, tr);
    c.font = fontStr(st); c.textBaseline = 'middle'; c.textAlign = 'left';
    if (st.bgOn){
      c.save(); c.shadowColor = 'transparent'; c.fillStyle = st.bgColor;
      rrect(c, -lay.w/2 - st.bgPad, -lay.h/2 - st.bgPad, lay.w + 2*st.bgPad, lay.h + 2*st.bgPad, st.bgRadius); c.fill(); c.restore();
    }
    const show = Math.round(clamp(val(L, 'reveal', t), 0, 100) / 100 * lay.n);
    const A = st.anim && st.anim.on ? st.anim : null;
    const plain = !A && show >= lay.n && Math.abs(tr) < .01;
    const stroke = st.strokeW > 0;
    if (stroke){ c.lineWidth = st.strokeW; c.strokeStyle = st.stroke; c.lineJoin = 'round'; }
    c.fillStyle = st.color;
    if (plain){
      for (const l of lay.lines){ if (stroke) c.strokeText(l.text, l.x, l.y); c.fillText(l.text, l.x, l.y); }
      return;
    }
    let prog = 1, N = 1, spread = 1;
    if (A){ prog = clamp(val(L, 'tAnim', t), 0, 100) / 100; spread = Math.max(.01, A.spread); N = A.order === 'words' ? lay.words : lay.n; }
    const baseA = c.globalAlpha;
    for (const l of lay.lines) for (const ch of l.chars){
      if (ch.i >= show) continue;
      if (!A){ if (stroke) c.strokeText(ch.ch, l.x + ch.x, l.y); c.fillText(ch.ch, l.x + ch.x, l.y); continue; }
      let idx = A.order === 'words' ? ch.word : ch.i;
      if (A.order === 'rtl') idx = N - 1 - idx;
      if (A.order === 'center') idx = Math.abs(idx - (N - 1) / 2) * 2;
      if (A.order === 'random') idx = (noise1(ch.i * 3.7 + 11) * .5 + .5) * N;
      const raw = clamp((prog * (N + spread) - idx) / spread, 0, 1), a = 1 - Math.pow(1 - raw, 3), k = 1 - a;
      const op = 1 - k * (1 - A.opacity / 100); if (op <= 0.001) continue;
      const sc = lerp(A.scale / 100, 1, a);
      c.save(); c.globalAlpha = baseA * op;
      c.translate(l.x + ch.x + ch.w / 2 + k * A.x, l.y + k * A.y); c.rotate(k * A.rot * Math.PI / 180); c.scale(sc || 1e-4, sc || 1e-4);
      if (stroke) c.strokeText(ch.ch, -ch.w / 2, 0); c.fillText(ch.ch, -ch.w / 2, 0);
      c.restore();
    }
    return;
  }
  if (L.type === 'rect' || L.type === 'ellipse' || L.type === 'path'){
    const {pts, closed} = shapePts(L); if (pts.length < 2) return;
    const ts = val(L, 'trimStart', t), te = val(L, 'trimEnd', t), trimmed = ts > 0 || te < 100;
    const tp = trimmed ? trimPts(pts, closed, ts, te) : pts;
    if (tp.length < 2) return;
    const b = bounds(L);
    if (st.fillOn){ polyPath(c, tp, true); c.fillStyle = paintFill(c, L, b); c.fill(); }
    if (st.strokeW > 0){
      polyPath(c, tp, closed && !trimmed);
      c.lineWidth = st.strokeW; c.strokeStyle = st.stroke; c.lineCap = st.cap || 'round'; c.lineJoin = 'round';
      if (st.dash > 0) c.setLineDash([st.dash, st.dash * .8]);
      if (st.fillOn) c.shadowColor = 'transparent';
      c.stroke(); c.setLineDash([]);
    }
    return;
  }
  if (L.type === 'comp'){
    const C = compById(st.compId), b = bounds(L);
    if (!C || compDepth >= 4 || C === P){ c.fillStyle = '#331'; c.fillRect(b.x, b.y, b.w, b.h); return; }
    const off = takeOff(Math.max(1, Math.round(C.w * Q)), Math.max(1, Math.round(C.h * Q)));
    const keep = P; compDepth++; P = C;
    try { renderComp(off.getContext('2d'), t - start(L), Math.min(curMB, 3), true); }
    finally { P = keep; compDepth--; }
    if (st.radius > 0){ rrect(c, b.x, b.y, b.w, b.h, st.radius); c.clip(); }
    c.drawImage(off, b.x, b.y, b.w, b.h); giveOff(off);
    return;
  }
  if (L.type === 'image' || L.type === 'video'){
    const m = media[st.mediaId], b = bounds(L);
    let src = null;
    if (m && m.kind === 'image') src = m.img;
    if (m && m.kind === 'video'){ const el = elFor(L); if (el && el.readyState >= 2) src = el; }
    if (st.radius > 0){ rrect(c, b.x, b.y, b.w, b.h, st.radius); c.clip(); }
    if (src) c.drawImage(src, b.x, b.y, b.w, b.h);
    else if (!m){ c.fillStyle = '#333'; c.fillRect(b.x, b.y, b.w, b.h); c.fillStyle = '#aaa'; c.font = '48px system-ui'; c.textAlign = 'center'; c.fillText('Media missing', 0, 0); }
  }
}
function filterStr(L, t){
  const f = [], fx = L.fx || [];
  if (fx.includes('blur')){ const b = val(L, 'blur', t); if (b > 0) f.push(`blur(${(b * Q).toFixed(2)}px)`); }
  if (fx.includes('color')) f.push(`brightness(${val(L,'bright',t)}%)`, `contrast(${val(L,'contrast',t)}%)`, `saturate(${val(L,'sat',t)}%)`, `hue-rotate(${val(L,'hue',t)}deg)`);
  if (fx.includes('bw')) f.push(`grayscale(${val(L,'gray',t)}%)`);
  return f.length ? f.join(' ') : 'none';
}
function hexA(hex, a){ const n = parseInt(hex.slice(1), 16); return `rgba(${n >> 16},${(n >> 8) & 255},${n & 255},${clamp(a, 0, 1)})`; }
// Draw one layer (no matte / motion blur) onto context c.
function drawLayer(c, L, t, alphaMul = 1, comp = null){
  const o = clamp(val(L, 'opacity', t) / 100, 0, 1) * alphaMul; if (o <= 0) return;
  const M = worldMatrix(L, t), fx = L.fx || [];
  c.save();
  c.globalAlpha = o; c.globalCompositeOperation = comp || L.blend || 'source-over';
  const fs = filterStr(L, t); if (fs !== 'none') c.filter = fs;
  c.setTransform(new DOMMatrix([Q, 0, 0, Q, 0, 0]).multiply(M));
  const shadow = fx.includes('shadow'), glow = fx.includes('glow');
  const setShadow = kind => {
    if (kind === 'shadow'){ const d = val(L,'shDist',t) * Q, a = val(L,'shDir',t) * Math.PI / 180; c.shadowColor = hexA(L.fxc.shColor, val(L,'shOp',t) / 100); c.shadowBlur = val(L,'shSoft',t) * Q; c.shadowOffsetX = Math.sin(a) * d; c.shadowOffsetY = -Math.cos(a) * d; }
    else if (kind === 'glow'){ c.shadowColor = hexA(L.fxc.glowColor, val(L,'glowI',t) / 100); c.shadowBlur = val(L,'glowR',t) * Q; c.shadowOffsetX = c.shadowOffsetY = 0; }
    else { c.shadowColor = 'transparent'; }
  };
  if (shadow && glow){ setShadow('shadow'); drawContent(c, L, t); c.globalAlpha = o; setShadow('glow'); drawContent(c, L, t); }
  else { setShadow(shadow ? 'shadow' : glow ? 'glow' : null); drawContent(c, L, t); }
  c.restore();
}

/* offscreen pool, one list per size. TW/TH = size of the comp being rendered. */
const offPool = new Map();
let TW = 1, TH = 1, curMB = 1, compDepth = 0;
function takeOff(w = TW, h = TH){
  const key = w + 'x' + h, list = offPool.get(key);
  let o = list && list.pop();
  if (!o){ o = document.createElement('canvas'); o.width = w; o.height = h; }
  const c = o.getContext('2d'); c.setTransform(1,0,0,1,0,0); c.globalAlpha = 1; c.globalCompositeOperation = 'source-over'; c.filter = 'none'; c.shadowColor = 'transparent'; c.clearRect(0, 0, o.width, o.height); return o;
}
function giveOff(o){
  const key = o.width + 'x' + o.height; let list = offPool.get(key);
  if (!list){ if (offPool.size > 6) offPool.clear(); offPool.set(key, list = []); }
  if (list.length < 6) list.push(o);
}

/* Masks: closed shapes in the layer's own coordinates. Add / subtract, with
   feather (blur), expansion (grow or shrink the edge) and opacity. */
function maskPath(c, m){ polyPath(c, m.pts, true); }
function applyMasks(oc, L, t){
  const M = new DOMMatrix([Q, 0, 0, Q, 0, 0]).multiply(worldMatrix(L, t));
  const fe = Math.max(0, val(L, 'maskFeather', t)), ex = val(L, 'maskExpand', t), op = clamp(val(L, 'maskOpacity', t) / 100, 0, 1);
  const sc = Math.sqrt(Math.abs(M.a * M.d - M.b * M.c)) || 1;
  const mk = takeOff(), mc = mk.getContext('2d'), tmp = takeOff(), tc2 = tmp.getContext('2d');
  L.masks.forEach((m, i) => {
    if (!m.pts || m.pts.length < 3) return;
    if (i === 0 && m.mode === 'sub'){ mc.fillStyle = '#fff'; mc.fillRect(0, 0, mk.width, mk.height); }
    tc2.setTransform(1,0,0,1,0,0); tc2.globalCompositeOperation = 'source-over'; tc2.clearRect(0, 0, tmp.width, tmp.height);
    tc2.setTransform(M); tc2.fillStyle = '#fff'; tc2.strokeStyle = '#fff'; tc2.lineJoin = 'round';
    maskPath(tc2, m); tc2.fill();
    if (ex){ tc2.lineWidth = Math.abs(ex) * 2; if (ex < 0) tc2.globalCompositeOperation = 'destination-out'; tc2.stroke(); }
    mc.save(); mc.globalCompositeOperation = m.mode === 'sub' ? 'destination-out' : 'source-over';
    if (fe > 0) mc.filter = `blur(${(fe * sc / 2).toFixed(2)}px)`;
    mc.drawImage(tmp, 0, 0); mc.restore();
  });
  oc.save(); oc.setTransform(1,0,0,1,0,0); oc.globalAlpha = op; oc.globalCompositeOperation = L.maskInv ? 'destination-out' : 'destination-in';
  oc.drawImage(mk, 0, 0); oc.restore();
  giveOff(mk); giveOff(tmp);
}

function isActive(L, t){ return !L.hidden && t >= L.in && t < L.out; }
function moving(L, t, dt){
  const a = worldMatrix(L, t), b = worldMatrix(L, t - dt);
  return Math.abs(a.a - b.a) + Math.abs(a.b - b.b) > 1e-4 || Math.abs(a.e - b.e) + Math.abs(a.f - b.f) > .3 || Math.abs(val(L,'opacity',t) - val(L,'opacity',t-dt)) > .5;
}
function renderLayer(c, L, t, i, mbSamples){
  const matteL = L.matte && L.matte !== 'none' ? P.layers[i - 1] : null;
  const shutter = (P.shutter || 180) / 360 / P.fps;
  const mb = mbSamples > 1 && P.motionBlur && L.mb && moving(L, t, shutter);
  const fill = (L.fx || []).includes('fill'), masked = canMask(L);
  if (!matteL && !mb && !fill && !masked){ drawLayer(c, L, t); return; }
  if (matteL && !isActive(matteL, t) && L.matte === 'alpha') return;
  const off = takeOff(), oc = off.getContext('2d');
  if (mb){ for (let s = 0; s < mbSamples; s++) drawLayer(oc, L, t - shutter * s / (mbSamples - 1), 1 / mbSamples, 'lighter'); }
  else drawLayer(oc, L, t, 1, 'source-over');
  if (fill){ oc.save(); oc.globalCompositeOperation = 'source-atop'; oc.globalAlpha = val(L,'fillAmt',t) / 100; oc.fillStyle = L.fxc.fillColor; oc.fillRect(0, 0, off.width, off.height); oc.restore(); }
  if (masked) applyMasks(oc, L, t);
  if (matteL && isActive(matteL, t)){
    const mo = takeOff(); drawLayer(mo.getContext('2d'), matteL, t, 1, 'source-over');
    oc.globalCompositeOperation = L.matte === 'alphaInv' ? 'destination-out' : 'destination-in'; oc.drawImage(mo, 0, 0); oc.globalCompositeOperation = 'source-over';
    giveOff(mo);
  }
  c.save(); c.setTransform(1,0,0,1,0,0); c.globalCompositeOperation = L.blend || 'source-over'; c.drawImage(off, 0, 0); c.restore();
  giveOff(off);
}
function renderAdjust(c, L, t){
  const fs = filterStr(L, t); const o = clamp(val(L, 'opacity', t) / 100, 0, 1);
  if (o <= 0) return;
  const off = takeOff(); off.getContext('2d').drawImage(c.canvas, 0, 0);
  c.save(); c.setTransform(1,0,0,1,0,0); c.globalAlpha = o; c.globalCompositeOperation = L.blend || 'source-over'; c.filter = fs;
  const fx = L.fx || [];
  if (fx.includes('glow')){ c.shadowColor = hexA(L.fxc.glowColor, val(L,'glowI',t) / 100); c.shadowBlur = val(L,'glowR',t) * Q; }
  c.drawImage(off, 0, 0); c.restore();
  if (fx.includes('fill')){ c.save(); c.setTransform(1,0,0,1,0,0); c.globalCompositeOperation = 'color'; c.globalAlpha = o * val(L,'fillAmt',t) / 100; c.fillStyle = L.fxc.fillColor; c.fillRect(0, 0, c.canvas.width, c.canvas.height); c.restore(); }
  giveOff(off);
}
// Render comp P at time t into context c. Nested comps render transparent.
function renderComp(c, t, mbSamples, nested = false){
  const kTW = TW, kTH = TH, kMB = curMB;
  TW = c.canvas.width; TH = c.canvas.height; curMB = mbSamples;
  try { renderLayers(c, t, mbSamples, nested); }
  finally { TW = kTW; TH = kTH; curMB = kMB; }
}
function renderLayers(c, t, mbSamples, nested){
  c.setTransform(1,0,0,1,0,0); c.globalAlpha = 1; c.globalCompositeOperation = 'source-over'; c.filter = 'none';
  if (nested) c.clearRect(0, 0, c.canvas.width, c.canvas.height);
  else { c.fillStyle = P.bg; c.fillRect(0, 0, c.canvas.width, c.canvas.height); }
  const matteSrc = new Set(); P.layers.forEach((L, i) => { if (L.matte && L.matte !== 'none' && P.layers[i-1]) matteSrc.add(P.layers[i-1].id); });
  const solo = P.layers.some(L => L.solo);
  for (let i = P.layers.length - 1; i >= 0; i--){
    const L = P.layers[i];
    if (L.type === 'audio' || L.type === 'null' || !isActive(L, t) || matteSrc.has(L.id)) continue;
    if (solo && !L.solo) continue;
    if (L.type === 'adjust') renderAdjust(c, L, t); else renderLayer(c, L, t, i, mbSamples);
  }
}
