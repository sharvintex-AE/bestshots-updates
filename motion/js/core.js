'use strict';
/* =====================================================================
   BestShots Motion — core: helpers, data model, keyframes, easing,
   expressions. Loaded first; everything here is a global.
   ===================================================================== */
const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const uid = () => Math.random().toString(36).slice(2, 10);
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const lerp = (a, b, t) => a + (b - a) * t;
const esc = s => String(s).replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const hashStr = s => { let h = 2166136261; for (const c of s) { h ^= c.charCodeAt(0); h = Math.imul(h, 16777619); } return (h >>> 0) / 4294967295 * 1000; };
function tc(t, fps){
  const f = Math.round(t * fps), fr = f % fps, s = Math.floor(f / fps);
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}:${String(fr).padStart(2, '0')}`;
}

/* ---------------- Properties ---------------- */
// grp "fx:<id>" props only exist while that effect is on the layer.
const PROPS = {
  x:         {label:'Position X',  grp:'Transform', step:1},
  y:         {label:'Position Y',  grp:'Transform', step:1},
  scale:     {label:'Scale',       grp:'Transform', step:1, u:'%', r:[0, 400]},
  rotation:  {label:'Rotation',    grp:'Transform', step:1, u:'°', r:[-360, 360]},
  opacity:   {label:'Opacity',     grp:'Transform', step:1, u:'%', min:0, max:100},
  ax:        {label:'Anchor X',    grp:'Transform', step:1},
  ay:        {label:'Anchor Y',    grp:'Transform', step:1},
  tracking:  {label:'Tracking',    grp:'Text', step:1, r:[-20, 100], only:['text']},
  reveal:    {label:'Reveal',      grp:'Text', step:1, u:'%', min:0, max:100, only:['text']},
  tAnim:     {label:'Animator',    grp:'Text', step:1, u:'%', min:0, max:100, only:['text'], need:'anim'},
  trimStart: {label:'Trim start',  grp:'Shape', step:1, u:'%', min:0, max:100, only:['rect','ellipse','path']},
  trimEnd:   {label:'Trim end',    grp:'Shape', step:1, u:'%', min:0, max:100, only:['rect','ellipse','path']},
  blur:      {label:'Blurriness',  grp:'fx:blur', step:.5, min:0, r:[0, 80]},
  bright:    {label:'Brightness',  grp:'fx:color', step:1, u:'%', min:0, r:[0, 300]},
  contrast:  {label:'Contrast',    grp:'fx:color', step:1, u:'%', min:0, r:[0, 300]},
  sat:       {label:'Saturation',  grp:'fx:color', step:1, u:'%', min:0, r:[0, 300]},
  hue:       {label:'Hue',         grp:'fx:color', step:1, u:'°', r:[-180, 180]},
  gray:      {label:'Amount',      grp:'fx:bw', step:1, u:'%', min:0, max:100},
  glowR:     {label:'Radius',      grp:'fx:glow', step:1, min:0, r:[0, 200]},
  glowI:     {label:'Intensity',   grp:'fx:glow', step:1, u:'%', min:0, max:100},
  shDist:    {label:'Distance',    grp:'fx:shadow', step:1, min:0, r:[0, 200]},
  shDir:     {label:'Direction',   grp:'fx:shadow', step:1, u:'°', r:[0, 360]},
  shSoft:    {label:'Softness',    grp:'fx:shadow', step:1, min:0, r:[0, 150]},
  shOp:      {label:'Opacity',     grp:'fx:shadow', step:1, u:'%', min:0, max:100},
  fillAmt:   {label:'Amount',      grp:'fx:fill', step:1, u:'%', min:0, max:100},
  maskFeather:{label:'Feather',    grp:'Mask', step:1, min:0, r:[0, 200]},
  maskExpand:{label:'Expansion',   grp:'Mask', step:1, r:[-300, 300]},
  maskOpacity:{label:'Mask opacity', grp:'Mask', step:1, u:'%', min:0, max:100},
};
const DEF = {ax:0, ay:0, x:0, y:0, scale:100, rotation:0, opacity:100, tracking:0, reveal:100, tAnim:100,
  trimStart:0, trimEnd:100, blur:10, bright:100, contrast:100, sat:100, hue:0, gray:100,
  glowR:40, glowI:80, shDist:20, shDir:135, shSoft:25, shOp:60, fillAmt:100, maskFeather:0, maskExpand:0, maskOpacity:100};
const FX = {
  blur:   {name:'Gaussian Blur'},
  color:  {name:'Color Correction'},
  bw:     {name:'Black & White'},
  glow:   {name:'Glow', color:'glowColor'},
  shadow: {name:'Drop Shadow', color:'shColor'},
  fill:   {name:'Fill / Tint', color:'fillColor'},
};
const LABELS = ['#e2574c','#e8c547','#58c4dd','#e88ac0','#a48bff','#f0a46a','#7fd4a6','#5b8def','#9a9a9a'];
const TYPE_LABEL = {text:4, rect:2, ellipse:2, path:6, image:5, video:6, audio:3, null:0, adjust:8, comp:7};
const ICON = {text:'T', rect:'▭', ellipse:'◯', path:'✒', image:'▣', video:'▶', audio:'♪', null:'⌖', adjust:'◐', comp:'▤'};
const TYPE_NAME = {text:'Text', rect:'Rectangle', ellipse:'Ellipse', path:'Shape', image:'Image', video:'Video', audio:'Audio', null:'Null', adjust:'Adjustment', comp:'Comp'};
const FONTS = ['system-ui, sans-serif','Impact, sans-serif','"Arial Black", Arial, sans-serif','Georgia, serif','"Times New Roman", serif','"Trebuchet MS", sans-serif','Verdana, sans-serif','"Courier New", monospace','"Brush Script MT", cursive'];
const BLENDS = {'source-over':'Normal','screen':'Screen','lighter':'Add','multiply':'Multiply','overlay':'Overlay','soft-light':'Soft Light','hard-light':'Hard Light','color-dodge':'Color Dodge','difference':'Difference','luminosity':'Luminosity'};

const maskable = L => !['audio','null','adjust'].includes(L.type);
const canMask = L => maskable(L) && !!(L.masks && L.masks.length);
function applies(L, k){
  const d = PROPS[k];
  if (L.type === 'audio') return false;
  if (L.type === 'null') return d.grp === 'Transform' && k !== 'opacity';
  if (L.type === 'adjust' && !(k === 'opacity' || d.grp.startsWith('fx:'))) return false;
  if (d.only && !d.only.includes(L.type)) return false;
  if (d.grp.startsWith('fx:') && !(L.fx || []).includes(d.grp.slice(3))) return false;
  if (d.need === 'anim' && !(L.style.anim && L.style.anim.on)) return false;
  if (d.grp === 'Mask' && !canMask(L)) return false;
  return true;
}

/* ---------------- Easing ---------------- */
// Cubic-bezier curves for a segment: [x1, y1, x2, y2] (A.o = x1,y1 ; B.i = x2,y2)
const CURVES = {
  linear:    {name:'Linear',          c:[.333,.333,.667,.667]},
  easyEase:  {name:'Easy Ease',       c:[.333,0,.667,1]},
  easeIn:    {name:'Ease In',         c:[.42,0,1,1]},
  easeOut:   {name:'Ease Out',        c:[0,0,.58,1]},
  smooth:    {name:'Smooth',          c:[.4,0,.2,1]},
  expoOut:   {name:'Expo Out',        c:[.16,1,.3,1]},
  expoIn:    {name:'Expo In',         c:[.7,0,.84,0]},
  expoInOut: {name:'Expo In-Out',     c:[.87,0,.13,1]},
  snap:      {name:'Snap',            c:[.9,0,.1,1]},
  circOut:   {name:'Circ Out',        c:[0,.55,.45,1]},
  backOut:   {name:'Overshoot',       c:[.34,1.56,.64,1]},
  backIn:    {name:'Anticipate',      c:[.36,0,.66,-.56]},
  backInOut: {name:'Back In-Out',     c:[.68,-.6,.32,1.6]},
};
const EASEFN = {
  bounce: t => { const n=7.5625, d=2.75; if (t<1/d) return n*t*t; if (t<2/d) return n*(t-=1.5/d)*t+.75; if (t<2.5/d) return n*(t-=2.25/d)*t+.9375; return n*(t-=2.625/d)*t+.984375; },
  elastic: t => t===0 ? 0 : t===1 ? 1 : Math.pow(2,-10*t)*Math.sin((t*10-.75)*(2*Math.PI/3))+1,
};
const cub = (p1, p2, s) => { const u = 1 - s; return 3*u*u*s*p1 + 3*u*s*s*p2 + s*s*s; };
function bez(x1, y1, x2, y2, x){
  if (x <= 0) return 0; if (x >= 1) return 1;
  x1 = clamp(x1, 0, 1); x2 = clamp(x2, 0, 1);
  let s = x;
  for (let i = 0; i < 8; i++){
    const cx = cub(x1, x2, s) - x;
    if (Math.abs(cx) < 1e-6) return cub(y1, y2, s);
    const d = 3*(1-s)*(1-s)*x1 + 6*(1-s)*s*(x2-x1) + 3*s*s*(1-x2);
    if (Math.abs(d) < 1e-6) break;
    s -= cx / d;
  }
  let lo = 0, hi = 1; s = x;
  for (let i = 0; i < 30; i++){ const cx = cub(x1, x2, s); if (Math.abs(cx - x) < 1e-6) break; if (cx < x) lo = s; else hi = s; s = (lo + hi) / 2; }
  return cub(y1, y2, s);
}

/* ---------------- Keyframes ---------------- */
let P = null;              // comp being edited (or rendered, while a nested comp draws)
let PROJ = null;           // {v:3, comps:[...], main}: every comp in the project
let time = 0;              // playhead (seconds)
const L_ = id => P.layers.find(l => l.id === id);
const compById = id => PROJ && PROJ.comps.find(c => c.id === id);
const start = L => L.in - (L.offset || 0);
const frameEps = () => .5 / P.fps;
const snapT = t => Math.round(t * P.fps) / P.fps;

function mkKf(t, v, curve){
  const C = (CURVES[curve] || CURVES[P.defEase] || CURVES.easyEase).c;
  return {id: uid(), t, v, o: [C[0], C[1]], i: [C[2], C[3]]};
}
function segVal(A, B, lt){
  const dt = (B.t - A.t) || 1e-9, p = clamp((lt - A.t) / dt, 0, 1);
  if (A.hold) return A.v;
  const e = A.fn && EASEFN[A.fn] ? EASEFN[A.fn](p) : bez(A.o[0], A.o[1], B.i[0], B.i[1], p);
  return A.v + (B.v - A.v) * e;
}
function rawVal(L, k, t){
  const a = L.kf[k];
  if (!a || !a.length) return L.props[k];
  const lt = t - start(L), n = a.length;
  if ((k === 'x' || k === 'y') && n > 2 && !L.linPath && sameTimes(L.kf.x, L.kf.y)) return spatial(L, lt)[k === 'x' ? 0 : 1];
  if (lt <= a[0].t) return a[0].v;
  if (lt >= a[n-1].t) return a[n-1].v;
  let lo = 0, hi = n - 1;
  while (hi - lo > 1){ const m = (lo + hi) >> 1; if (a[m].t <= lt) lo = m; else hi = m; }
  return segVal(a[lo], a[hi], lt);
}
/* Curved motion paths: when X and Y have keys at the same times, position moves
   along an auto-bezier curve through the keys. Timing comes from the X track's
   easing; the curve is walked by arc length so speed follows the easing. */
function sameTimes(a, b){
  if (!a || !b || a.length !== b.length) return false;
  for (let i = 0; i < a.length; i++) if (Math.abs(a[i].t - b[i].t) > 1e-4) return false;
  return true;
}
function bezPt(p0, c1, c2, p1, s){ const u = 1 - s; return [0, 1].map(d => u*u*u*p0[d] + 3*u*u*s*c1[d] + 3*u*s*s*c2[d] + s*s*s*p1[d]); }
function spatialSeg(L, i){
  const ax = L.kf.x, ay = L.kf.y, n = ax.length, pt = j => [ax[clamp(j, 0, n - 1)].v, ay[clamp(j, 0, n - 1)].v];
  const p0 = pt(i - 1), p1 = pt(i), p2 = pt(i + 1), p3 = pt(i + 2);
  const c1 = [p1[0] + (p2[0] - p0[0]) / 6, p1[1] + (p2[1] - p0[1]) / 6];
  const c2 = [p2[0] - (p3[0] - p1[0]) / 6, p2[1] - (p3[1] - p1[1]) / 6];
  const N = 24, cum = [0]; let prev = p1;
  for (let j = 1; j <= N; j++){ const q = bezPt(p1, c1, c2, p2, j / N); cum.push(cum[j-1] + Math.hypot(q[0] - prev[0], q[1] - prev[1])); prev = q; }
  return {p1, c1, c2, p2, cum, N};
}
function spatial(L, lt){
  const ax = L.kf.x, n = ax.length;
  if (lt <= ax[0].t) return [ax[0].v, L.kf.y[0].v];
  if (lt >= ax[n-1].t) return [ax[n-1].v, L.kf.y[n-1].v];
  let lo = 0, hi = n - 1;
  while (hi - lo > 1){ const m = (lo + hi) >> 1; if (ax[m].t <= lt) lo = m; else hi = m; }
  const A = ax[lo], B = ax[hi];
  if (A.hold) return [A.v, L.kf.y[lo].v];
  const p = clamp((lt - A.t) / ((B.t - A.t) || 1e-9), 0, 1);
  const e = A.fn && EASEFN[A.fn] ? EASEFN[A.fn](p) : bez(A.o[0], A.o[1], B.i[0], B.i[1], p);
  const S = spatialSeg(L, lo), total = S.cum[S.N];
  let s;
  if (total < 1e-6 || e <= 0 || e >= 1) s = e;   // overshoot curves extrapolate the curve
  else {
    const d = e * total; let j = 1; while (j < S.N && S.cum[j] < d) j++;
    s = (j - 1 + (d - S.cum[j-1]) / ((S.cum[j] - S.cum[j-1]) || 1)) / S.N;
  }
  return bezPt(S.p1, S.c1, S.c2, S.p2, s);
}
function kfIndex(L, k, t = time){
  const a = L.kf[k]; if (!a) return -1; const lt = t - start(L);
  return a.findIndex(f => Math.abs(f.t - lt) < frameEps());
}
function upsertKf(L, k, v, t = time, curve){
  const lt = snapT(t - start(L));
  const a = L.kf[k] || (L.kf[k] = []);
  const f = a.find(f => Math.abs(f.t - lt) < frameEps());
  if (f){ f.v = v; if (curve) setCurveOut(f, curve); return f; }
  const nf = mkKf(lt, v, curve); a.push(nf); a.sort((p, q) => p.t - q.t); return nf;
}
function setCurveOut(f, curve){ const C = CURVES[curve]; if (C){ f.o = [C.c[0], C.c[1]]; f.fn = null; f.hold = false; } else if (EASEFN[curve]){ f.fn = curve; f.hold = false; } else if (curve === 'hold'){ f.hold = true; } }
// Apply a named curve to the segment that starts at keyframe A
function applySeg(L, k, A, curve){
  const a = L.kf[k], i = a.indexOf(A), B = a[i+1];
  if (curve === 'hold'){ A.hold = true; return; }
  A.hold = false;
  if (EASEFN[curve]){ A.fn = curve; return; }
  A.fn = null; const C = CURVES[curve].c; A.o = [C[0], C[1]]; if (B) B.i = [C[2], C[3]];
}
// Add a list of [absTime, value, curveForFollowingSegment]
function kfs(L, k, list){
  const made = list.map(([t, v]) => upsertKf(L, k, v, t));
  list.forEach(([, , c], j) => applySeg(L, k, made[j], c || P.defEase || 'easyEase'));
}
function setVal(L, k, v){ if (L.kf[k] && L.kf[k].length) upsertKf(L, k, v); else L.props[k] = v; }
function allKfs(L){ const out = []; for (const k in L.kf) for (const f of L.kf[k]) out.push([k, f]); return out; }
function findKf(id){ for (const L of P.layers) for (const k in L.kf) { const f = L.kf[k].find(f => f.id === id); if (f) return {L, k, f}; } return null; }

/* ---------------- Expressions ---------------- */
const exprErr = {};
const exprFns = new Map();
function noise1(x){
  const i = Math.floor(x), f = x - i, h = n => { const s = Math.sin(n * 127.1 + 311.7) * 43758.5453; return s - Math.floor(s); };
  const u = f * f * (3 - 2 * f); return lerp(h(i), h(i + 1), u) * 2 - 1;
}
const EXPR_ARGS = ['time','value','wiggle','loopOut','loopIn','linear','ease','clamp','random','index','fps','thisLayer','thisComp','valueAtTime'];
function compileExpr(code){
  if (exprFns.has(code)) return exprFns.get(code);
  const make = body => { try { return new Function(...EXPR_ARGS, 'with(Math){' + body + '\n}'); } catch(e){ return null; } };
  let f = make('return (' + code + '\n)');
  if (!f){
    const m = code.trim().replace(/;\s*$/, ''), i = Math.max(m.lastIndexOf(';'), m.lastIndexOf('\n'));
    f = make(i < 0 ? 'return (' + m + ')' : m.slice(0, i + 1) + '\nreturn (' + m.slice(i + 1) + ')');
  }
  if (!f) f = make(code);
  exprFns.set(code, f); return f;
}
let exprDepth = 0;
function val(L, k, t = time){
  const v = rawVal(L, k, t), code = L.expr && L.expr[k];
  if (!code || exprDepth > 4) return v;
  const key = L.id + k, f = compileExpr(code);
  if (!f){ exprErr[key] = 'Syntax error'; return v; }
  const seed = hashStr(key), lt = t - start(L), a = L.kf[k];
  const wiggle = (freq = 1, amp = 10, oct = 1) => { let s = 0, w = 1, fq = freq, n = 0; for (let o = 0; o < oct; o++){ s += noise1(t * fq + seed + o * 17.3) * w; n += w; w *= .5; fq *= 2; } return v + amp * s / n; };
  const loop = (type, out) => {
    if (!a || a.length < 2) return v;
    const t0 = a[0].t, t1 = a[a.length-1].t, d = t1 - t0; if (d <= 0) return v;
    if (out ? lt <= t1 : lt >= t0) return v;
    const n = out ? Math.floor((lt - t0) / d) : Math.floor((t1 - lt) / d);
    let x = out ? (lt - t0) % d : d - ((t1 - lt) % d);
    if (type === 'pingpong' && n % 2 === 1) x = d - x;
    const r = rawVal(L, k, start(L) + t0 + x);
    return type === 'offset' ? r + (a[a.length-1].v - a[0].v) * n * (out ? 1 : -1) : r;
  };
  const lin = (x, a1, b1, c1, d1) => d1 === undefined ? lerp(b1 === undefined ? 0 : a1, b1 === undefined ? a1 : b1, clamp(x, 0, 1)) : lerp(c1, d1, clamp((x - a1) / ((b1 - a1) || 1), 0, 1));
  const eas = (x, a1, b1, c1, d1) => { const s = p => p * p * (3 - 2 * p); return d1 === undefined ? lin(s(clamp(x, 0, 1)), a1, b1) : lerp(c1, d1, s(clamp((x - a1) / ((b1 - a1) || 1), 0, 1))); };
  const rnd = (x, y) => { const r = noise1(Math.floor(t * P.fps) * 7.13 + seed) * .5 + .5; return y === undefined ? (x === undefined ? r : r * x) : lerp(x, y, r); };
  const vat = tt => rawVal(L, k, tt);
  try {
    exprDepth++;
    let r = f(t, v, wiggle, (ty = 'cycle') => loop(ty, true), (ty = 'cycle') => loop(ty, false), lin, eas, clamp, rnd,
      P.layers.indexOf(L) + 1, P.fps, {name: L.name, inPoint: L.in, outPoint: L.out}, {width: P.w, height: P.h, duration: P.dur}, vat);
    if (Array.isArray(r)) r = r[0];
    r = +r; if (!isFinite(r)) throw new Error('Result is not a number');
    delete exprErr[key]; return r;
  } catch(e){ exprErr[key] = e.message; return v; }
  finally { exprDepth--; }
}

/* ---------------- Transforms ---------------- */
function localMatrix(L, t){
  const m = new DOMMatrix(), s = val(L, 'scale', t) / 100;
  m.translateSelf(val(L, 'x', t), val(L, 'y', t));
  m.rotateSelf(val(L, 'rotation', t));
  m.scaleSelf(s || 1e-6, s || 1e-6);
  m.translateSelf(-val(L, 'ax', t), -val(L, 'ay', t));
  return m;
}
function parentMatrix(L, t, depth = 0){
  const p = L.parent && L_(L.parent);
  return p && depth < 16 ? worldMatrix(p, t, depth + 1) : new DOMMatrix();
}
function worldMatrix(L, t, depth = 0){ return parentMatrix(L, t, depth).multiply(localMatrix(L, t)); }
function wouldCycle(L, pid){ let p = L_(pid); for (let i = 0; p && i < 50; i++){ if (p.id === L.id) return true; p = p.parent && L_(p.parent); } return false; }

/* ---------------- Project model ---------------- */
function newProject(){
  return {v:2, id: uid(), name:'My Reel', w:1080, h:1920, dur:10, fps:30, bg:'#101018', layers:[],
    motionBlur:true, shutter:180, defEase:'easyEase', guides:false};
}
function makeLayer(type, o = {}){
  const L = {
    id: uid(), type, name: o.name || TYPE_NAME[type],
    in: o.in ?? (time < P.dur - .5 ? snapT(time) : 0), out: o.out ?? P.dur, offset: 0,
    hidden: false, solo: false, locked: false, mb: true, label: TYPE_LABEL[type], parent: null, matte: 'none', blend: 'source-over',
    props: {...DEF, x: P.w / 2, y: P.h / 2}, kf: {}, expr: {}, fx: [], fxc: {glowColor:'#a48bff', shColor:'#000000', fillColor:'#ffffff'}, style: {}
  };
  if (type === 'text') L.style = {text:'Your Text', font:FONTS[0], weight:800, size:130, color:'#ffffff', align:'center', lineH:1.15,
    stroke:'#000000', strokeW:0, bgOn:false, bgColor:'#7c5cff', bgPad:24, bgRadius:16,
    anim:{on:false, order:'ltr', spread:4, y:80, x:0, scale:100, rot:0, opacity:0}};
  if (type === 'rect' || type === 'ellipse') L.style = {w:600, h:600, radius: type === 'rect' ? 40 : 0, fillOn:true, fill:'#7c5cff', fill2:'', stroke:'#ffffff', strokeW:0, cap:'round', dash:0};
  if (type === 'path') L.style = {points:[], closed:false, smooth:true, fillOn:false, fill:'#7c5cff', fill2:'', stroke:'#ffffff', strokeW:12, cap:'round', dash:0};
  if (type === 'image' || type === 'video' || type === 'audio') L.style = {mediaId:o.mediaId, volume:100, radius:0};
  if (type === 'adjust'){ L.fx = ['color']; L.in = o.in ?? 0; }
  if (type === 'comp') L.style = {compId: o.compId};
  L.masks = []; L.maskInv = false;
  Object.assign(L.style, o.style || {});
  Object.assign(L.props, o.props || {});
  if (o.fx) L.fx = o.fx.slice();
  return L;
}
function newProj(comp){ return {v:3, comps:[comp], main: comp.id}; }
// A saved project: v3 wrapper {v:3, comps, main, active}, or one comp from v1/v2.
function loadProject(obj){
  const proj = obj && obj.v === 3 ? obj : newProj(migrate(obj));
  proj.comps.forEach(c => { c.id = c.id || uid(); c.layers.forEach(L => { L.masks = L.masks || []; L.maskInv = !!L.maskInv; }); });
  if (!proj.comps.some(c => c.id === proj.main)) proj.main = proj.comps[0].id;
  return proj;
}
// Bring projects saved by v1 up to date
function migrate(p){
  p.id = p.id || uid();
  if (p.v === 2) return p;
  const old = {linear:'linear', easeIn:'easeIn', easeOut:'expoOut', easeInOut:'easyEase', back:'backOut', elastic:'elastic', bounce:'bounce', hold:'hold'};
  p.v = 2; p.motionBlur = true; p.shutter = 180; p.defEase = 'easyEase'; p.guides = false;
  const keep = P; P = p;
  for (const L of p.layers){
    L.props = {...DEF, ...L.props}; L.expr = L.expr || {}; L.fx = L.fx || []; L.fxc = L.fxc || {glowColor:'#a48bff', shColor:'#000000', fillColor:'#ffffff'};
    Object.assign(L, {solo:false, locked:false, mb:true, label:TYPE_LABEL[L.type] ?? 4, parent:null, matte:'none'}, {...L, label: L.label ?? TYPE_LABEL[L.type]});
    const st = L.style;
    if (st.track){ L.props.tracking = st.track; delete st.track; }
    if (st.glowSize > 0){ L.fx.push('glow'); L.props.glowR = st.glowSize; L.props.glowI = 90; L.fxc.glowColor = st.glow; }
    delete st.glow; delete st.glowSize;
    if ((L.kf.blur && L.kf.blur.length) || L.props.blur > 0){ if (!L.fx.includes('blur')) L.fx.push('blur'); } else L.props.blur = DEF.blur;
    if (L.type === 'text'){ st.anim = st.anim || {on:false, order:'ltr', spread:4, y:80, x:0, scale:100, rot:0, opacity:0}; st.bgOn = false; st.bgColor = '#7c5cff'; st.bgPad = 24; st.bgRadius = 16; }
    if (L.type === 'rect' || L.type === 'ellipse'){ st.fillOn = true; st.cap = 'round'; st.dash = 0; }
    for (const k in L.kf){
      const a = L.kf[k];
      a.forEach(f => { f.id = uid(); f.o = [.333,.333]; f.i = [.667,.667]; });
      a.forEach((f, j) => { const c = old[f.ease] || 'easyEase'; delete f.ease; applySeg(L, k, f, c); });
    }
  }
  P = keep; return p;
}
