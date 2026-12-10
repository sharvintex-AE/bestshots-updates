'use strict';
/* =====================================================================
   BestShots Motion — editor UI: viewer + tools, timeline, graph editor,
   panels, presets, export, persistence.
   ===================================================================== */
let sel = null, tool = 'select', tab = 'add';
let pps = 80;                                   // timeline pixels per second
const view = {z: 1, px: 0, py: 0, fit: 1, q: 1};
const selK = new Set();                         // selected keyframe ids
const expanded = new Set();                     // twirled-open layer ids
const exprOpen = new Set();
let onlyAnim = false, graphMode = false, graphProp = null;
let history = [], future = [], lastSnap = '';
let clipK = null, userPresets = [];
const selL = () => sel && L_(sel);
const stage = $('#stage'), tlInner = $('#tlInner'), panel = $('#panel');
const round1 = v => Math.round(v * 10) / 10;
const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
const ang = (c, p) => Math.atan2(p.y - c.y, p.x - c.x);
const buzz = () => { try { navigator.vibrate && navigator.vibrate(6); } catch(e){} };
function toast(msg){ const t = $('#toast'); t.textContent = msg; t.classList.add('show'); clearTimeout(toast._t); toast._t = setTimeout(() => t.classList.remove('show'), 1700); }

/* ===================== Storage ===================== */
const idb = (() => {
  let dbp;
  const open = () => dbp || (dbp = new Promise((res, rej) => {
    const r = indexedDB.open('bestshots-motion', 1);
    r.onupgradeneeded = () => { r.result.createObjectStore('media'); r.result.createObjectStore('kv'); };
    r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error);
  }));
  const tx = async (s, mode, fn) => { const db = await open(); return new Promise((res, rej) => { const t = db.transaction(s, mode), q = fn(t.objectStore(s)); t.oncomplete = () => res(q && q.result); t.onerror = () => rej(t.error); }); };
  return { get: (s, k) => tx(s, 'readonly', o => o.get(k)).catch(() => null), set: (s, k, v) => tx(s, 'readwrite', o => o.put(v, k)).catch(() => null) };
})();
function setProj(proj, activeId){ PROJ = proj; P = compById(activeId) || compById(PROJ.main) || PROJ.comps[0]; }
const snap = () => JSON.stringify({...PROJ, active: P.id});
function commit(){
  const s = snap(); if (s === lastSnap) return;
  history.push(lastSnap); if (history.length > 100) history.shift();
  lastSnap = s; future = []; updateUndo(); save();
}
function updateUndo(){ $('#undo').disabled = !history.length; $('#redo').disabled = !future.length; }
function restore(s){ const o = JSON.parse(s), a = o.active; delete o.active; setProj(o, a); lastSnap = s; if (sel && !L_(sel)) sel = null; selK.clear(); layoutView(); renderAll(); syncMedia(false); save(); updateUndo(); }
$('#undo').onclick = () => { if (!history.length) return; future.push(lastSnap); restore(history.pop()); };
$('#redo').onclick = () => { if (!future.length) return; history.push(lastSnap); restore(future.pop()); };
let saveT;
function save(){ clearTimeout(saveT); saveT = setTimeout(() => idb.set('kv', 'project', snap()), 400); }

/* ===================== Viewer ===================== */
function layoutView(){
  const st = stage.getBoundingClientRect(), pad = 14;
  view.fit = Math.max(.01, Math.min((st.width - pad) / P.w, (st.height - pad) / P.h));
  const s = view.fit * view.z, w = P.w * s, h = P.h * s;
  cv.style.width = w + 'px'; cv.style.height = h + 'px';
  cv.style.left = (st.width / 2 - w / 2 + view.px) + 'px'; cv.style.top = (st.height / 2 - h / 2 + view.py) + 'px';
  $('#zoomLbl').textContent = (view.z === 1 && !view.px && !view.py) ? 'Fit' : Math.round(s * 100) + '%';
  $('#compName').textContent = P.name;
}
function zoomTo(z, sx, sy, cp){
  view.z = clamp(z, .1, 24);
  const st = stage.getBoundingClientRect(), s = view.fit * view.z, w = P.w * s, h = P.h * s;
  view.px = (sx - st.left - cp.x * s) - (st.width / 2 - w / 2);
  view.py = (sy - st.top - cp.y * s) - (st.height / 2 - h / 2);
  layoutView();
}
function ensureCanvasSize(){ const w = Math.max(1, Math.round(P.w * Q)), h = Math.max(1, Math.round(P.h * Q)); if (cv.width !== w || cv.height !== h){ cv.width = w; cv.height = h; } }
const pxC = () => P.w / (parseFloat(cv.style.width) || P.w);
function toComp(cx, cy){ const r = cv.getBoundingClientRect(); return {x: (cx - r.left) * P.w / r.width, y: (cy - r.top) * P.h / r.height}; }
let rq = false;
function requestRender(){ if (rq) return; rq = true; requestAnimationFrame(() => { rq = false; draw(); }); }
function draw(){
  if (!P) return;
  if (!exporting) Q = view.q;
  ensureCanvasSize();
  renderComp(ctx, time, P.motionBlur ? (playing ? 3 : 5) : 1);
  if (!exporting) drawOverlays();
  updateTimeUI();
  if (graphMode) drawGraph();
}
new ResizeObserver(() => { if (P){ layoutView(); requestRender(); } }).observe(stage);

/* ---------- overlays ---------- */
let pathDots = [], maskDots = [], handles = null, pen = {pts: []};
function drawOverlays(){
  const c = ctx, px = pxC();
  c.save(); c.setTransform(Q, 0, 0, Q, 0, 0); c.filter = 'none'; c.globalAlpha = 1; c.globalCompositeOperation = 'source-over'; c.shadowColor = 'transparent';
  const line = (x1, y1, x2, y2) => { c.beginPath(); c.moveTo(x1, y1); c.lineTo(x2, y2); c.stroke(); };
  if (P.guides){
    c.lineWidth = px; c.strokeStyle = '#ffffff60'; c.setLineDash([6*px, 6*px]);
    c.strokeRect(P.w*.05, P.h*.05, P.w*.9, P.h*.9); c.strokeRect(P.w*.1, P.h*.1, P.w*.8, P.h*.8); c.setLineDash([]);
    c.strokeStyle = '#ffffff30'; for (const f of [1/3, 2/3]){ line(P.w*f, 0, P.w*f, P.h); line(0, P.h*f, P.w, P.h*f); }
    c.strokeStyle = '#ff5c6c55'; line(P.w/2 - 20*px, P.h/2, P.w/2 + 20*px, P.h/2); line(P.w/2, P.h/2 - 20*px, P.w/2, P.h/2 + 20*px);
  }
  const corners = (L, M) => { const b = bounds(L); return [[b.x,b.y],[b.x+b.w,b.y],[b.x+b.w,b.y+b.h],[b.x,b.y+b.h]].map(([x, y]) => M.transformPoint({x, y})); };
  const poly = pts => { c.beginPath(); pts.forEach((p, i) => i ? c.lineTo(p.x, p.y) : c.moveTo(p.x, p.y)); c.closePath(); };
  for (const L of P.layers) if (L.type === 'null' && isActive(L, time)){
    c.strokeStyle = L.id === sel ? '#ff8a80' : '#e2574c99'; c.lineWidth = 1.5 * px; poly(corners(L, worldMatrix(L, time))); c.stroke();
  }
  pathDots = []; maskDots = []; handles = null;
  const L = selL();
  if (L && L.type !== 'audio' && L.type !== 'adjust' && isActive(L, time)){
    const M = worldMatrix(L, time);
    (L.masks || []).forEach((m, mi) => {
      const pts = m.pts.map(q => M.transformPoint({x: q[0], y: q[1]}));
      c.strokeStyle = '#ffc940'; c.lineWidth = 1.5 * px; if (m.mode === 'sub') c.setLineDash([6*px, 4*px]);
      poly(pts); c.stroke(); c.setLineDash([]);
      if (pts.length <= 24 && !L.locked) pts.forEach((q, pi) => { c.fillStyle = '#ffc940'; c.fillRect(q.x - 5*px, q.y - 5*px, 10*px, 10*px); maskDots.push({mi, pi, x: q.x, y: q.y}); });
    });
    // motion path
    const xs = L.kf.x || [], ys = L.kf.y || [];
    if (xs.length > 1 || ys.length > 1){
      const ts = [...xs, ...ys].map(f => f.t + start(L)), t0 = Math.min(...ts), t1 = Math.max(...ts);
      c.beginPath(); let first = true;
      for (let t = t0; t <= t1 + 1e-6; t += 1 / P.fps){ const pt = parentMatrix(L, t).transformPoint({x: val(L, 'x', t), y: val(L, 'y', t)}); first ? c.moveTo(pt.x, pt.y) : c.lineTo(pt.x, pt.y); first = false; }
      c.strokeStyle = '#a48bffcc'; c.lineWidth = 2 * px; c.setLineDash([5*px, 4*px]); c.stroke(); c.setLineDash([]);
      for (const t of [...new Set(ts.map(t => +t.toFixed(4)))]){
        const pt = parentMatrix(L, t).transformPoint({x: val(L, 'x', t), y: val(L, 'y', t)});
        c.fillStyle = Math.abs(t - time) < frameEps() ? '#ffc940' : '#fff'; c.fillRect(pt.x - 5*px, pt.y - 5*px, 10*px, 10*px);
        c.strokeStyle = '#000'; c.lineWidth = px; c.strokeRect(pt.x - 5*px, pt.y - 5*px, 10*px, 10*px);
        pathDots.push({t, x: pt.x, y: pt.y});
      }
    }
    if (L.type !== 'null'){
      const cs = corners(L, M);
      c.strokeStyle = L.locked ? '#888' : '#a48bff'; c.lineWidth = 1.5 * px; poly(cs); c.stroke();
      if (!L.locked){
        c.fillStyle = '#fff'; c.strokeStyle = '#4b2fd6';
        for (const q of cs){ c.fillRect(q.x - 6*px, q.y - 6*px, 12*px, 12*px); c.strokeRect(q.x - 6*px, q.y - 6*px, 12*px, 12*px); }
        const tm = {x: (cs[0].x + cs[1].x) / 2, y: (cs[0].y + cs[1].y) / 2}, cm = {x: (cs[0].x + cs[2].x) / 2, y: (cs[0].y + cs[2].y) / 2};
        let nx = tm.x - cm.x, ny = tm.y - cm.y; const nl = Math.hypot(nx, ny) || 1; nx /= nl; ny /= nl; if (nl < 1){ nx = 0; ny = -1; }
        const rh = {x: tm.x + nx * 34 * px, y: tm.y + ny * 34 * px};
        c.strokeStyle = '#a48bff'; line(tm.x, tm.y, rh.x, rh.y);
        c.beginPath(); c.arc(rh.x, rh.y, 7 * px, 0, Math.PI * 2); c.fillStyle = '#a48bff'; c.fill(); c.strokeStyle = '#fff'; c.stroke();
        handles = {corners: cs, rot: rh};
      }
    }
    const ap = M.transformPoint({x: val(L, 'ax'), y: val(L, 'ay')});
    c.strokeStyle = '#fff'; c.lineWidth = 1.5 * px;
    c.beginPath(); c.arc(ap.x, ap.y, 7 * px, 0, Math.PI * 2); c.stroke();
    line(ap.x - 13*px, ap.y, ap.x + 13*px, ap.y); line(ap.x, ap.y - 13*px, ap.x, ap.y + 13*px);
    if (handles) handles.anchor = ap; else handles = {anchor: ap, corners: [], rot: null};
  }
  // tool previews
  if (pen.pts.length){
    c.strokeStyle = '#ffc940'; c.lineWidth = 2 * px; c.beginPath(); pen.pts.forEach((p, i) => i ? c.lineTo(p[0], p[1]) : c.moveTo(p[0], p[1])); c.stroke();
    pen.pts.forEach((p, i) => { c.fillStyle = i ? '#fff' : '#ffc940'; c.fillRect(p[0] - 6*px, p[1] - 6*px, 12*px, 12*px); });
  }
  if (G && G.type === 'box'){
    const x = Math.min(G.p0.x, G.p1.x), y = Math.min(G.p0.y, G.p1.y), w = Math.abs(G.p1.x - G.p0.x), h = Math.abs(G.p1.y - G.p0.y);
    c.strokeStyle = '#ffc940'; c.lineWidth = 2 * px; c.setLineDash([6*px, 4*px]);
    if (G.kind === 'ellipse'){ c.beginPath(); c.ellipse(x + w/2, y + h/2, w/2, h/2, 0, 0, Math.PI * 2); c.stroke(); } else c.strokeRect(x, y, w, h);
    c.setLineDash([]);
  }
  if (G && G.type === 'brush' && G.pts.length > 1){ c.strokeStyle = '#fff'; c.lineWidth = 10; c.lineCap = 'round'; c.lineJoin = 'round'; c.beginPath(); G.pts.forEach((p, i) => i ? c.lineTo(p[0], p[1]) : c.moveTo(p[0], p[1])); c.stroke(); }
  c.restore();
}

/* ---------- hit testing ---------- */
function hits(L, p){
  if (L.type === 'audio' || L.type === 'adjust' || L.hidden || L.locked || !isActive(L, time)) return false;
  const M = worldMatrix(L, time), det = M.a * M.d - M.b * M.c; if (Math.abs(det) < 1e-9) return false;
  const q = M.inverse().transformPoint(p), b = bounds(L), pad = 14 * pxC() / Math.sqrt(Math.abs(det));
  return q.x >= b.x - pad && q.x <= b.x + b.w + pad && q.y >= b.y - pad && q.y <= b.y + b.h + pad;
}
function hitTest(p){
  const S = selL(); if (S && hits(S, p)) return S;
  const solo = P.layers.some(l => l.solo);
  return P.layers.find(L => (!solo || L.solo) && hits(L, p)) || null;
}

/* ---------- tools & gestures ---------- */
function setTool(t){
  if (tool === 'pen' && t !== 'pen' && pen.pts.length) finishPen(false);
  tool = t; $$('#tools button').forEach(b => b.classList.toggle('on', b.dataset.tool === t));
  $('#penBar').hidden = t !== 'pen';
  stage.style.cursor = {hand:'grab', pen:'crosshair', brush:'crosshair', rect:'crosshair', ellipse:'crosshair', text:'text', anchor:'move'}[t] || 'default';
  const tips = {pen:'Tap to add points. Tap the first point to close.', brush:'Draw with your finger.', rect:'Drag to draw a rectangle.', ellipse:'Drag to draw an ellipse.', text:'Tap where the text goes.', anchor:'Drag to move the anchor point.', hand:'Drag to pan, pinch to zoom.'};
  const MT = ['rect','ellipse','pen'].includes(t) && maskTarget();
  if (MT) toast(`Draws a mask on "${MT.name}". Deselect it to draw a new shape.`); else if (tips[t]) toast(tips[t]);
  if (t === 'pen') $('#penInfo').textContent = 'Tap to add points';
}
$$('#tools button').forEach(b => b.onclick = () => setTool(b.dataset.tool));
const ptrs = new Map(); let G = null, lastTap = {id: null, t: 0}, spaceHeld = false;
stage.addEventListener('pointerdown', e => {
  if (e.target.closest('#tools,#viewCtl,#penBar')) return;
  stage.setPointerCapture(e.pointerId);
  ptrs.set(e.pointerId, {x: e.clientX, y: e.clientY});
  if (playing) pause();
  if (ptrs.size === 2){
    const [a, b] = [...ptrs.values()], L = selL();
    if (G && G.type === 'move' && L && !L.locked){
      const pa = toComp(a.x, a.y), pb = toComp(b.x, b.y);
      G = {type:'pinch', L, d0: dist(pa, pb) || 1, a0: ang(pa, pb), s0: val(L, 'scale'), r0: val(L, 'rotation')};
    } else {
      const mid = {x: (a.x + b.x) / 2, y: (a.y + b.y) / 2};
      G = {type:'vpinch', d0: Math.hypot(b.x - a.x, b.y - a.y) || 1, z0: view.z, cp: toComp(mid.x, mid.y)};
    }
    return;
  }
  if (ptrs.size > 2) return;
  const p = toComp(e.clientX, e.clientY), px = pxC();
  if (tool === 'hand' || e.button === 1 || spaceHeld){ G = {type:'pan', sx: e.clientX, sy: e.clientY, px0: view.px, py0: view.py}; return; }
  if (tool === 'select'){
    const L = selL();
    const md = L && !L.locked && maskDots.find(d => dist(p, d) < 16 * px);
    if (md){ G = {type:'maskPt', L, md, inv: worldMatrix(L, time).inverse()}; return; }
    if (L && handles && !L.locked){
      if (handles.rot && dist(p, handles.rot) < 20 * px){ G = {type:'rot', L, c: handles.anchor, a0: ang(handles.anchor, p), r0: val(L, 'rotation')}; return; }
      if (handles.corners.some(q => dist(p, q) < 20 * px)){ G = {type:'scale', L, c: handles.anchor, d0: dist(handles.anchor, p) || 1, s0: val(L, 'scale')}; return; }
      const pd = pathDots.find(d => dist(p, d) < 16 * px);
      if (pd){ G = {type:'pathKey', L, t: pd.t}; return; }
    }
    const hit = hitTest(p);
    if (hit){
      const now = performance.now();
      if (lastTap.id === hit.id && now - lastTap.t < 350 && hit.type === 'text'){ selectLayer(hit.id); openTab('layer'); setTimeout(() => { const ta = $('#panel textarea[data-st=text]'); if (ta){ ta.focus(); ta.select(); } }, 50); G = null; return; }
      if (lastTap.id === hit.id && now - lastTap.t < 350 && hit.type === 'comp'){ G = null; lastTap = {id: null, t: 0}; switchComp(hit.style.compId); return; }
      lastTap = {id: hit.id, t: now};
      if (sel !== hit.id) selectLayer(hit.id);
      const inv = parentMatrix(hit, time).inverse();
      G = {type:'move', L: hit, inv, pp0: inv.transformPoint(p), x0: val(hit, 'x'), y0: val(hit, 'y')};
      return;
    }
    if (sel) selectLayer(null);
    G = view.z > 1.01 ? {type:'pan', sx: e.clientX, sy: e.clientY, px0: view.px, py0: view.py} : null;
    return;
  }
  if (tool === 'anchor'){
    let L = selL(); const hit = hitTest(p);
    if (hit && (!L || !hits(L, p))) { L = hit; selectLayer(hit.id); }
    if (!L || L.locked || L.type === 'audio' || L.type === 'adjust') return;
    const W = worldMatrix(L, time);
    G = {type:'anchor', L, W, Winv: W.inverse(), Pinv: parentMatrix(L, time).inverse(), b: bounds(L), sc: Math.sqrt(Math.abs(W.a * W.d - W.b * W.c)) || 1};
    return;
  }
  if (tool === 'rect' || tool === 'ellipse'){ G = {type:'box', kind: tool, p0: p, p1: p}; return; }
  if (tool === 'text'){ G = {type:'textTap', p0: p}; return; }
  if (tool === 'brush'){ G = {type:'brush', pts: [[p.x, p.y]]}; return; }
  if (tool === 'pen'){
    if (pen.pts.length >= 3 && dist(p, {x: pen.pts[0][0], y: pen.pts[0][1]}) < 18 * px){ finishPen(true); return; }
    pen.pts.push([p.x, p.y]); $('#penInfo').textContent = pen.pts.length + ' points' + (pen.pts.length >= 3 ? ' · tap first point to close' : '');
    requestRender(); return;
  }
});
stage.addEventListener('pointermove', e => {
  if (!ptrs.has(e.pointerId)) return;
  ptrs.set(e.pointerId, {x: e.clientX, y: e.clientY});
  if (!G) return;
  const p = toComp(e.clientX, e.clientY), px = pxC();
  switch (G.type){
    case 'pan': view.px = G.px0 + e.clientX - G.sx; view.py = G.py0 + e.clientY - G.sy; layoutView(); return;
    case 'vpinch': { if (ptrs.size < 2) return; const [a, b] = [...ptrs.values()]; zoomTo(G.z0 * Math.hypot(b.x - a.x, b.y - a.y) / G.d0, (a.x + b.x) / 2, (a.y + b.y) / 2, G.cp); return; }
    case 'move': {
      const pp = G.inv.transformPoint(p); let nx = G.x0 + pp.x - G.pp0.x, ny = G.y0 + pp.y - G.pp0.y;
      if (!G.L.parent && !e.altKey){
        const sn = 10 * px;
        for (const tx of [P.w / 2, 0, P.w]) if (Math.abs(nx - tx) < sn){ if (G.sx !== tx) buzz(); nx = tx; G.sx = tx; }
        for (const ty of [P.h / 2, 0, P.h]) if (Math.abs(ny - ty) < sn){ if (G.sy !== ty) buzz(); ny = ty; G.sy = ty; }
      }
      setVal(G.L, 'x', round1(nx)); setVal(G.L, 'y', round1(ny)); G.moved = true; break;
    }
    case 'rot': {
      let r = G.r0 + (ang(G.c, p) - G.a0) * 180 / Math.PI;
      if (e.shiftKey) r = Math.round(r / 15) * 15; else { const n = Math.round(r / 45) * 45; if (Math.abs(r - n) < 3) r = n; }
      setVal(G.L, 'rotation', round1(r)); G.moved = true; break;
    }
    case 'scale': setVal(G.L, 'scale', round1(Math.max(0, G.s0 * dist(G.c, p) / G.d0))); G.moved = true; break;
    case 'pinch': {
      if (ptrs.size < 2) return; const [a, b] = [...ptrs.values()].map(q => toComp(q.x, q.y));
      setVal(G.L, 'scale', round1(clamp(G.s0 * dist(a, b) / G.d0, 0, 5000)));
      let r = G.r0 + (ang(a, b) - G.a0) * 180 / Math.PI; const n = Math.round(r / 45) * 45; if (Math.abs(r - n) < 4) r = n;
      setVal(G.L, 'rotation', round1(r)); G.moved = true; break;
    }
    case 'pathKey': {
      const pp = parentMatrix(G.L, G.t).inverse().transformPoint(p);
      for (const k of ['x', 'y']) { if (G.L.kf[k] && G.L.kf[k].length) upsertKf(G.L, k, round1(pp[k]), G.t); }
      G.moved = true; break;
    }
    case 'anchor': {
      let a = G.Winv.transformPoint(p); const b = G.b, th = 14 * px / G.sc;
      for (const sx of [b.x, b.x + b.w / 2, b.x + b.w]) if (Math.abs(a.x - sx) < th) a = new DOMPoint(sx, a.y);
      for (const sy of [b.y, b.y + b.h / 2, b.y + b.h]) if (Math.abs(a.y - sy) < th) a = new DOMPoint(a.x, sy);
      const pos = G.Pinv.transformPoint(G.W.transformPoint(a));
      setVal(G.L, 'ax', round1(a.x)); setVal(G.L, 'ay', round1(a.y)); setVal(G.L, 'x', round1(pos.x)); setVal(G.L, 'y', round1(pos.y));
      G.moved = true; break;
    }
    case 'maskPt': { const q = G.inv.transformPoint(p); G.L.masks[G.md.mi].pts[G.md.pi] = [round1(q.x), round1(q.y)]; G.moved = true; break; }
    case 'box': G.p1 = p; break;
    case 'brush': { const l = G.pts[G.pts.length - 1]; if (Math.hypot(p.x - l[0], p.y - l[1]) > 9 * px) G.pts.push([p.x, p.y]); break; }
    default: return;
  }
  requestRender(); refreshPanelValues();
});
function stageUp(e){
  ptrs.delete(e.pointerId);
  if (!G) return;
  if (G.type === 'vpinch' || G.type === 'pinch'){ if (G.moved){ commit(); renderTimeline(); } if (ptrs.size === 0 || G.type === 'pinch') G = null; else G = null; return; }
  const g = G; G = null;
  if (['move','rot','scale','pathKey','anchor','maskPt'].includes(g.type) && g.moved){ commit(); renderTimeline(); refreshPanel(); }
  if (g.type === 'box') finishBox(g);
  if (g.type === 'brush'){ if (g.pts.length > 1) makePath(g.pts, false, {smooth: true, strokeW: 14, fillOn: false, stroke: '#ffffff'}, 'Brush'); else requestRender(); }
  if (g.type === 'textTap') createTextAt(g.p0);
  requestRender();
}
stage.addEventListener('pointerup', stageUp); stage.addEventListener('pointercancel', stageUp);
stage.addEventListener('wheel', e => { e.preventDefault(); zoomTo(view.z * Math.exp(-e.deltaY * .0015), e.clientX, e.clientY, toComp(e.clientX, e.clientY)); }, {passive: false});
$('#zoomLbl').onclick = () => { view.z = 1; view.px = view.py = 0; layoutView(); };
$('#qualBtn').onclick = () => { view.q = view.q === 1 ? .5 : view.q === .5 ? .25 : 1; $('#qualBtn').textContent = {1:'Full', .5:'Half', .25:'Quarter'}[view.q]; requestRender(); };
$('#guideBtn').onclick = () => { P.guides = !P.guides; $('#guideBtn').classList.toggle('on', P.guides); requestRender(); save(); };
$('#penDone').onclick = () => finishPen(false);
$('#penCancel').onclick = () => { pen.pts = []; $('#penInfo').textContent = 'Tap to add points'; requestRender(); };

// With a text, photo, video or comp layer selected, shape and pen tools draw masks on it.
function maskTarget(){ const L = selL(); return L && ['text','image','video','comp'].includes(L.type) && !L.locked && isActive(L, time) ? L : null; }
function boxPts(kind, x, y, w, h){
  if (kind !== 'ellipse') return [[x, y], [x + w, y], [x + w, y + h], [x, y + h]];
  const out = []; for (let i = 0; i < 64; i++){ const a = -Math.PI / 2 + i / 64 * Math.PI * 2; out.push([x + w/2 + Math.cos(a) * w/2, y + h/2 + Math.sin(a) * h/2]); }
  return out;
}
function addMask(L, pts, compSpace){
  if (compSpace){
    const M = worldMatrix(L, time); if (Math.abs(M.a * M.d - M.b * M.c) < 1e-9) return toast('Layer is scaled to 0');
    const inv = M.inverse(); pts = pts.map(q => { const r = inv.transformPoint({x: q[0], y: q[1]}); return [round1(r.x), round1(r.y)]; });
  }
  L.masks = L.masks || []; L.masks.push({id: uid(), pts, mode: 'add'});
  expanded.add(L.id); commit(); renderTimeline(); refreshPanel(); requestRender(); toast(`Mask ${L.masks.length} added to ${L.name}`);
}
function finishBox(g){
  let w = Math.abs(g.p1.x - g.p0.x), h = Math.abs(g.p1.y - g.p0.y), cx = (g.p0.x + g.p1.x) / 2, cy = (g.p0.y + g.p1.y) / 2;
  if (w < 20 * pxC() && h < 20 * pxC()){ w = h = 400; cx = g.p0.x; cy = g.p0.y; }
  const MT = maskTarget();
  if (MT){ addMask(MT, boxPts(g.kind, cx - w/2, cy - h/2, w, h), true); setTool('select'); return; }
  addLayer(makeLayer(g.kind, {props: {x: round1(cx), y: round1(cy)}, style: {w: Math.round(w), h: Math.round(h), fill: g.kind === 'ellipse' ? '#ff4d8d' : '#7c5cff'}}));
  setTool('select');
}
function createTextAt(p){
  addLayer(makeLayer('text', {props: {x: round1(p.x), y: round1(p.y)}}));
  setTool('select'); openTab('layer');
  setTimeout(() => { const ta = $('#panel textarea[data-st=text]'); if (ta){ ta.focus(); ta.select(); } }, 60);
}
function makePath(pts, closed, style, name){
  const xs = pts.map(p => p[0]), ys = pts.map(p => p[1]);
  const cx = (Math.min(...xs) + Math.max(...xs)) / 2, cy = (Math.min(...ys) + Math.max(...ys)) / 2;
  const L = makeLayer('path', {name: name || 'Shape', props: {x: round1(cx), y: round1(cy)}, style: {points: pts.map(p => [round1(p[0] - cx), round1(p[1] - cy)]), closed, ...style}});
  addLayer(L);
}
function finishPen(closed){
  const pts = pen.pts; pen.pts = []; $('#penInfo').textContent = 'Tap to add points';
  if (pts.length < 2){ requestRender(); return; }
  const MT = maskTarget();
  if (MT && closed && pts.length >= 3){ addMask(MT, pts, true); setTool('select'); return; }
  makePath(pts, closed, closed ? {fillOn: true, strokeW: 0, smooth: false} : {fillOn: false, strokeW: 10, smooth: false}, 'Pen shape');
  setTool('select');
}

/* ===================== Playback ===================== */
let raf = 0, lastTs = 0;
function play(){
  if (playing) return; ensureAudio();
  if (time >= P.dur - 1 / P.fps) time = 0;
  playing = true; $('#play').textContent = '❚❚'; lastTs = performance.now(); syncMedia(true);
  const step = ts => {
    if (!playing) return;
    time += (ts - lastTs) / 1000; lastTs = ts;
    if (time >= P.dur){ time = 0; syncMedia(false); }
    syncMedia(true); draw(); followPlayhead();
    raf = requestAnimationFrame(step);
  };
  raf = requestAnimationFrame(step);
}
function pause(){
  if (!playing) return;
  playing = false; cancelAnimationFrame(raf); $('#play').textContent = '▶';
  time = snapT(time); syncMedia(false); draw(); refreshPanel();
}
function seek(t){ time = clamp(snapT(t), 0, P.dur); syncMedia(playing); requestRender(); refreshPanelValues(); }
function updateTimeUI(){
  $('#timeLbl').innerHTML = `<b>${tc(time, P.fps)}</b> ${time.toFixed(2)}s`;
  const ph = $('#playhead'); if (ph) ph.style.left = (nameW + time * pps) + 'px';
}
function followPlayhead(){
  const tl = $('#tl'), x = nameW + time * pps;
  if (x > tl.scrollLeft + tl.clientWidth - 30 || x < tl.scrollLeft + nameW) tl.scrollLeft = x - nameW - 20;
}
$('#play').onclick = () => playing ? pause() : play();
$('#toStart').onclick = () => { pause(); seek(0); $('#tl').scrollLeft = 0; };
$('#prevF').onclick = () => { pause(); seek(time - 1 / P.fps); };
$('#nextF').onclick = () => { pause(); seek(time + 1 / P.fps); };
$('#zoomIn').onclick = () => { pps = Math.min(800, pps * 1.5); renderTimeline(); followPlayhead(); };
$('#zoomOut').onclick = () => { pps = Math.max(8, pps / 1.5); renderTimeline(); };
$('#uBtn').onclick = () => { onlyAnim = !onlyAnim; $('#uBtn').classList.toggle('on', onlyAnim); if (onlyAnim){ P.layers.forEach(L => { if (Object.keys(L.kf).length || Object.keys(L.expr || {}).length) expanded.add(L.id); }); } renderTimeline(); };
$('#graphBtn').onclick = () => { graphMode = !graphMode; $('#graphBtn').classList.toggle('on', graphMode); $('#graph').hidden = !graphMode; $('#tl').style.visibility = graphMode ? 'hidden' : ''; GR = null; if (graphMode) drawGraph(); };

/* resize grip */
(() => {
  const g = $('#grip'); let y0 = 0, h0 = 0, on = false;
  try { const h = localStorage.getItem('bsm-tlH'); if (h) document.documentElement.style.setProperty('--tlH', h); } catch(e){}
  g.addEventListener('pointerdown', e => { on = true; y0 = e.clientY; h0 = $('#tlArea').getBoundingClientRect().height; g.setPointerCapture(e.pointerId); });
  g.addEventListener('pointermove', e => { if (!on) return; const h = clamp(h0 - (e.clientY - y0), 80, innerHeight * .7); document.documentElement.style.setProperty('--tlH', h + 'px'); });
  g.addEventListener('pointerup', () => { on = false; try { localStorage.setItem('bsm-tlH', getComputedStyle(document.documentElement).getPropertyValue('--tlH')); } catch(e){} });
})();

/* ===================== Timeline ===================== */
let nameW = 150;
const fmtV = (k, v) => (Math.abs(v) >= 1000 ? Math.round(v) : round1(v)) + (PROPS[k].u || '');
function visibleProps(L){ return Object.keys(PROPS).filter(k => applies(L, k) && (!onlyAnim || (L.kf[k] && L.kf[k].length) || (L.expr && L.expr[k]))); }
function kfCls(f){ if (f.hold) return 'h'; const lin = !f.fn && Math.abs(f.o[1] - f.o[0]) < .03 && Math.abs(f.i[1] - f.i[0]) < .03; return lin ? '' : 'e'; }
const propLabel = k => { const d = PROPS[k]; return (d.grp.startsWith('fx:') ? FX[d.grp.slice(3)].name + ' · ' : '') + d.label; };
function renderTimeline(){
  nameW = parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--nameW')) || 150;
  const W = P.dur * pps;
  tlInner.style.width = (nameW + W + 80) + 'px';
  const step = [.25, .5, 1, 2, 5, 10, 30].find(s => s * pps >= 56) || 30;
  let ticks = '';
  for (let s = 0; s <= P.dur + 1e-6; s += step){
    ticks += `<div class="tick" style="left:${s * pps}px">${step < 1 ? s.toFixed(2).replace(/0$/, '') : s}s</div>`;
    const fstep = 1 / P.fps; if (pps * fstep >= 6 && s < P.dur) for (let f = fstep; f < step - 1e-6; f += fstep) ticks += `<div class="tick minor" style="left:${(s + f) * pps}px"></div>`;
  }
  let rows = '';
  P.layers.forEach((L, i) => {
    const isSel = L.id === sel, exp = expanded.has(L.id), col = LABELS[L.label] || LABELS[4];
    let summary = '';
    if (!exp){ const ts = new Set(); for (const [, f] of allKfs(L)) ts.add(+(start(L) + f.t).toFixed(3)); summary = [...ts].map(t => `<i class="kd" style="left:${t * pps}px"></i>`).join(''); }
    rows += `<div class="row lrow${isSel ? ' sel' : ''}" data-lid="${L.id}">
      <div class="lname" data-act="lname"><span class="tw" data-act="tw">${exp ? '▾' : '▸'}</span><span class="lab" style="background:${col}"></span><span class="ty">${ICON[L.type]}</span><span class="nm">${i + 1} ${esc(L.name)}${L.parent ? ' ↳' : ''}${L.locked ? ' 🔒' : ''}${L.solo ? ' ◉' : ''}</span><span class="eye${L.hidden ? ' off' : ''}" data-act="eye">👁</span></div>
      <div class="track" style="width:${W}px"><div class="bar${L.hidden ? ' hidden' : ''}" data-act="bar" style="left:${L.in * pps}px;width:${Math.max(4, (L.out - L.in) * pps)}px;background:${col}"><span class="nm2">${esc(L.name)}</span><div class="handle l" data-act="trimL"></div><div class="handle r" data-act="trimR"></div></div>${summary}</div></div>`;
    if (exp) for (const k of visibleProps(L)){
      const a = L.kf[k] || [], ex = L.expr && L.expr[k];
      rows += `<div class="row prop" data-lid="${L.id}" data-p="${k}"><div class="lname"><span class="sw${a.length ? ' on' : ''}" data-act="sw" title="Stopwatch">⏱</span>${ex ? `<span class="ex${exprErr[L.id + k] ? ' err' : ''}" title="Expression">=</span>` : ''}<span class="nm">${propLabel(k)}</span><span class="sv" data-act="sv">${fmtV(k, val(L, k))}</span></div>
        <div class="track" style="width:${W}px">${a.map(f => `<i class="k ${kfCls(f)}${selK.has(f.id) ? ' on' : ''}" data-act="k" data-kid="${f.id}" style="left:${(start(L) + f.t) * pps}px"></i>`).join('')}</div></div>`;
    }
  });
  if (!P.layers.length) rows = `<div class="empty">No layers yet. Tap <b>＋ Add</b> below, or pick a drawing tool on the left.</div>`;
  tlInner.innerHTML = `<div class="ruler"><div class="corner">${P.layers.length} layers · ${P.fps}fps</div><div class="ticks" style="width:${W}px">${ticks}</div></div>${rows}<div id="playhead"></div>`;
  updateTimeUI(); renderKeybar();
}
let TD = null, tlTap = {id: null, t: 0};
const xToT = cx => (cx - tlInner.getBoundingClientRect().left - nameW) / pps;
tlInner.addEventListener('pointerdown', e => {
  const t = e.target, actEl = t.closest('[data-act]'), act = actEl && actEl.dataset.act;
  if (t.closest('.ruler')){ if (playing) pause(); TD = {type:'scrub'}; tlInner.setPointerCapture(e.pointerId); seek(xToT(e.clientX)); return; }
  const row = t.closest('.row'); if (!row) return;
  const lid = row.dataset.lid, L = L_(lid), k = row.dataset.p;
  if (!L) return;
  if (act === 'tw'){ expanded.has(lid) ? expanded.delete(lid) : expanded.add(lid); renderTimeline(); return; }
  if (act === 'eye'){ L.hidden = !L.hidden; commit(); renderTimeline(); requestRender(); return; }
  if (act === 'sw'){ toggleStopwatch(L, k); return; }
  if (act === 'sv'){ TD = {type:'sv', L, k, x0: e.clientX, v0: val(L, k), el: actEl, moved: false}; tlInner.setPointerCapture(e.pointerId); return; }
  if (act === 'k'){
    const id = actEl.dataset.kid;
    if (e.shiftKey || e.ctrlKey || e.metaKey){ selK.has(id) ? selK.delete(id) : selK.add(id); }
    else if (!selK.has(id)){ selK.clear(); selK.add(id); }
    if (sel !== lid){ sel = lid; refreshPanel(); requestRender(); }
    const orig = []; for (const x of P.layers) for (const kk in x.kf) for (const f of x.kf[kk]) if (selK.has(f.id)) orig.push({L: x, k: kk, f, t0: f.t});
    TD = {type:'kdrag', x0: e.clientX, moved: false, orig, tap: findKf(id)};
    tlInner.setPointerCapture(e.pointerId);
    $$('.k', tlInner).forEach(el => el.classList.toggle('on', selK.has(el.dataset.kid))); renderKeybar(); if (graphMode) drawGraph();
    return;
  }
  if (act === 'bar' || act === 'trimL' || act === 'trimR'){
    if (sel !== lid) selectLayer(lid);
    TD = {type: act === 'bar' ? 'move' : act, L, x0: e.clientX, in0: L.in, out0: L.out, off0: L.offset || 0, moved: false};
    tlInner.setPointerCapture(e.pointerId); return;
  }
  if (act === 'lname' && !k){
    const now = performance.now();
    if (L.type === 'comp' && tlTap.id === lid && now - tlTap.t < 350){ tlTap = {id: null, t: 0}; switchComp(L.style.compId); return; }
    tlTap = {id: lid, t: now};
    if (sel !== lid) selectLayer(lid); TD = {type:'reorder', L, y0: e.clientY, moved: false}; tlInner.setPointerCapture(e.pointerId); return; }
  if (t.closest('.lname') && k){ // tap a property name: select all its keys, choose it in the graph editor
    selK.clear(); (L.kf[k] || []).forEach(f => selK.add(f.id)); graphProp = k; GR = null; if (sel !== lid){ sel = lid; refreshPanel(); }
    renderTimeline(); requestRender(); return;
  }
  if (t.closest('.track')){
    if (e.pointerType === 'mouse'){
      const m = document.createElement('div'); m.className = 'marquee'; tlInner.appendChild(m);
      const r = tlInner.getBoundingClientRect();
      TD = {type:'marquee', x0: e.clientX, y0: e.clientY, r, m, add: e.shiftKey, t: xToT(e.clientX), base: new Set(selK)};
      tlInner.setPointerCapture(e.pointerId); return;
    }
    TD = {type:'tap', x0: e.clientX, t: xToT(e.clientX)};
  }
});
tlInner.addEventListener('pointermove', e => {
  if (!TD) return;
  const dx = e.clientX - (TD.x0 ?? e.clientX);
  switch (TD.type){
    case 'scrub': seek(xToT(e.clientX)); return;
    case 'sv': {
      if (Math.abs(dx) > 3) TD.moved = true; if (!TD.moved) return;
      const d = PROPS[TD.k]; let v = TD.v0 + dx * (d.step || 1) * (e.shiftKey ? 10 : e.altKey ? .1 : 1);
      if (d.min !== undefined) v = Math.max(d.min, v); if (d.max !== undefined) v = Math.min(d.max, v);
      setVal(TD.L, TD.k, round1(v)); TD.el.textContent = fmtV(TD.k, val(TD.L, TD.k)); requestRender(); return;
    }
    case 'kdrag': {
      if (Math.abs(dx) > 3) TD.moved = true; if (!TD.moved) return;
      let dt = snapT(dx / pps);
      const tp = TD.orig.find(o => o.f === (TD.tap && TD.tap.f));
      if (tp){ const abs = start(tp.L) + tp.t0 + dt; if (Math.abs(abs - time) * pps < 8) dt = snapT(time - start(tp.L) - tp.t0); }
      for (const o of TD.orig){ o.f.t = o.t0 + dt; const el = tlInner.querySelector(`.k[data-kid="${o.f.id}"]`); if (el) el.style.left = (start(o.L) + o.f.t) * pps + 'px'; }
      for (const o of TD.orig) o.L.kf[o.k].sort((a, b) => a.t - b.t);
      requestRender(); return;
    }
    case 'move': case 'trimL': case 'trimR': {
      if (Math.abs(dx) > 3) TD.moved = true; if (!TD.moved) return;
      let d = snapT(dx / pps); const L = TD.L, m = media[L.style.mediaId], mdur = m && m.kind !== 'image' && m.dur ? m.dur : Infinity;
      const near = (a, b) => Math.abs(a - b) * pps < 8;
      if (TD.type === 'move'){
        const len = TD.out0 - TD.in0; let ni = TD.in0 + d;
        if (near(ni, time)) ni = time; else if (near(ni + len, time)) ni = time - len; else if (near(ni, 0)) ni = 0;
        L.in = clamp(ni, -len + .1, P.dur - .1); L.out = L.in + len;
      }
      if (TD.type === 'trimL'){ let nin = TD.in0 + d; if (near(nin, time)) nin = time; nin = clamp(nin, TD.in0 - TD.off0, TD.out0 - 1 / P.fps); L.offset = TD.off0 + (nin - TD.in0); L.in = nin; }
      if (TD.type === 'trimR'){ let no = TD.out0 + d; if (near(no, time)) no = time; L.out = clamp(no, L.in + 1 / P.fps, Math.min(P.dur, start(L) + mdur)); }
      const bar = tlInner.querySelector(`.row.lrow[data-lid="${L.id}"] .bar`); bar.style.left = L.in * pps + 'px'; bar.style.width = (L.out - L.in) * pps + 'px';
      requestRender(); return;
    }
    case 'reorder': {
      if (Math.abs(e.clientY - TD.y0) > 8) TD.moved = true; if (!TD.moved) return;
      $$('.row.drop', tlInner).forEach(r => r.classList.remove('drop'));
      const el = document.elementFromPoint(e.clientX, e.clientY), r = el && el.closest('.row.lrow');
      TD.target = r ? r.dataset.lid : null; if (r) r.classList.add('drop'); return;
    }
    case 'marquee': {
      const x1 = Math.min(TD.x0, e.clientX), x2 = Math.max(TD.x0, e.clientX), y1 = Math.min(TD.y0, e.clientY), y2 = Math.max(TD.y0, e.clientY);
      const r = tlInner.getBoundingClientRect();
      Object.assign(TD.m.style, {left: x1 - r.left + 'px', top: y1 - r.top + 'px', width: x2 - x1 + 'px', height: y2 - y1 + 'px'});
      selK.clear(); if (TD.add) TD.base.forEach(id => selK.add(id));
      $$('.k', tlInner).forEach(el => { const b = el.getBoundingClientRect(); const inside = b.right > x1 && b.left < x2 && b.bottom > y1 && b.top < y2; if (inside) selK.add(el.dataset.kid); el.classList.toggle('on', selK.has(el.dataset.kid)); });
      TD.moved = x2 - x1 > 4 || y2 - y1 > 4; return;
    }
  }
});
function tlUp(e){
  const T = TD; TD = null; if (!T) return;
  switch (T.type){
    case 'tap': if (Math.abs(e.clientX - T.x0) < 6){ if (selK.size){ selK.clear(); renderTimeline(); } seek(T.t); } break;
    case 'sv': if (T.moved){ commit(); refreshPanel(); renderTimeline(); } else editInline(T.el, T.L, T.k); break;
    case 'kdrag':
      if (T.moved){ for (const o of T.orig) dedupeKfs(o.L, o.k); commit(); renderTimeline(); }
      else if (T.tap) seek(start(T.tap.L) + T.tap.f.t);
      break;
    case 'move': case 'trimL': case 'trimR': if (T.moved){ commit(); renderTimeline(); syncMedia(false); requestRender(); } break;
    case 'reorder':
      $$('.row.drop', tlInner).forEach(r => r.classList.remove('drop'));
      if (T.moved && T.target && T.target !== T.L.id){ const from = P.layers.indexOf(T.L); P.layers.splice(from, 1); P.layers.splice(P.layers.indexOf(L_(T.target)), 0, T.L); commit(); renderTimeline(); requestRender(); refreshPanel(); }
      break;
    case 'marquee': T.m.remove(); if (!T.moved){ if (!T.add) selK.clear(); seek(T.t); renderTimeline(); } else renderKeybar(); if (graphMode) drawGraph(); break;
  }
}
tlInner.addEventListener('pointerup', tlUp);
tlInner.addEventListener('pointercancel', e => { if (TD && TD.type === 'marquee') TD.m.remove(); if (TD && TD.moved) commit(); TD = null; });
function dedupeKfs(L, k){ const a = L.kf[k]; if (!a) return; a.sort((p, q) => p.t - q.t); for (let i = a.length - 1; i > 0; i--) if (Math.abs(a[i].t - a[i-1].t) < frameEps()) a.splice(selK.has(a[i].id) ? i - 1 : i, 1); }
function editInline(el, L, k){
  const inp = document.createElement('input'); inp.type = 'number'; inp.className = 'svi'; inp.value = round1(val(L, k)); inp.step = PROPS[k].step;
  el.replaceWith(inp); inp.focus(); inp.select();
  const done = ok => { if (ok){ const v = parseFloat(inp.value); if (!isNaN(v)){ setVal(L, k, v); commit(); } } renderTimeline(); refreshPanel(); requestRender(); };
  inp.onkeydown = ev => { if (ev.key === 'Enter') inp.blur(); if (ev.key === 'Escape'){ inp.onblur = null; done(false); } };
  inp.onblur = () => done(true);
}
function toggleStopwatch(L, k){
  if (L.kf[k] && L.kf[k].length){ L.props[k] = val(L, k); L.kf[k].forEach(f => selK.delete(f.id)); delete L.kf[k]; }
  else {
    upsertKf(L, k, L.props[k]);
    const o = k === 'x' ? 'y' : k === 'y' ? 'x' : null;   // position is one property: key X and Y together
    if (o && !(L.kf[o] && L.kf[o].length)) upsertKf(L, o, L.props[o]);
  }
  commit(); renderTimeline(); refreshPanel(); requestRender();
}

/* ---------- keyframe actions ---------- */
function selectedKeys(){ const out = []; for (const L of P.layers) for (const k in L.kf) for (const f of L.kf[k]) if (selK.has(f.id)) out.push({L, k, f}); return out; }
function renderKeybar(){
  const kb = $('#keybar'), n = selK.size, canPaste = clipK && selL();
  if (!n && !canPaste){ kb.hidden = true; return; }
  kb.hidden = false;
  kb.innerHTML = `<span class="n">${n ? n + ' key' + (n === 1 ? '' : 's') : 'Clipboard'}</span>` +
    (n ? `<button data-k="easyEase" title="F9">Easy Ease</button><button data-k="easeIn" title="Shift+F9">Ease In</button><button data-k="easeOut" title="Ctrl+Shift+F9">Ease Out</button><button data-k="linear">Linear</button><button data-k="hold">Hold</button>
      <select data-k="curve"><option value="">Curve…</option>${Object.entries(CURVES).map(([id, c]) => `<option value="${id}">${c.name}</option>`).join('')}<option value="bounce">Bounce</option><option value="elastic">Elastic</option></select>
      <button data-k="copy">Copy</button>` : '') + (canPaste ? `<button data-k="paste">Paste at playhead</button>` : '') + (n ? `<button data-k="del">Delete</button><button data-k="none" title="Deselect">✕</button>` : '');
}
$('#keybar').addEventListener('click', e => { const b = e.target.closest('button'); if (b) keyAction(b.dataset.k); });
$('#keybar').addEventListener('change', e => { if (e.target.dataset.k === 'curve' && e.target.value) keyAction('curve', e.target.value); });
function keyAction(a, v){
  const ks = selectedKeys();
  if (a === 'easyEase') ks.forEach(({f}) => { f.o = [.333, 0]; f.i = [.667, 1]; f.hold = false; f.fn = null; });
  if (a === 'easeIn') ks.forEach(({f}) => { f.i = [.667, 1]; });
  if (a === 'easeOut') ks.forEach(({f}) => { f.o = [.333, 0]; f.hold = false; f.fn = null; });
  if (a === 'linear') ks.forEach(({f}) => { f.o = [.333, .333]; f.i = [.667, .667]; f.hold = false; f.fn = null; });
  if (a === 'hold'){ const all = ks.every(x => x.f.hold); ks.forEach(({f}) => f.hold = !all); }
  if (a === 'curve') applyCurveToKeys(ks, v);
  if (a === 'copy'){ copyKeys(ks); toast(ks.length + ' keyframes copied'); renderKeybar(); return; }
  if (a === 'paste'){ pasteKeys(); return; }
  if (a === 'del'){ for (const {L, k, f} of ks){ const arr = L.kf[k]; if (!arr) continue; arr.splice(arr.indexOf(f), 1); if (!arr.length){ L.props[k] = f.v; delete L.kf[k]; } } selK.clear(); }
  if (a === 'none'){ selK.clear(); renderTimeline(); if (graphMode) drawGraph(); return; }
  if (ks.length && a !== 'del' && a !== 'none') toast((CURVES[a] ? CURVES[a].name : a === 'curve' ? (CURVES[v] ? CURVES[v].name : v) : a === 'hold' ? 'Hold' : a) + ' applied');
  commit(); renderTimeline(); refreshPanel(); requestRender();
}
function applyCurveToKeys(ks, curve){
  for (const {L, k, f} of ks){
    const a = L.kf[k], i = a.indexOf(f);
    if (i < a.length - 1) applySeg(L, k, f, curve);
    else if (i > 0 && !ks.some(x => x.f === a[i-1])) applySeg(L, k, a[i-1], curve);
  }
}
function copyKeys(ks){
  if (!ks.length) return;
  const t0 = Math.min(...ks.map(({L, f}) => start(L) + f.t));
  clipK = ks.map(({L, k, f}) => ({k, dt: start(L) + f.t - t0, f: JSON.parse(JSON.stringify(f))}));
}
function pasteKeys(){
  const L = selL(); if (!L || !clipK) return;
  selK.clear(); let n = 0;
  for (const c of clipK){ if (!applies(L, c.k)) continue; const nf = upsertKf(L, c.k, c.f.v, time + c.dt); Object.assign(nf, {o: c.f.o.slice(), i: c.f.i.slice(), hold: !!c.f.hold, fn: c.f.fn || null}); selK.add(nf.id); n++; }
  toast(n + ' keyframes pasted'); commit(); renderTimeline(); refreshPanel(); requestRender();
}

/* ===================== Graph editor ===================== */
const gcv = $('#gcv'), gctx = gcv.getContext('2d');
let GR = null, gHandles = [], gKeys = [], GD = null, gHeadKey = '';
function graphPropsFor(L){ return L ? Object.keys(PROPS).filter(k => L.kf[k] && L.kf[k].length && applies(L, k)) : []; }
function drawGraph(){
  const L = selL(), ps = graphPropsFor(L);
  if (!ps.includes(graphProp)) graphProp = ps[0] || null;
  const hk = (L ? L.id : '') + ps.join() + graphProp;
  if (hk !== gHeadKey){
    gHeadKey = hk;
    $('#gHead').innerHTML = !L ? '<span class="hint">Select a layer that has keyframes.</span>' : !ps.length ? '<span class="hint">No keyframes on this layer yet. Tap ⏱ next to a property to start.</span>' :
      ps.map(k => `<button data-gp="${k}" class="${k === graphProp ? 'on' : ''}">${propLabel(k)}</button>`).join('') + `<button data-gp="__fit">Fit</button>`;
  }
  const r = gcv.getBoundingClientRect(), dpr = Math.min(2, devicePixelRatio || 1);
  if (gcv.width !== Math.round(r.width * dpr) || gcv.height !== Math.round(r.height * dpr)){ gcv.width = Math.round(r.width * dpr); gcv.height = Math.round(r.height * dpr); }
  const c = gctx, W = r.width, H = r.height; c.setTransform(dpr, 0, 0, dpr, 0, 0);
  c.fillStyle = '#0b0c10'; c.fillRect(0, 0, W, H);
  gHandles = []; gKeys = [];
  if (!graphProp || !L) return;
  const a = L.kf[graphProp], st = start(L);
  if (!GR || GR.key !== L.id + graphProp || (!GR.lock && GR.auto)){
    let t0 = st + a[0].t, t1 = st + a[a.length - 1].t; if (t1 - t0 < .5){ t0 -= .5; t1 += .5; }
    const pt = (t1 - t0) * .08; t0 -= pt; t1 += pt;
    let v0 = Infinity, v1 = -Infinity;
    for (let i = 0; i <= 120; i++){ const v = rawVal(L, graphProp, t0 + (t1 - t0) * i / 120); v0 = Math.min(v0, v); v1 = Math.max(v1, v); }
    if (v1 - v0 < 1){ v0 -= 1; v1 += 1; }
    const pv = (v1 - v0) * .15; GR = {key: L.id + graphProp, t0, t1, v0: v0 - pv, v1: v1 + pv, auto: true, lock: false};
  }
  const ml = 44, mr = 10, mt = 10, mb = 18;
  const gx = t => ml + (t - GR.t0) / (GR.t1 - GR.t0) * (W - ml - mr), gy = v => H - mb - (v - GR.v0) / (GR.v1 - GR.v0) * (H - mt - mb);
  GR.ix = x => GR.t0 + (x - ml) / (W - ml - mr) * (GR.t1 - GR.t0); GR.iy = y => GR.v0 + (H - mb - y) / (H - mt - mb) * (GR.v1 - GR.v0);
  // grid
  c.font = '10px system-ui'; c.fillStyle = '#6b7282'; c.strokeStyle = '#1c2029'; c.lineWidth = 1;
  for (let i = 0; i <= 4; i++){ const v = GR.v0 + (GR.v1 - GR.v0) * i / 4, y = gy(v); c.beginPath(); c.moveTo(ml, y); c.lineTo(W - mr, y); c.stroke(); c.fillText(round1(v), 4, y + 3); }
  const ts = [.1, .25, .5, 1, 2, 5].find(s => s / (GR.t1 - GR.t0) * (W - ml - mr) > 50) || 5;
  for (let t = Math.ceil(GR.t0 / ts) * ts; t <= GR.t1; t += ts){ const x = gx(t); c.beginPath(); c.moveTo(x, mt); c.lineTo(x, H - mb); c.stroke(); c.fillText(+t.toFixed(2) + 's', x + 2, H - 5); }
  // playhead
  c.strokeStyle = '#ff5c6c'; c.beginPath(); c.moveTo(gx(time), 0); c.lineTo(gx(time), H); c.stroke();
  // curve (expression result faint, raw curve bright)
  if (L.expr && L.expr[graphProp]){ c.strokeStyle = '#a48bff55'; c.beginPath(); for (let x = ml; x <= W - mr; x += 2){ const y = gy(val(L, graphProp, GR.ix(x))); x === ml ? c.moveTo(x, y) : c.lineTo(x, y); } c.stroke(); }
  c.strokeStyle = '#4fe0b0'; c.lineWidth = 2; c.beginPath();
  for (let x = ml; x <= W - mr; x += 1.5){ const y = gy(rawVal(L, graphProp, GR.ix(x))); x === ml ? c.moveTo(x, y) : c.lineTo(x, y); }
  c.stroke(); c.lineWidth = 1;
  // handles
  for (let i = 0; i < a.length - 1; i++){
    const A = a[i], B = a[i+1]; if (A.hold || A.fn) continue;
    const dt = B.t - A.t, dv = B.v - A.v, pdv = Math.abs(dv) < 1e-6 ? (GR.v1 - GR.v0) * .25 : dv;
    const h1 = {x: gx(st + A.t + A.o[0] * dt), y: gy(A.v + A.o[1] * pdv)}, h2 = {x: gx(st + A.t + B.i[0] * dt), y: gy(A.v + B.i[1] * pdv)};
    const pa = {x: gx(st + A.t), y: gy(A.v)}, pb = {x: gx(st + B.t), y: gy(B.v)};
    c.strokeStyle = '#ffc94099'; c.beginPath(); c.moveTo(pa.x, pa.y); c.lineTo(h1.x, h1.y); c.moveTo(pb.x, pb.y); c.lineTo(h2.x, h2.y); c.stroke();
    for (const h of [h1, h2]){ c.beginPath(); c.arc(h.x, h.y, 5, 0, Math.PI * 2); c.fillStyle = '#ffc940'; c.fill(); }
    gHandles.push({kind: 'o', A, B, pdv, ...h1}, {kind: 'i', A, B, pdv, ...h2});
  }
  // keys
  a.forEach((f, i) => { const x = gx(st + f.t), y = gy(f.v); c.fillStyle = selK.has(f.id) ? '#4fa3ff' : '#fff'; c.fillRect(x - 5, y - 5, 10, 10); c.strokeStyle = '#000'; c.strokeRect(x - 5, y - 5, 10, 10); gKeys.push({f, i, x, y}); });
}
$('#gHead').addEventListener('click', e => { const b = e.target.closest('button'); if (!b) return; if (b.dataset.gp === '__fit'){ GR = null; } else { graphProp = b.dataset.gp; GR = null; } gHeadKey = ''; drawGraph(); });
gcv.addEventListener('pointerdown', e => {
  if (!GR || !graphProp) return;
  const r = gcv.getBoundingClientRect(), x = e.clientX - r.left, y = e.clientY - r.top, L = selL();
  gcv.setPointerCapture(e.pointerId); GR.lock = true;
  const h = gHandles.find(h => Math.hypot(h.x - x, h.y - y) < 16);
  if (h){ GD = {type:'h', h, L}; return; }
  const k = gKeys.find(k => Math.hypot(k.x - x, k.y - y) < 16);
  if (k){
    if (!e.shiftKey && !selK.has(k.f.id)) selK.clear(); selK.add(k.f.id);
    GD = {type:'k', k, L, a: L.kf[graphProp]}; renderKeybar(); drawGraph(); return;
  }
  GD = {type:'seek'}; if (playing) pause(); seek(GR.ix(x));
});
gcv.addEventListener('pointermove', e => {
  if (!GD) return;
  const r = gcv.getBoundingClientRect(), x = e.clientX - r.left, y = e.clientY - r.top;
  if (GD.type === 'seek'){ seek(GR.ix(x)); return; }
  const L = GD.L, st = start(L);
  if (GD.type === 'h'){
    const {A, B, pdv, kind} = GD.h, dt = B.t - A.t;
    const x01 = clamp((GR.ix(x) - st - A.t) / dt, 0, 1), y01 = (GR.iy(y) - A.v) / pdv;
    if (kind === 'o') A.o = [round1(x01 * 100) / 100, Math.round(y01 * 100) / 100]; else B.i = [round1(x01 * 100) / 100, Math.round(y01 * 100) / 100];
    A.fn = null;
  } else {
    const {k, a} = GD, f = k.f, i = a.indexOf(f), fe = 1 / P.fps;
    const lo = i > 0 ? a[i-1].t + fe : -Infinity, hi = i < a.length - 1 ? a[i+1].t - fe : Infinity;
    f.t = clamp(snapT(GR.ix(x) - st), lo, hi); f.v = round1(GR.iy(y)); GD.moved = true;
  }
  drawGraph(); requestRender();
});
gcv.addEventListener('pointerup', () => { if (GD && GD.type !== 'seek'){ commit(); renderTimeline(); refreshPanel(); } GD = null; if (GR) GR.lock = false; });

/* ===================== Layer ops ===================== */
function selectLayer(id){ sel = id; refreshPanel(); renderTimeline(); requestRender(); }
function addLayer(L, atTop = true){
  if (atTop){ const s = selL(); const i = s ? P.layers.indexOf(s) : 0; P.layers.splice(Math.max(0, i), 0, L); }
  else P.layers.push(L);
  sel = L.id; commit(); renderTimeline(); refreshPanel(); requestRender();
}
function fitMedia(L, mode){
  const m = media[L.style.mediaId]; if (!m) return;
  const f = mode === 'fill' ? Math.max(P.w / m.w, P.h / m.h) : Math.min(P.w / m.w, P.h / m.h);
  L.props.x = P.w / 2; L.props.y = P.h / 2; L.props.ax = L.props.ay = 0; L.props.scale = Math.round(f * 1000) / 10;
  delete L.kf.x; delete L.kf.y; delete L.kf.scale;
}
async function importFiles(files, kindHint){
  for (const f of files){
    const kind = kindHint || (f.type.startsWith('video') ? 'video' : f.type.startsWith('audio') ? 'audio' : 'image');
    const id = uid(); toast('Importing ' + f.name + '…');
    const m = await loadMediaMeta(id, f, kind, f.name);
    idb.set('media', id, {blob: f, kind, name: f.name});
    const L = makeLayer(kind, {mediaId: id, name: f.name.replace(/\.[^.]+$/, '').slice(0, 24), in: snapT(time)});
    if (kind !== 'image' && m.dur) L.out = Math.min(P.dur, L.in + m.dur);
    if (kind === 'image') L.out = P.dur;
    if (kind !== 'audio') fitMedia(L, kind === 'video' ? 'fill' : 'fit');
    addLayer(L, kind !== 'audio');
  }
}
$('#fileIn').onchange = e => { importFiles([...e.target.files]); e.target.value = ''; };
$('#audioIn').onchange = e => { importFiles([...e.target.files], 'audio'); e.target.value = ''; };
function cloneLayer(L){ const c = JSON.parse(JSON.stringify(L)); c.id = uid(); for (const k in c.kf) c.kf[k].forEach(f => f.id = uid()); return c; }
function layerAction(act){
  const L = selL(); if (!L) return;
  const i = P.layers.indexOf(L);
  if (act === 'delete'){ P.layers.splice(i, 1); P.layers.forEach(l => { if (l.parent === L.id) l.parent = null; }); if (els[L.id]){ els[L.id].pause(); delete els[L.id]; } sel = null; }
  if (act === 'dup'){ const c = cloneLayer(L); c.name = L.name + ' 2'; P.layers.splice(i, 0, c); sel = c.id; }
  if (act === 'up' && i > 0){ P.layers.splice(i, 1); P.layers.splice(i - 1, 0, L); }
  if (act === 'down' && i < P.layers.length - 1){ P.layers.splice(i, 1); P.layers.splice(i + 1, 0, L); }
  if (act === 'split'){
    if (time <= L.in + .05 || time >= L.out - .05) return toast('Put the playhead inside the layer to split it');
    const c = cloneLayer(L); c.offset = (L.offset || 0) + (time - L.in); c.in = time; L.out = time; P.layers.splice(i, 0, c); sel = c.id;
  }
  if (act === 'trimIn' && time < L.out - .05){ L.offset = (L.offset || 0) + (time - L.in); L.in = time; }
  if (act === 'trimOut' && time > L.in + .05) L.out = time;
  if (act === 'toTime'){ const len = L.out - L.in; L.in = time; L.out = time + len; }
  commit(); renderTimeline(); refreshPanel(); syncMedia(false); requestRender();
}
function setParent(L, pid){
  if (pid && wouldCycle(L, pid)) return toast("Can't parent a layer to its own child");
  const W = worldMatrix(L, time);
  L.parent = pid || null;
  const animated = ['x','y','scale','rotation'].some(k => L.kf[k] && L.kf[k].length);
  if (!animated){
    const loc = parentMatrix(L, time).inverse().multiply(W);
    const a = val(L, 'ax'), ay = val(L, 'ay'), m = loc.multiply(new DOMMatrix().translateSelf(a, ay));
    L.props.x = round1(m.e); L.props.y = round1(m.f); L.props.scale = round1(Math.hypot(m.a, m.b) * 100); L.props.rotation = round1(Math.atan2(m.b, m.a) * 180 / Math.PI);
  } else toast('Parented. Animated values are now relative to the parent.');
}

/* ===================== Compositions ===================== */
function renderCompBar(){
  const bar = $('#compBar'); bar.hidden = PROJ.comps.length < 2;
  if (bar.hidden) return;
  bar.innerHTML = PROJ.comps.map(C => `<button data-comp="${C.id}" class="${C === P ? 'on' : ''}">${C.id === PROJ.main ? '★ ' : '▤ '}${esc(C.name)}</button>`).join('');
}
$('#compBar').addEventListener('click', e => { const b = e.target.closest('[data-comp]'); if (b) switchComp(b.dataset.comp); });
function switchComp(id){
  const C = compById(id); if (!C || C === P) return;
  pause(); P = C; sel = null; selK.clear(); time = clamp(time, 0, P.dur); GR = null;
  view.z = 1; view.px = view.py = 0; renderAll(); syncMedia(false); save();
  toast('Editing comp: ' + C.name);
}
// Does comp C contain comp id (at any depth)?
function compUses(C, id, d = 0){
  return d < 8 && C.layers.some(L => L.type === 'comp' && (L.style.compId === id || (compById(L.style.compId) && compUses(compById(L.style.compId), id, d + 1))));
}
const compUsers = id => PROJ.comps.filter(C => C.layers.some(L => L.type === 'comp' && L.style.compId === id));
function newComp(o = {}){
  return {...newProject(), name: 'Comp ' + (PROJ.comps.length + 1), w: P.w, h: P.h, dur: P.dur, fps: P.fps, bg: P.bg,
    motionBlur: P.motionBlur, shutter: P.shutter, defEase: P.defEase, ...o};
}
function precomposeDialog(){
  if (!P.layers.length) return toast('No layers to pre-compose');
  const S = selL();
  overlay(`<b>Pre-compose</b><div class="hint">Move these layers into a new comp. It takes their place as one layer you can animate, mask and reuse.</div>
    <input type="text" id="pcName" value="${esc(S ? S.name + ' comp' : 'Pre-comp ' + PROJ.comps.length)}">
    <div class="pclist">${P.layers.map(L => `<label><input type="checkbox" data-pcid="${L.id}"${L.id === sel ? ' checked' : ''}> <span>${ICON[L.type]}</span> ${esc(L.name)}</label>`).join('')}</div>
    <div class="actions" style="justify-content:center"><button class="primary" id="doPc">Pre-compose</button><button id="closeOv">Cancel</button></div>`);
  $('#closeOv').onclick = closeOverlay;
  $('#doPc').onclick = () => {
    const ids = new Set($$('#ovBox [data-pcid]').filter(c => c.checked).map(c => c.dataset.pcid));
    if (!ids.size) return toast('Tick at least one layer');
    closeOverlay(); precompose(ids, $('#pcName').value.trim() || 'Pre-comp');
  };
}
function precompose(ids, name){
  const moved = P.layers.filter(l => ids.has(l.id));
  // links that would cross between the two comps are released, keeping each layer where it is now
  for (const L of P.layers) if (L.parent && ids.has(L.id) !== ids.has(L.parent)) setParent(L, '');
  P.layers.forEach((L, i) => { const above = P.layers[i - 1]; if (L.matte !== 'none' && above && ids.has(L.id) !== ids.has(above.id)) L.matte = 'none'; });
  const C = newComp({name}); C.layers = moved;
  const idx = P.layers.indexOf(moved[0]);
  P.layers = P.layers.filter(l => !ids.has(l.id));
  PROJ.comps.push(C);
  const CL = makeLayer('comp', {name, in: 0, compId: C.id}); CL.out = P.dur;
  P.layers.splice(idx, 0, CL); sel = CL.id;
  commit(); renderAll(); toast(`${moved.length} layer${moved.length > 1 ? 's' : ''} moved into "${name}". Double-tap it to open.`);
}
function nestComp(id){
  const C = compById(id); if (!C) return;
  if (C === P || compUses(C, P.id)) return toast("A comp can't contain itself");
  const L = makeLayer('comp', {name: C.name, compId: id}); L.out = Math.min(P.dur, L.in + C.dur);
  addLayer(L);
}
function cloneComp(C){
  const D = JSON.parse(JSON.stringify(C)); D.id = uid(); D.name = C.name + ' copy';
  const map = {}; D.layers.forEach(L => { map[L.id] = uid(); L.id = map[L.id]; for (const k in L.kf) L.kf[k].forEach(f => f.id = uid()); });
  D.layers.forEach(L => { if (L.parent) L.parent = map[L.parent] || null; });
  return D;
}
function compAction(act, id){
  const C = compById(id); if (!C) return;
  if (act === 'open') return switchComp(id);
  if (act === 'main'){ PROJ.main = id; commit(); renderCompBar(); refreshPanel(); return; }
  if (act === 'dup'){ PROJ.comps.push(cloneComp(C)); commit(); renderCompBar(); refreshPanel(); return; }
  if (act === 'del'){
    if (PROJ.comps.length < 2) return toast('A project needs at least one comp');
    const users = compUsers(id); if (users.length) return toast('Used in: ' + users.map(u => u.name).join(', ') + '. Delete those layers first.');
    PROJ.comps = PROJ.comps.filter(c => c !== C);
    if (PROJ.main === id) PROJ.main = PROJ.comps[0].id;
    if (P === C){ P = compById(PROJ.main); sel = null; selK.clear(); }
    commit(); renderAll(); return;
  }
}

/* ===================== Presets ===================== */
function base(L, k){ const a = L.kf[k]; return a && a.length ? a[a.length - 1].v : L.props[k]; }
const fe = () => 1 / P.fps;
function ensureFx(L, id){ if (!L.fx.includes(id)) L.fx.push(id); }
function textAnim(cfg, per){ return L => {
  L.style.anim = {on: true, order: 'ltr', spread: 4, y: 0, x: 0, scale: 100, rot: 0, opacity: 0, ...cfg};
  const lay = layoutText(L.style, L.props.tracking), N = cfg.order === 'words' ? lay.words : lay.n;
  delete L.kf.tAnim; kfs(L, 'tAnim', [[L.in, 0, 'linear'], [L.in + Math.max(.5, N * per + .35), 100]]);
}; }
const PRESETS = [
  {g:'In', n:'Fade In', f: L => { const a = L.in, o = base(L, 'opacity'); kfs(L, 'opacity', [[a, 0, 'easeOut'], [a + .5, o]]); }},
  {g:'In', n:'Slide Up', f: L => { const a = L.in, y = base(L, 'y'), o = base(L, 'opacity'); kfs(L, 'y', [[a, y + 260, 'expoOut'], [a + .7, y]]); kfs(L, 'opacity', [[a, 0, 'easeOut'], [a + .35, o]]); }},
  {g:'In', n:'Slide Down', f: L => { const a = L.in, y = base(L, 'y'), o = base(L, 'opacity'); kfs(L, 'y', [[a, y - 260, 'expoOut'], [a + .7, y]]); kfs(L, 'opacity', [[a, 0, 'easeOut'], [a + .35, o]]); }},
  {g:'In', n:'From Left', f: L => { const a = L.in, x = base(L, 'x'); kfs(L, 'x', [[a, x - P.w, 'expoOut'], [a + .7, x]]); }},
  {g:'In', n:'From Right', f: L => { const a = L.in, x = base(L, 'x'); kfs(L, 'x', [[a, x + P.w, 'expoOut'], [a + .7, x]]); }},
  {g:'In', n:'Pop', f: L => { const a = L.in, s = base(L, 'scale'), o = base(L, 'opacity'); kfs(L, 'scale', [[a, 0, 'backOut'], [a + .45, s]]); kfs(L, 'opacity', [[a, 0, 'linear'], [a + .12, o]]); }},
  {g:'In', n:'Elastic Pop', f: L => { const a = L.in, s = base(L, 'scale'); kfs(L, 'scale', [[a, 0, 'elastic'], [a + 1, s]]); }},
  {g:'In', n:'Zoom In', f: L => { const a = L.in, s = base(L, 'scale'), o = base(L, 'opacity'); kfs(L, 'scale', [[a, s * 1.8, 'expoOut'], [a + .7, s]]); kfs(L, 'opacity', [[a, 0, 'easeOut'], [a + .3, o]]); }},
  {g:'In', n:'Zoom Blur In', visual:true, f: L => { const a = L.in, s = base(L, 'scale'); ensureFx(L, 'blur'); kfs(L, 'scale', [[a, s * 1.4, 'expoOut'], [a + .6, s]]); kfs(L, 'blur', [[a, 50, 'expoOut'], [a + .5, 0]]); }},
  {g:'In', n:'Blur In', visual:true, f: L => { const a = L.in, o = base(L, 'opacity'); ensureFx(L, 'blur'); kfs(L, 'blur', [[a, 40, 'easeOut'], [a + .7, 0]]); kfs(L, 'opacity', [[a, 0, 'easeOut'], [a + .4, o]]); }},
  {g:'In', n:'Spin In', f: L => { const a = L.in, s = base(L, 'scale'), r = base(L, 'rotation'); kfs(L, 'rotation', [[a, r - 180, 'expoOut'], [a + .8, r]]); kfs(L, 'scale', [[a, 0, 'expoOut'], [a + .8, s]]); }},
  {g:'In', n:'Swing In', f: L => { const a = L.in, r = base(L, 'rotation'), o = base(L, 'opacity'); kfs(L, 'rotation', [[a, r - 25, 'elastic'], [a + 1.1, r]]); kfs(L, 'opacity', [[a, 0, 'easeOut'], [a + .2, o]]); }},
  {g:'In', n:'Drop Bounce', f: L => { const a = L.in, y = base(L, 'y'); kfs(L, 'y', [[a, y - P.h * .6, 'bounce'], [a + 1, y]]); }},
  {g:'Out', n:'Fade Out', f: L => { const b = L.out - fe(), o = base(L, 'opacity'); kfs(L, 'opacity', [[b - .5, o, 'easeIn'], [b, 0]]); }},
  {g:'Out', n:'Slide Out Up', f: L => { const b = L.out - fe(), y = val(L, 'y', b - .6), o = val(L, 'opacity', b - .6); kfs(L, 'y', [[b - .6, y, 'expoIn'], [b, y - 300]]); kfs(L, 'opacity', [[b - .4, o, 'easeIn'], [b, 0]]); }},
  {g:'Out', n:'Shrink Out', f: L => { const b = L.out - fe(), s = val(L, 'scale', b - .45); kfs(L, 'scale', [[b - .45, s, 'backIn'], [b, 0]]); }},
  {g:'Out', n:'Zoom Out', f: L => { const b = L.out - fe(), s = val(L, 'scale', b - .5), o = val(L, 'opacity', b - .5); kfs(L, 'scale', [[b - .5, s, 'expoIn'], [b, s * 2]]); kfs(L, 'opacity', [[b - .3, o, 'easeIn'], [b, 0]]); }},
  {g:'Out', n:'Blur Out', visual:true, f: L => { const b = L.out - fe(), o = val(L, 'opacity', b - .6); ensureFx(L, 'blur'); kfs(L, 'blur', [[b - .6, 0, 'easeIn'], [b, 40]]); kfs(L, 'opacity', [[b - .5, o, 'easeIn'], [b, 0]]); }},
  {g:'Out', n:'Spin Out', f: L => { const b = L.out - fe(), r = val(L, 'rotation', b - .6), s = val(L, 'scale', b - .6); kfs(L, 'rotation', [[b - .6, r, 'expoIn'], [b, r + 180]]); kfs(L, 'scale', [[b - .6, s, 'expoIn'], [b, 0]]); }},
  {g:'Loop', n:'Wiggle', f: L => { L.expr.x = 'wiggle(2, 25)'; L.expr.y = 'wiggle(2, 25)'; }},
  {g:'Loop', n:'Shake', f: L => { L.expr.x = 'wiggle(14, 10)'; L.expr.y = 'wiggle(14, 10)'; L.expr.rotation = 'wiggle(10, 2)'; }},
  {g:'Loop', n:'Float', f: L => { L.expr.y = 'value + sin(time * 2.5) * 22'; }},
  {g:'Loop', n:'Pulse', f: L => { L.expr.scale = 'value * (1 + 0.06 * sin(time * PI * 2))'; }},
  {g:'Loop', n:'Swing', f: L => { L.expr.rotation = 'value + sin(time * 3) * 8'; }},
  {g:'Loop', n:'Spin Forever', f: L => { L.expr.rotation = 'value + time * 90'; }},
  {g:'Loop', n:'Flicker', f: L => { L.expr.opacity = 'clamp(wiggle(10, 60), 0, 100)'; }},
  {g:'Loop', n:'Bounce Loop', f: L => { const a = L.in, y = base(L, 'y'); delete L.kf.y; kfs(L, 'y', [[a, y, 'easyEase'], [a + .45, y - 70, 'easyEase']]); L.expr.y = "loopOut('pingpong')"; }},
  {g:'Loop', n:'Clear Expressions', f: L => { L.expr = {}; }},
  {g:'Text', n:'Typewriter', text:true, f: L => { const a = L.in, n = L.style.text.length; kfs(L, 'reveal', [[a, 0, 'linear'], [a + Math.max(.5, n * .06), 100]]); }},
  {g:'Text', n:'Letters Rise', text:true, f: textAnim({y: 90, spread: 4}, .045)},
  {g:'Text', n:'Letters Pop', text:true, f: textAnim({scale: 0, spread: 3}, .05)},
  {g:'Text', n:'Letters Drop', text:true, f: textAnim({y: -140, rot: -30, spread: 3}, .05)},
  {g:'Text', n:'Letters Spin', text:true, f: textAnim({rot: 180, scale: 0, spread: 3}, .05)},
  {g:'Text', n:'Fade by Letter', text:true, f: textAnim({spread: 8}, .04)},
  {g:'Text', n:'Random Flicker', text:true, f: textAnim({order: 'random', spread: 1.5}, .04)},
  {g:'Text', n:'Center Out', text:true, f: textAnim({order: 'center', scale: 0, spread: 3}, .04)},
  {g:'Text', n:'Word by Word', text:true, f: textAnim({order: 'words', y: 60, spread: 1.2}, .22)},
  {g:'Text', n:'Tracking In', text:true, f: L => { const a = L.in, tr = base(L, 'tracking'), o = base(L, 'opacity'); kfs(L, 'tracking', [[a, tr + 60, 'expoOut'], [a + 1.2, tr]]); kfs(L, 'opacity', [[a, 0, 'easeOut'], [a + .5, o]]); }},
  {g:'Shape', n:'Draw On', shape:true, f: L => { if (!L.style.strokeW){ L.style.strokeW = 10; L.style.fillOn = false; } const a = L.in; delete L.kf.trimEnd; kfs(L, 'trimEnd', [[a, 0, 'expoInOut'], [a + 1.2, 100]]); }},
  {g:'Shape', n:'Draw Off', shape:true, f: L => { if (!L.style.strokeW){ L.style.strokeW = 10; L.style.fillOn = false; } const b = L.out - fe(); delete L.kf.trimStart; kfs(L, 'trimStart', [[b - 1, 0, 'expoInOut'], [b, 100]]); }},
  {g:'Shape', n:'Grow From Middle', shape:true, f: L => { if (!L.style.strokeW){ L.style.strokeW = 10; L.style.fillOn = false; } const a = L.in; kfs(L, 'trimStart', [[a, 50, 'expoOut'], [a + 1, 0]]); kfs(L, 'trimEnd', [[a, 50, 'expoOut'], [a + 1, 100]]); }},
];
function presetOk(p, L){
  if (L.type === 'audio') return false;
  if (p.text) return L.type === 'text';
  if (p.shape) return ['rect','ellipse','path'].includes(L.type);
  if (p.visual) return L.type !== 'null' && L.type !== 'adjust';
  if (L.type === 'adjust') return p.g === 'Loop' && /Flicker|Clear/.test(p.n);
  if (L.type === 'null') return !/Fade|Flicker|Blur/.test(p.n);
  return true;
}
function curveSvg(id){
  const c = CURVES[id] ? CURVES[id].c : null, X = x => 4 + x * 32, Y = y => 34 - y * 28;
  let d;
  if (c) d = `M${X(0)},${Y(0)} C${X(c[0])},${Y(c[1])} ${X(c[2])},${Y(c[3])} ${X(1)},${Y(1)}`;
  else { d = ''; for (let i = 0; i <= 30; i++){ const x = i / 30; d += (i ? 'L' : 'M') + X(x) + ',' + Y(EASEFN[id](x)); } }
  return `<svg viewBox="0 0 40 40" overflow="visible"><path d="M4,34 L36,34" stroke="#333" /><path d="${d}" fill="none" stroke="#4fe0b0" stroke-width="2.5"/></svg>`;
}
function savePreset(L){
  const name = $('#presetName') ? $('#presetName').value.trim() : '';
  if (!name) return toast('Give the preset a name');
  const rel = {};
  for (const k in L.kf) rel[k] = L.kf[k].map(f => ({...f, t: f.t + start(L) - L.in}));
  userPresets.push({id: uid(), name, kf: rel, expr: {...L.expr}, fx: L.fx.slice(), fxc: {...L.fxc}, anim: L.style.anim ? {...L.style.anim} : null, type: L.type});
  idb.set('kv', 'userPresets', JSON.stringify(userPresets)); closeOverlay(); toast('Preset saved'); refreshPanel();
}
function applyUserPreset(L, up){
  for (const k in up.kf){ if (!applies(L, k) && !(PROPS[k].grp.startsWith('fx:') && up.fx.includes(PROPS[k].grp.slice(3))) && !(k === 'tAnim' && up.anim)) continue; delete L.kf[k]; L.kf[k] = up.kf[k].map(f => ({...f, id: uid(), t: f.t + L.in - start(L)})); }
  Object.assign(L.expr, up.expr); up.fx.forEach(id => ensureFx(L, id)); Object.assign(L.fxc, up.fxc);
  if (up.anim && L.type === 'text') L.style.anim = {...up.anim};
  for (const k in L.kf) if (!applies(L, k)) delete L.kf[k];
}

/* ===================== Panels ===================== */
function openTab(t){ tab = t; panel.classList.remove('closed'); $$('#tabs button').forEach(b => b.classList.toggle('on', b.dataset.tab === tab)); refreshPanel(); }
$$('#tabs button').forEach(b => b.onclick = () => {
  if (b.dataset.tab === tab && !panel.classList.contains('closed') && innerWidth < 900){ panel.classList.add('closed'); $$('#tabs button').forEach(x => x.classList.remove('on')); return; }
  openTab(b.dataset.tab);
});
const fld = (label, html) => `<div class="field"><label>${label}</label><div class="grow">${html}</div></div>`;
const sIn = (k, v, type = 'text', extra = '') => `<input type="${type}" data-st="${k}" value="${esc(v)}" ${extra}>`;
const sRng = (k, v, min, max, step = 1, attr = 'data-st') => `<input type="range" ${attr}="${k}" min="${min}" max="${max}" step="${step}" value="${v}">`;
const sChk = (k, on, label, attr = 'data-st') => `<label style="display:flex;gap:5px;align-items:center;font-size:13px"><input type="checkbox" ${attr}="${k}" ${on ? 'checked' : ''}> ${label}</label>`;
function sliderRange(k){
  const d = PROPS[k];
  if (k === 'x') return [-P.w * .5, P.w * 1.5]; if (k === 'y') return [-P.h * .5, P.h * 1.5];
  if (k === 'ax' || k === 'ay') return [-1000, 1000];
  if (d.r) return d.r; return [d.min ?? -500, d.max ?? 500];
}
const EXPR_EX = ['wiggle(2, 30)', "loopOut('cycle')", "loopOut('pingpong')", 'value + time * 90', 'value + sin(time * 3) * 20', 'linear(time, 0, 2, 0, 100)', 'random(0, 100)'];
function propRow(L, k){
  const d = PROPS[k], v = val(L, k), has = !!(L.kf[k] && L.kf[k].length), i = kfIndex(L, k), ex = L.expr && L.expr[k], open = ex || exprOpen.has(L.id + k);
  const [mn, mx] = sliderRange(k);
  return `<div class="prop" data-k="${k}">
    <div class="top"><button class="sw${has ? ' on' : ''}" data-act="sw" title="Stopwatch: animate this">⏱</button>
      <span class="lbl">${d.label}${d.u ? ' ' + d.u : ''}</span>
      <button data-act="prev" title="Previous keyframe (J)" ${has ? '' : 'disabled'}>◀</button>
      <button class="kfb${i >= 0 ? ' on' : ''}" data-act="kf" title="Add / remove keyframe here">◆</button>
      <button data-act="next" title="Next keyframe (K)" ${has ? '' : 'disabled'}>▶</button>
      <button class="exb${open ? ' on' : ''}" data-act="ex" title="Expression">=</button>
      <input type="number" step="${d.step}" value="${round1(v)}"></div>
    <input type="range" min="${mn}" max="${mx}" step="${d.step}" value="${v}">
    ${open ? `<textarea data-expr="${k}" placeholder="Expression, e.g. wiggle(2, 30)" spellcheck="false">${esc(ex || '')}</textarea>
      <div class="chips">${EXPR_EX.map(x => `<button data-exins="${esc(x)}">${esc(x)}</button>`).join('')}</div>
      ${exprErr[L.id + k] ? `<div class="err">⚠ ${esc(exprErr[L.id + k])}</div>` : ''}` : ''}
  </div>`;
}
function refreshPanel(){
  const L = selL();
  if (tab === 'add') panel.innerHTML = addPanel();
  else if (!L && tab !== 'project') panel.innerHTML = `<div class="hint">${{props:'Select a layer to animate it: tap it on the canvas or in the timeline.', fx:'Select a layer to add effects.', layer:'Select a layer to edit it.', presets:'Select a layer, then tap a preset.'}[tab]}</div>` + (tab === 'presets' ? curvesSection() : '');
  else if (tab === 'props') panel.innerHTML = animatePanel(L);
  else if (tab === 'fx') panel.innerHTML = fxPanel(L);
  else if (tab === 'layer') panel.innerHTML = layerPanel(L);
  else if (tab === 'presets') panel.innerHTML = presetPanel(L);
  else if (tab === 'project') panel.innerHTML = projectPanel();
}
function refreshPanelValues(){
  const L = selL();
  $$('.row.prop', tlInner).forEach(r => { const l = L_(r.dataset.lid), sv = r.querySelector('.sv'); if (l && sv) sv.textContent = fmtV(r.dataset.p, val(l, r.dataset.p)); });
  if (!L) return;
  $$('#panel .prop').forEach(row => {
    const k = row.dataset.k, v = val(L, k), n = row.querySelector('input[type=number]'), s = row.querySelector('input[type=range]');
    if (n && document.activeElement !== n) n.value = round1(v);
    if (s && document.activeElement !== s) s.value = v;
    const kb = row.querySelector('.kfb'); if (kb) kb.classList.toggle('on', kfIndex(L, k) >= 0);
  });
}
function addPanel(){
  const b = (id, ic, label) => `<button data-add="${id}"><span class="ic">${ic}</span>${label}</button>`;
  return `<h4>New layer</h4><div class="grid">
    ${b('text','T','Text')}${b('title','𝐓','Big Title')}${b('rect','▭','Rectangle')}${b('ellipse','◯','Ellipse')}
    ${b('pen','✒','Pen Shape')}${b('brush','〰','Brush')}${b('media','▣','Photo / Video')}${b('audio','♪','Music')}
    ${b('solid','▦','Background')}${b('null','⌖','Null Object')}${b('adjust','◐','Adjustment')}</div>
  <h4>Compositions</h4><div class="grid">${b('precomp','▤','Pre-compose…')}${b('newcomp','＋','New comp')}${PROJ.comps.filter(C => C !== P && !compUses(C, P.id)).map(C => `<button data-nest="${C.id}"><span class="ic">▤</span>${esc(C.name)}</button>`).join('')}</div>
  <h4>Templates</h4><div class="grid">${b('tplIntro','✦','Reel Intro')}${b('tplLower','▭','Name Strip')}${b('tplCaption','💬','Caption')}${b('tplCircle','◎','Ring Reveal')}</div>
  <div class="hint">Tip: the tools on the left of the viewer draw directly on the canvas (V select, Q shape, G pen, B brush, T text).</div>`;
}
function animatePanel(L){
  if (L.type === 'audio') return `<div class="hint">Audio layers have no visual properties. Set the volume in the Layer tab.</div>`;
  const groups = {};
  for (const k of Object.keys(PROPS)) if (applies(L, k) && !PROPS[k].grp.startsWith('fx:')) (groups[PROPS[k].grp] = groups[PROPS[k].grp] || []).push(k);
  return `<div class="hint" style="padding-top:0"><b>${esc(L.name)}</b> at ${tc(time, P.fps)}. Tap ⏱ to start animating a property, then move the playhead and change the value. Each change adds a keyframe.</div>` +
    Object.entries(groups).map(([g, ks]) => `<h4>${g}</h4>` + ks.map(k => propRow(L, k)).join('')).join('') +
    `<div class="actions"><button data-act="clearAnim">Remove all keyframes</button><button data-act="easeAll">Easy Ease all keys</button></div>`;
}
function fxPanel(L){
  if (L.type === 'audio' || L.type === 'null') return `<div class="hint">Effects can't be added to ${L.type === 'null' ? 'a null object' : 'an audio layer'}.</div>`;
  const avail = Object.entries(FX).filter(([id]) => !L.fx.includes(id));
  return (L.type === 'adjust' ? `<div class="hint" style="padding-top:0">Effects on this adjustment layer apply to every layer below it.</div>` : '') +
    L.fx.map(id => { const F = FX[id]; return `<div class="fxcard"><div class="hd"><span>${F.name}</span>${F.color ? `<input type="color" data-fxc="${F.color}" value="${L.fxc[F.color]}">` : ''}<button data-fxup="${id}" title="Move up">↑</button><button data-rmfx="${id}" title="Remove">✕</button></div>${Object.keys(PROPS).filter(k => PROPS[k].grp === 'fx:' + id).map(k => propRow(L, k)).join('')}</div>`; }).join('') +
    (avail.length ? `<h4>Add effect</h4><div class="grid">${avail.map(([id, F]) => `<button data-addfx="${id}">${F.name}</button>`).join('')}</div>` : '');
}
function layerPanel(L){
  const st = L.style, i = P.layers.indexOf(L);
  let h = fld('Name', `<input type="text" data-name value="${esc(L.name)}" style="width:100%">`);
  h += fld('Label', `<div class="sw8">${LABELS.map((c, j) => `<button data-label="${j}" class="${L.label === j ? 'on' : ''}" style="background:${c}"></button>`).join('')}</div>`);
  h += `<h4>Switches</h4><div class="seg">
    <button data-swt="hidden" class="${L.hidden ? '' : 'on'}">👁 Visible</button><button data-swt="solo" class="${L.solo ? 'on' : ''}">◉ Solo</button>
    <button data-swt="locked" class="${L.locked ? 'on' : ''}">🔒 Lock</button><button data-swt="mb" class="${L.mb ? 'on' : ''}">≋ Motion blur</button></div>`;
  if (L.type !== 'audio' && L.type !== 'adjust'){
    h += fld('Parent', `<select data-parent style="width:100%"><option value="">None</option>${P.layers.filter(o => o.id !== L.id && o.type !== 'audio' && !wouldCycle(L, o.id)).map(o => `<option value="${o.id}"${o.id === L.parent ? ' selected' : ''}>${P.layers.indexOf(o) + 1}. ${esc(o.name)}</option>`).join('')}</select>`);
    if (i > 0) h += fld('Track matte', `<select data-matte style="width:100%"><option value="none">None</option><option value="alpha"${L.matte === 'alpha' ? ' selected' : ''}>Alpha matte: ${esc(P.layers[i-1].name)}</option><option value="alphaInv"${L.matte === 'alphaInv' ? ' selected' : ''}>Alpha inverted: ${esc(P.layers[i-1].name)}</option></select>`);
    if (L.type !== 'null') h += fld('Blend mode', `<select data-blend style="width:100%">${Object.entries(BLENDS).map(([k, n]) => `<option value="${k}"${k === L.blend ? ' selected' : ''}>${n}</option>`).join('')}</select>`);
  }
  if (L.type === 'text'){
    h += `<h4>Text</h4><div class="field"><textarea data-st="text">${esc(st.text)}</textarea></div>`;
    h += fld('Font', `<select data-st="font" style="width:100%">${FONTS.map(f => `<option value='${f}'${f === st.font ? ' selected' : ''}>${f.split(',')[0].replace(/"/g, '')}</option>`).join('')}</select>`);
    h += fld('Weight', `<select data-st="weight">${[300,400,600,800,900].map(w => `<option${w == st.weight ? ' selected' : ''}>${w}</option>`).join('')}</select>`);
    h += fld('Size', sRng('size', st.size, 12, 600));
    h += fld('Line height', sRng('lineH', st.lineH, .6, 2.5, .05));
    h += fld('Align', `<div class="seg">${['left','center','right'].map(a => `<button data-align="${a}" class="${st.align === a ? 'on' : ''}">${a}</button>`).join('')}</div>`);
    h += fld('Fill', sIn('color', st.color, 'color'));
    h += fld('Stroke', sIn('stroke', st.stroke, 'color') + sRng('strokeW', st.strokeW, 0, 40));
    h += fld('Box', sChk('bgOn', st.bgOn, 'on') + sIn('bgColor', st.bgColor, 'color'));
    if (st.bgOn) h += fld('Box padding', sRng('bgPad', st.bgPad, 0, 120)) + fld('Box corners', sRng('bgRadius', st.bgRadius, 0, 120));
    const A = st.anim;
    h += `<h4>Text animator (per letter)</h4>` + fld('Enabled', sChk('on', A.on, 'animate each letter', 'data-an'));
    if (A.on){
      h += fld('Order', `<select data-an="order">${[['ltr','Left to right'],['rtl','Right to left'],['center','From center'],['random','Random'],['words','Word by word']].map(([v, n]) => `<option value="${v}"${A.order === v ? ' selected' : ''}>${n}</option>`).join('')}</select>`);
      h += fld('Smoothness', sRng('spread', A.spread, .5, 20, .5, 'data-an')) + fld('Offset Y', sRng('y', A.y, -400, 400, 1, 'data-an')) + fld('Offset X', sRng('x', A.x, -400, 400, 1, 'data-an'));
      h += fld('Scale %', sRng('scale', A.scale, 0, 300, 1, 'data-an')) + fld('Rotation', sRng('rot', A.rot, -360, 360, 1, 'data-an')) + fld('Opacity %', sRng('opacity', A.opacity, 0, 100, 1, 'data-an'));
      h += `<div class="hint">Letters start from these values. Animate <b>Animator %</b> from 0 to 100 in the Animate tab, or use a Text preset.</div>`;
    }
  }
  if (L.type === 'rect' || L.type === 'ellipse' || L.type === 'path'){
    h += `<h4>Shape</h4>`;
    if (L.type !== 'path') h += fld('Size', `W ${sIn('w', st.w, 'number', 'style="width:80px"')} H ${sIn('h', st.h, 'number', 'style="width:80px"')}`);
    if (L.type === 'rect') h += fld('Roundness', sRng('radius', st.radius, 0, 600));
    if (L.type === 'path') h += fld('Path', sChk('closed', st.closed, 'closed') + sChk('smooth', st.smooth, 'smooth curve') + `<span class="hint">${st.points.length} points</span>`);
    h += fld('Fill', sChk('fillOn', st.fillOn, '') + sIn('fill', st.fill, 'color') + sChk('grad', !!st.fill2, 'gradient', 'data-x') + (st.fill2 ? sIn('fill2', st.fill2, 'color') : ''));
    h += fld('Stroke', sIn('stroke', st.stroke, 'color') + sRng('strokeW', st.strokeW, 0, 80));
    h += fld('Dashes', sRng('dash', st.dash || 0, 0, 120)) + fld('Line caps', `<div class="seg">${['round','butt','square'].map(c => `<button data-cap="${c}" class="${st.cap === c ? 'on' : ''}">${c}</button>`).join('')}</div>`);
  }
  if (L.type === 'image' || L.type === 'video') h += `<h4>Media</h4>` + fld('Fit', `<div class="seg"><button data-fit="fit">Fit</button><button data-fit="fill">Fill frame</button></div>`) + fld('Rounded', sRng('radius', st.radius || 0, 0, 800));
  if (L.type === 'video' || L.type === 'audio') h += fld('Volume', sRng('volume', st.volume ?? 100, 0, 100));
  if (L.type === 'null') h += `<div class="hint">Set other layers' Parent to this null to move, scale or rotate them together.</div>`;
  if (L.type === 'comp'){ const C = compById(st.compId); h += `<h4>Comp</h4><div class="hint" style="padding:0 0 4px">${C ? `${esc(C.name)} · ${C.w}×${C.h} · ${C.dur}s · ${C.layers.length} layers` : 'Missing comp'}</div><div class="actions"><button class="primary" data-opencomp="${esc(st.compId)}">Open comp ↗</button></div>`; }
  if (maskable(L)){
    const M = L.masks || [];
    h += `<h4>Masks</h4>` + (M.length ? M.map((m, j) => `<div class="upre"><span>Mask ${j + 1} · ${m.pts.length} pts</span><select data-mmode="${j}"><option value="add">Add</option><option value="sub"${m.mode === 'sub' ? ' selected' : ''}>Subtract</option></select><button data-mdel="${j}" title="Delete mask">✕</button></div>`).join('')
      : `<div class="hint" style="padding:0 0 4px">With this layer selected, draw on it with the rectangle, ellipse or pen tool to cut a mask, or add one here.</div>`);
    h += `<div class="actions"><button data-madd="rect">＋ Rectangle mask</button><button data-madd="ellipse">＋ Ellipse mask</button></div>`;
    if (M.length) h += fld('Inverted', sChk('maskInv', L.maskInv, 'show outside the mask', 'data-lx')) + `<div class="hint">Drag the yellow points on the canvas to reshape. Feather, Expansion and Mask opacity can be animated in the Animate tab.</div>`;
  }
  if (L.type !== 'audio' && L.type !== 'adjust' && ((L.kf.x && L.kf.x.length > 1) || (L.kf.y && L.kf.y.length > 1))){
    const curved = !L.linPath, ok = sameTimes(L.kf.x, L.kf.y);
    h += fld('Motion path', `<div class="seg"><button data-mpath="curved" class="${curved ? 'on' : ''}">⤳ Curved</button><button data-mpath="straight" class="${curved ? '' : 'on'}">→ Straight</button></div>`);
    if (curved && !ok) h += `<div class="hint">Curves need X and Y keyframes at the same times. Turn on the X stopwatch with Y, or drag the layer to add both.</div>`;
  }
  h += `<h4>Timing</h4><div class="hint" style="padding:0 0 4px">In ${tc(L.in, P.fps)} → Out ${tc(L.out, P.fps)}</div>
    <div class="actions"><button data-la="trimIn">[ Trim in here</button><button data-la="trimOut">Trim out here ]</button><button data-la="toTime">⇤ Move to playhead</button><button data-la="split">✂ Split</button></div>
    <h4>Layer</h4><div class="actions"><button data-la="up">↑ Forward</button><button data-la="down">↓ Backward</button><button data-la="dup">⧉ Duplicate</button><button data-savepre>★ Save as preset</button><button data-la="delete" style="color:var(--danger)">🗑 Delete</button></div>`;
  return h;
}
function curvesSection(){
  return `<h4>Easing curves (apply to selected keys, or to all keys of the layer)</h4><div class="grid">${[...Object.keys(CURVES), 'bounce', 'elastic'].map(id => `<button data-curve="${id}">${curveSvg(id)}${CURVES[id] ? CURVES[id].name : id[0].toUpperCase() + id.slice(1)}</button>`).join('')}</div>`;
}
function presetPanel(L){
  const groups = {In:'Animate in (from layer start)', Out:'Animate out (at layer end)', Loop:'Loops and wiggles (expressions)', Text:'Text', Shape:'Shape'};
  let h = `<div class="hint" style="padding-top:0">Applying to <b>${esc(L.name)}</b>. Presets add real keyframes you can fine-tune in the timeline and graph editor.</div>`;
  for (const [g, title] of Object.entries(groups)){
    const list = PRESETS.map((p, i) => [p, i]).filter(([p]) => p.g === g && presetOk(p, L));
    if (list.length) h += `<h4>${title}</h4><div class="grid">${list.map(([p, i]) => `<button data-preset="${i}">${p.n}</button>`).join('')}</div>`;
  }
  h += curvesSection();
  h += `<h4>My presets</h4>` + (userPresets.length ? userPresets.map(u => `<div class="upre"><span>★ ${esc(u.name)}</span><button data-upre="${u.id}">Apply</button><button data-updel="${u.id}">✕</button></div>`).join('') : `<div class="hint">Animate a layer, then use <b>★ Save as preset</b> in the Layer tab to reuse it.</div>`);
  h += `<div class="actions"><button data-act="clearAnim">Remove all keyframes</button></div>`;
  return h;
}
const ASPECTS = [['9:16 Reel', 1080, 1920], ['4:5 Post', 1080, 1350], ['1:1 Square', 1080, 1080], ['16:9 YouTube', 1920, 1080]];
function projectPanel(){
  const list = PROJ.comps.map(C => `<div class="upre${C === P ? ' cur' : ''}"><span>${C.id === PROJ.main ? '★' : '▤'} ${esc(C.name)} <small>${C.w}×${C.h} · ${C.dur}s</small></span>${C === P ? '<b class="tag">editing</b>' : `<button data-cact="open" data-cid="${C.id}">Open</button>`}<button data-cact="dup" data-cid="${C.id}" title="Duplicate">⧉</button>${C.id === PROJ.main ? '' : `<button data-cact="main" data-cid="${C.id}" title="Make main comp">★</button>`}${PROJ.comps.length > 1 ? `<button data-cact="del" data-cid="${C.id}" title="Delete">✕</button>` : ''}</div>`).join('');
  return `<h4>Comps in this project</h4>${list}<div class="actions"><button data-add="newcomp">＋ New comp</button><button data-add="precomp">▤ Pre-compose…</button></div>` +
    fld('Comp name', `<input type="text" data-proj="name" value="${esc(P.name)}" style="width:100%">`) +
    `<h4>Format</h4><div class="seg">${ASPECTS.map(([n, w, h]) => `<button data-aspect="${w}x${h}" class="${P.w === w && P.h === h ? 'on' : ''}">${n}</button>`).join('')}</div>` +
    fld('Duration (s)', `<input type="number" data-proj="dur" min="1" max="300" step="0.5" value="${P.dur}" style="width:90px">`) +
    fld('Frame rate', `<div class="seg">${[24, 25, 30, 60].map(f => `<button data-fps="${f}" class="${P.fps === f ? 'on' : ''}">${f}</button>`).join('')}</div>`) +
    fld('Background', `<input type="color" data-proj="bg" value="${P.bg}">`) +
    `<h4>Rendering</h4>` + fld('Motion blur', sChk('motionBlur', P.motionBlur, 'enabled', 'data-pc')) +
    fld('Shutter angle', `<input type="range" data-proj="shutter" min="45" max="360" step="15" value="${P.shutter}"> <span class="hint">${P.shutter}°</span>`) +
    fld('New keyframes', `<div class="seg"><button data-defease="easyEase" class="${P.defEase === 'easyEase' ? 'on' : ''}">Easy Ease</button><button data-defease="linear" class="${P.defEase === 'linear' ? 'on' : ''}">Linear</button></div>`) +
    `<h4>Output</h4><div class="actions"><button class="primary" data-pa="export">⬇ Export video</button><button data-pa="png">Save frame (PNG)</button></div>
     <div class="hint">Export renders the comp you are editing (${esc(P.name)}).</div>
     <h4>Project</h4><div class="actions"><button data-pa="new" style="color:var(--danger)">New empty project</button><button data-pa="demo">Load demo</button></div>
     <h4>Shortcuts (keyboard)</h4><div class="hint">Space play · V/H/Y/Q/G/B/T tools · F9 easy ease · J/K previous/next keyframe · U animated props · Ctrl+D duplicate · Ctrl+Shift+D split · Alt+[ / Alt+] trim · Ctrl+C/V keys · Delete · ←/→ frame step</div>
     <div class="hint">Your work saves automatically on this device.</div>`;
}

/* ---------- panel events ---------- */
panel.addEventListener('click', e => {
  const b = e.target.closest('button'); if (!b) return;
  const L = selL(), d = b.dataset;
  if (d.add) return addFromPanel(d.add);
  if (d.nest) return nestComp(d.nest);
  if (d.cact) return compAction(d.cact, d.cid);
  if (d.opencomp) return switchComp(d.opencomp);
  if (d.madd){ const b2 = bounds(L), w = b2.w * .7, h2 = b2.h * .7; return addMask(L, boxPts(d.madd, b2.x + b2.w * .15, b2.y + b2.h * .15, w, h2).map(q => q.map(round1))); }
  if (d.mdel !== undefined){ L.masks.splice(+d.mdel, 1); commit(); renderTimeline(); refreshPanel(); requestRender(); return; }
  if (d.mpath){ L.linPath = d.mpath === 'straight'; commit(); refreshPanel(); requestRender(); return; }
  if (d.la) return layerAction(d.la);
  if (d.preset){ PRESETS[+d.preset].f(L); commit(); renderTimeline(); requestRender(); refreshPanel(); toast(PRESETS[+d.preset].n + ' added'); if (!playing){ seek(Math.max(0, PRESETS[+d.preset].g === 'Out' ? L.out - 1.2 : L.in)); play(); } return; }
  if (d.curve){
    let ks = selectedKeys(); if (!ks.length && L) ks = allKfs(L).map(([k, f]) => ({L, k, f}));
    if (!ks.length) return toast('Select keyframes first');
    applyCurveToKeys(ks, d.curve); commit(); renderTimeline(); requestRender(); toast((CURVES[d.curve] ? CURVES[d.curve].name : d.curve) + ' applied to ' + ks.length + ' keys'); return;
  }
  if (d.upre){ applyUserPreset(L, userPresets.find(u => u.id === d.upre)); commit(); renderTimeline(); requestRender(); refreshPanel(); toast('Preset applied'); return; }
  if (d.updel){ userPresets = userPresets.filter(u => u.id !== d.updel); idb.set('kv', 'userPresets', JSON.stringify(userPresets)); refreshPanel(); return; }
  if (b.hasAttribute('data-savepre')){ overlay(`<b>Save animation preset</b><input type="text" id="presetName" placeholder="Preset name" value="${esc(L.name)} motion"><div class="actions" style="justify-content:center"><button class="primary" id="doSavePre">Save</button><button id="closeOv">Cancel</button></div>`); $('#doSavePre').onclick = () => savePreset(L); $('#closeOv').onclick = closeOverlay; return; }
  if (d.align){ L.style.align = d.align; commit(); requestRender(); refreshPanel(); return; }
  if (d.cap){ L.style.cap = d.cap; commit(); requestRender(); refreshPanel(); return; }
  if (d.fit){ fitMedia(L, d.fit); commit(); requestRender(); renderTimeline(); return; }
  if (d.label){ L.label = +d.label; commit(); renderTimeline(); refreshPanel(); return; }
  if (d.swt){ L[d.swt] = !L[d.swt]; commit(); renderTimeline(); refreshPanel(); requestRender(); return; }
  if (d.addfx){ ensureFx(L, d.addfx); commit(); refreshPanel(); renderTimeline(); requestRender(); return; }
  if (d.rmfx){ L.fx = L.fx.filter(x => x !== d.rmfx); for (const k in L.kf) if (PROPS[k].grp === 'fx:' + d.rmfx) delete L.kf[k]; commit(); refreshPanel(); renderTimeline(); requestRender(); return; }
  if (d.fxup){ const i = L.fx.indexOf(d.fxup); if (i > 0){ L.fx.splice(i, 1); L.fx.splice(i - 1, 0, d.fxup); commit(); refreshPanel(); } return; }
  if (d.aspect){ const [w, h] = d.aspect.split('x').map(Number); for (const l of P.layers){ l.props.x *= w / P.w; l.props.y *= h / P.h; } P.w = w; P.h = h; commit(); layoutView(); requestRender(); refreshPanel(); return; }
  if (d.fps){ P.fps = +d.fps; commit(); refreshPanel(); renderTimeline(); return; }
  if (d.defease){ P.defEase = d.defease; commit(); refreshPanel(); return; }
  if (d.pa === 'export') return exportVideo();
  if (d.pa === 'png') return savePNG();
  if (d.pa === 'new'){ if (!b.dataset.armed){ b.dataset.armed = 1; b.textContent = 'Tap again to clear everything'; setTimeout(() => { b.textContent = 'New empty project'; delete b.dataset.armed; }, 3000); return; } setProj(newProj(newProject())); sel = null; time = 0; selK.clear(); commit(); layoutView(); renderAll(); return; }
  if (d.pa === 'demo'){ setProj(newProj(demoProject())); sel = null; time = 2; selK.clear(); commit(); layoutView(); renderAll(); return; }
  if (d.exins){ const row = b.closest('.prop'), ta = row.querySelector('textarea'); ta.value = d.exins; L.expr[row.dataset.k] = d.exins; commit(); renderTimeline(); requestRender(); refreshPanel(); return; }
  const row = b.closest('.prop'), act = d.act;
  if (act === 'clearAnim'){ for (const k in L.kf){ L.props[k] = val(L, k); } L.kf = {}; L.expr = {}; selK.clear(); commit(); renderTimeline(); refreshPanel(); requestRender(); return; }
  if (act === 'easeAll'){ allKfs(L).forEach(([, f]) => { f.o = [.333, 0]; f.i = [.667, 1]; f.hold = false; f.fn = null; }); commit(); renderTimeline(); toast('Easy Ease applied'); return; }
  if (!row || !L) return;
  const k = row.dataset.k;
  if (act === 'sw') return toggleStopwatch(L, k);
  if (act === 'ex'){ const key = L.id + k; if (L.expr[k]){ delete L.expr[k]; exprOpen.delete(key); commit(); renderTimeline(); requestRender(); } else exprOpen.has(key) ? exprOpen.delete(key) : exprOpen.add(key); refreshPanel(); return; }
  if (act === 'kf'){
    const i = kfIndex(L, k);
    if (i >= 0){ const v = val(L, k); selK.delete(L.kf[k][i].id); L.kf[k].splice(i, 1); if (!L.kf[k].length){ delete L.kf[k]; L.props[k] = v; } }
    else upsertKf(L, k, rawVal(L, k, time));
  }
  if (act === 'prev' || act === 'next'){ jumpKey(act === 'next', L, k); return; }
  commit(); renderTimeline(); refreshPanel(); requestRender();
});
panel.addEventListener('input', e => {
  const t = e.target, L = selL(), row = t.closest('.prop');
  if (t.dataset.expr !== undefined && L){ const k = t.dataset.expr; if (t.value.trim()) L.expr[k] = t.value; else delete L.expr[k]; requestRender(); return; }
  if (row && L && (t.type === 'range' || t.type === 'number')){
    const v = parseFloat(t.value); if (isNaN(v)) return;
    setVal(L, row.dataset.k, v);
    const other = row.querySelector(t.type === 'range' ? 'input[type=number]' : 'input[type=range]'); if (other) other.value = t.type === 'range' ? round1(v) : v;
    requestRender(); refreshPanelValues(); return;
  }
  if (t.dataset.st && L && t.type !== 'checkbox'){ const k = t.dataset.st; L.style[k] = (t.type === 'range' || t.type === 'number') ? parseFloat(t.value) : t.value; requestRender(); return; }
  if (t.dataset.an && L && t.type === 'range'){ L.style.anim[t.dataset.an] = parseFloat(t.value); requestRender(); return; }
  if (t.dataset.fxc && L){ L.fxc[t.dataset.fxc] = t.value; requestRender(); return; }
  if (t.hasAttribute('data-name') && L){ L.name = t.value; return; }
  if (t.dataset.proj === 'name'){ P.name = t.value; $('#compName').textContent = P.name; renderCompBar(); return; }
  if (t.dataset.proj === 'bg'){ P.bg = t.value; requestRender(); return; }
  if (t.dataset.proj === 'shutter'){ P.shutter = +t.value; t.nextElementSibling.textContent = P.shutter + '°'; requestRender(); return; }
});
panel.addEventListener('change', e => {
  const t = e.target, L = selL();
  if (t.type === 'checkbox' && t.dataset.st && L){ L.style[t.dataset.st] = t.checked; refreshPanel(); }
  if (t.dataset.lx === 'maskInv' && L) L.maskInv = t.checked;
  if (t.dataset.mmode !== undefined && L){ L.masks[+t.dataset.mmode].mode = t.value; renderTimeline(); }
  if (t.type === 'checkbox' && t.dataset.an && L){ L.style.anim.on = t.checked; if (t.checked && !(L.kf.tAnim && L.kf.tAnim.length)) L.props.tAnim = 100; refreshPanel(); }
  if (t.dataset.an === 'order' && L) L.style.anim.order = t.value;
  if (t.dataset.st === 'font' || t.dataset.st === 'weight') { if (L) L.style[t.dataset.st] = t.value; }
  if (t.dataset.x === 'grad' && L){ L.style.fill2 = t.checked ? '#1b0f3a' : ''; refreshPanel(); }
  if (t.dataset.pc === 'motionBlur'){ P.motionBlur = t.checked; }
  if (t.hasAttribute('data-parent') && L) setParent(L, t.value);
  if (t.hasAttribute('data-matte') && L) L.matte = t.value;
  if (t.hasAttribute('data-blend') && L) L.blend = t.value;
  if (t.dataset.expr !== undefined){ refreshPanel(); }
  if (t.dataset.proj === 'dur'){
    const d = clamp(parseFloat(t.value) || P.dur, 1, 300);
    for (const l of P.layers) if (Math.abs(l.out - P.dur) < .01 && !['video','audio'].includes(l.type)) l.out = d;
    P.dur = d; time = Math.min(time, d);
  }
  commit(); renderTimeline(); requestRender();
});
function jumpKey(next, L = selL(), only){
  if (!L) return; const lt = time - start(L), ts = [];
  for (const k in L.kf) if (!only || k === only) for (const f of L.kf[k]) ts.push(f.t);
  ts.sort((a, b) => a - b);
  const t = next ? ts.find(x => x > lt + frameEps()) : ts.reverse().find(x => x < lt - frameEps());
  if (t !== undefined){ pause(); seek(start(L) + t); refreshPanel(); }
}
function addFromPanel(what){
  const T = (o) => makeLayer('text', o);
  if (what === 'media') return $('#fileIn').click();
  if (what === 'audio') return $('#audioIn').click();
  if (what === 'pen'){ setTool('pen'); return; }
  if (what === 'brush'){ setTool('brush'); return; }
  if (what === 'precomp') return precomposeDialog();
  if (what === 'newcomp'){ const C = newComp(); PROJ.comps.push(C); commit(); switchComp(C.id); return; }
  if (what === 'text') return addLayer(T());
  if (what === 'title') return addLayer(T({name:'Title', style:{text:'BIG TITLE', font:FONTS[1], size:170, weight:900}}));
  if (what === 'rect') return addLayer(makeLayer('rect'));
  if (what === 'ellipse') return addLayer(makeLayer('ellipse', {style:{fill:'#ff4d8d'}}));
  if (what === 'null') return addLayer(makeLayer('null'));
  if (what === 'adjust') return addLayer(makeLayer('adjust'));
  if (what === 'solid') return addLayer(makeLayer('rect', {name:'Background', in:0, style:{w:P.w, h:P.h, radius:0, fill:'#2b1a5e', fill2:'#0b0b16'}}), false);
  const a = snapT(time), cy = P.h * .45;
  if (what === 'tplIntro'){
    const t1 = T({name:'Intro title', in:a, style:{text:'BEST SHOTS', font:FONTS[1], size:150, weight:900}, props:{y:cy}, fx:['glow']});
    const t2 = T({name:'Intro sub', in:a + .4, style:{text:'by your studio', size:64, weight:400, color:'#c9c2ff'}, props:{y:cy + 150, tracking:8}});
    const ln = makeLayer('rect', {name:'Intro line', in:a + .2, style:{w:520, h:10, radius:5, fill:'#7c5cff'}, props:{y:cy + 90}});
    PRESETS.find(p => p.n === 'Letters Rise').f(t1); PRESETS.find(p => p.n === 'Tracking In').f(t2);
    kfs(ln, 'scale', [[ln.in, 0, 'expoOut'], [ln.in + .7, 100]]);
    P.layers.unshift(ln, t2, t1); sel = t1.id;
  } else if (what === 'tplLower'){
    const y = P.h * .78;
    const bg = makeLayer('rect', {name:'Strip', in:a, style:{w:P.w * .8, h:150, radius:24, fill:'#7c5cff', fill2:'#4b2fd6'}, props:{y}});
    const tx = T({name:'Strip text', in:a + .25, style:{text:'Your Name · Role', size:66, weight:800}, props:{y}});
    PRESETS.find(p => p.n === 'From Left').f(bg); PRESETS.find(p => p.n === 'Word by Word').f(tx);
    tx.matte = 'alpha';
    const m = cloneLayer(bg); m.name = 'Strip matte';
    P.layers.unshift(m, tx, bg); sel = tx.id;
  } else if (what === 'tplCaption'){
    const L = T({name:'Caption', style:{text:'Double-tap me\nto edit', size:90, weight:800, stroke:'#000000', strokeW:14}, props:{y:P.h * .7}});
    PRESETS.find(p => p.n === 'Letters Pop').f(L); return addLayer(L);
  } else if (what === 'tplCircle'){
    const ring = makeLayer('ellipse', {name:'Ring', in:a, style:{w:520, h:520, fillOn:false, stroke:'#ffc940', strokeW:16}, props:{y:cy}});
    const dot = makeLayer('ellipse', {name:'Core', in:a + .5, style:{w:360, h:360, fill:'#7c5cff'}, props:{y:cy}});
    const tx = T({name:'Ring text', in:a + .8, style:{text:'NEW', size:120, weight:900}, props:{y:cy}});
    PRESETS.find(p => p.n === 'Draw On').f(ring); PRESETS.find(p => p.n === 'Elastic Pop').f(dot); PRESETS.find(p => p.n === 'Letters Pop').f(tx);
    ring.expr.rotation = 'value + time * 60';
    P.layers.unshift(tx, dot, ring); sel = tx.id;
  }
  commit(); renderAll(); if (!playing){ seek(a); play(); }
}

/* ===================== Export ===================== */
const inClaude = !!(window.claude && window.claude.use);
let dlP = null;
function downloadsNS(){ if (!inClaude) return Promise.resolve(null); return dlP || (dlP = window.claude.use('downloads').catch(() => null)); }
async function saveFile(blob, name){
  if (inClaude){
    const d = await downloadsNS();
    if (!d) return toast('Saving is not available in this view');
    try { await d.save({filename: name, data: blob}); toast('Saved ' + name); }
    catch(e){ toast(e && e.code === 'declined' ? 'Save cancelled' : 'Could not save: ' + ((e && (e.message || e.code)) || 'error')); }
    return;
  }
  const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name; document.body.appendChild(a); a.click(); a.remove();
}
const safeName = () => (P.name || 'video').replace(/[^\w\- ]+/g, '').trim().replace(/\s+/g, '-') || 'video';
function overlay(html){ $('#ovBox').innerHTML = html; $('#overlay').classList.add('show'); }
function closeOverlay(){ $('#overlay').classList.remove('show'); }
function savePNG(){
  Q = 1; exporting = true; ensureCanvasSize(); renderComp(ctx, time, P.motionBlur ? 8 : 1); exporting = false;
  cv.toBlob(b => { draw(); saveFile(b, safeName() + '.png'); }, 'image/png');
}
function pickMime(){
  const c = ['video/mp4;codecs=avc1.640028,mp4a.40.2','video/mp4;codecs=avc1.42E01E,mp4a.40.2','video/mp4;codecs=avc1','video/mp4','video/webm;codecs=vp9,opus','video/webm;codecs=vp8,opus','video/webm'];
  return c.find(m => window.MediaRecorder && MediaRecorder.isTypeSupported && MediaRecorder.isTypeSupported(m)) || '';
}
let cancelExport = false;
// Frame-accurate export with WebCodecs + MP4 muxer; falls back to real-time recording.
async function exportVideo(){
  pause();
  let res = null;
  try { res = await exportWebCodecs(); }
  catch(e){ console.error(e); exporting = false; closeOverlay(); toast('Fast export failed, using real-time export'); }
  if (res === 'cancel'){ exporting = false; draw(); return closeOverlay(); }
  if (res) return showResult(res, 'mp4');
  return exportRealtime();
}
async function pickCodec(w, h){
  if (!window.VideoEncoder || !window.VideoFrame || !window.Mp4Muxer) return null;
  for (const codec of ['avc1.640034', 'avc1.640033', 'avc1.4d0034', 'avc1.42003e', 'avc1.42001f']){
    try { const s = await VideoEncoder.isConfigSupported({codec, width: w, height: h, bitrate: 14e6, framerate: P.fps}); if (s.supported) return codec; } catch(e){}
  }
  return null;
}
// Every audible clip, nested comps included: when it plays in this comp's time.
function collectAudio(C, off, lo, hi, out = [], depth = 0){
  for (const L of C.layers){
    if (L.hidden) continue;
    const a = Math.max(lo, off + L.in), b = Math.min(hi, off + L.out); if (b <= a) continue;
    if ((L.type === 'audio' || L.type === 'video') && media[L.style.mediaId] && media[L.style.mediaId].blob) out.push({L, when: a, off: a - (off + start(L)), dur: b - a});
    else if (L.type === 'comp' && depth < 4){ const S = compById(L.style.compId); if (S && S !== C) collectAudio(S, off + start(L), a, b, out, depth + 1); }
  }
  return out;
}
async function mixAudio(){
  const clips = collectAudio(P, 0, 0, P.dur);
  if (!clips.length) return null;
  const SR = 48000, oac = new OfflineAudioContext(2, Math.ceil(P.dur * SR), SR), bufs = {};
  let any = false;
  for (const {L, when, off, dur} of clips){
    try {
      const id = L.style.mediaId;
      const buf = bufs[id] || (bufs[id] = await oac.decodeAudioData(await media[id].blob.arrayBuffer()));
      const src = oac.createBufferSource(), g = oac.createGain(); src.buffer = buf; g.gain.value = clamp((L.style.volume ?? 100) / 100, 0, 1);
      src.connect(g); g.connect(oac.destination);
      if (dur > 0 && off < buf.duration){ src.start(when, Math.max(0, off), dur); any = true; }
    } catch(e){ /* clip without audio */ }
  }
  return any ? await oac.startRendering() : null;
}
async function seekVideos(){
  const waits = [];
  walkMedia(P, time, true, (L, lt, active) => {
    if (L.type !== 'video' || !active) return;
    const el = elFor(L); if (!el) return; el.pause();
    const t = Math.max(0, lt - start(L));
    if (el.readyState >= 2 && Math.abs(el.currentTime - t) < .001) return;
    waits.push(new Promise(r => { const done = () => { el.removeEventListener('seeked', done); r(); }; el.addEventListener('seeked', done); setTimeout(done, 1500); el.currentTime = t; }));
  });
  await Promise.all(waits);
}
async function exportWebCodecs(){
  const W = P.w - P.w % 2, H = P.h - P.h % 2, codec = await pickCodec(W, H);
  if (!codec) return null;
  const hasAudioLayers = collectAudio(P, 0, 0, P.dur).length > 0;
  let audio = null;
  if (hasAudioLayers){
    if (!window.AudioEncoder) return null;
    try { const s = await AudioEncoder.isConfigSupported({codec: 'mp4a.40.2', sampleRate: 48000, numberOfChannels: 2, bitrate: 192000}); if (!s.supported) return null; } catch(e){ return null; }
  }
  cancelExport = false; exporting = true; Q = 1; ensureCanvasSize();
  overlay(`<b>Rendering ${P.w}×${P.h} · ${P.fps}fps</b><div class="progress"><div id="prog"></div></div><div class="hint" id="progTxt">Preparing…</div><button id="cancelEx">Cancel</button>`);
  $('#cancelEx').onclick = () => cancelExport = true;
  if (hasAudioLayers){ $('#progTxt').textContent = 'Mixing audio…'; audio = await mixAudio(); }
  const muxer = new Mp4Muxer.Muxer({target: new Mp4Muxer.ArrayBufferTarget(), fastStart: 'in-memory', firstTimestampBehavior: 'offset',
    video: {codec: 'avc', width: W, height: H, frameRate: P.fps}, audio: audio ? {codec: 'aac', sampleRate: 48000, numberOfChannels: 2} : undefined});
  let err = null;
  const venc = new VideoEncoder({output: (c, m) => muxer.addVideoChunk(c, m), error: e => err = e});
  venc.configure({codec, width: W, height: H, bitrate: 14e6, framerate: P.fps});
  const N = Math.max(1, Math.round(P.dur * P.fps)), t0 = performance.now();
  for (let i = 0; i < N; i++){
    if (cancelExport){ venc.close(); return 'cancel'; }
    if (err) throw err;
    time = i / P.fps;
    await seekVideos();
    renderComp(ctx, time, P.motionBlur ? 8 : 1);
    const vf = new VideoFrame(cv, {timestamp: Math.round(i * 1e6 / P.fps), duration: Math.round(1e6 / P.fps)});
    venc.encode(vf, {keyFrame: i % (P.fps * 2) === 0}); vf.close();
    while (venc.encodeQueueSize > 4) await new Promise(r => setTimeout(r, 2));
    if (i % 3 === 0){
      const pr = $('#prog'); if (pr) pr.style.width = ((i + 1) / N * 100) + '%';
      const el = (performance.now() - t0) / 1000, pt = $('#progTxt'); if (pt) pt.textContent = `Frame ${i + 1} of ${N} · ${Math.max(0, el / (i + 1) * (N - i - 1)).toFixed(0)}s left`;
      await new Promise(r => setTimeout(r, 0));
    }
  }
  await venc.flush(); venc.close();
  if (audio){
    $('#progTxt').textContent = 'Encoding audio…';
    const aenc = new AudioEncoder({output: (c, m) => muxer.addAudioChunk(c, m), error: e => err = e});
    aenc.configure({codec: 'mp4a.40.2', sampleRate: 48000, numberOfChannels: 2, bitrate: 192000});
    const L0 = audio.getChannelData(0), R0 = audio.numberOfChannels > 1 ? audio.getChannelData(1) : L0, step = 4800;
    for (let o = 0; o < audio.length; o += step){
      const n = Math.min(step, audio.length - o), data = new Float32Array(n * 2);
      data.set(L0.subarray(o, o + n), 0); data.set(R0.subarray(o, o + n), n);
      const ad = new AudioData({format: 'f32-planar', sampleRate: 48000, numberOfFrames: n, numberOfChannels: 2, timestamp: Math.round(o / 48000 * 1e6), data});
      aenc.encode(ad); ad.close();
    }
    await aenc.flush(); aenc.close();
  }
  if (err) throw err;
  muxer.finalize();
  exporting = false; time = 0; syncMedia(false); draw();
  return new Blob([muxer.target.buffer], {type: 'video/mp4'});
}
function showResult(blob, ext){
  const name = safeName() + '.' + ext, url = URL.createObjectURL(blob);
  const file = new File([blob], name, {type: blob.type}), canShare = !inClaude && navigator.canShare && navigator.canShare({files: [file]});
  overlay(`<b>Done · ${(blob.size / 1048576).toFixed(1)} MB · ${ext.toUpperCase()}</b>
    <video src="${url}" controls playsinline autoplay muted loop></video>
    <div class="actions" style="justify-content:center">${canShare ? '<button class="primary" id="shareV">Share / Save to Photos</button>' : ''}
      <button id="dlV" ${canShare ? '' : 'class="primary"'}>⬇ Save video</button><button id="closeOv">Close</button></div>
    ${ext === 'webm' ? '<div class="hint">This browser records WebM. Chrome 126+ and iPhone Safari record MP4 directly.</div>' : ''}`);
  $('#closeOv').onclick = closeOverlay; $('#dlV').onclick = () => saveFile(blob, name);
  if (canShare) $('#shareV').onclick = () => navigator.share({files: [file], title: P.name}).catch(() => {});
}
async function exportRealtime(){
  if (!window.MediaRecorder || !cv.captureStream) return toast('Video export needs Chrome, or Safari on iOS 14.3+');
  ensureAudio();
  exporting = true; Q = 1; ensureCanvasSize();
  const mime = pickMime(), stream = cv.captureStream(P.fps);
  if (audioDest && collectAudio(P, 0, 0, P.dur).length) audioDest.stream.getAudioTracks().forEach(t => stream.addTrack(t));
  let rec;
  try { rec = new MediaRecorder(stream, mime ? {mimeType: mime, videoBitsPerSecond: 16e6} : {videoBitsPerSecond: 16e6}); }
  catch(e){ exporting = false; draw(); return toast('Could not start the recorder: ' + e.message); }
  const chunks = []; rec.ondataavailable = e => e.data.size && chunks.push(e.data);
  const stopped = new Promise(r => rec.onstop = r);
  cancelExport = false;
  overlay(`<b>Rendering ${P.w}×${P.h} · ${P.fps}fps</b><div class="progress"><div id="prog"></div></div><div class="hint">Keep this screen open. Export runs in real time (${P.dur}s).</div><button id="cancelEx">Cancel</button>`);
  $('#cancelEx').onclick = () => cancelExport = true;
  time = 0; syncMedia(false); renderComp(ctx, 0, P.motionBlur ? 6 : 1);
  await new Promise(r => setTimeout(r, 150));
  rec.start(250);
  const t0 = performance.now();
  await new Promise(res => {
    const step = () => {
      if (cancelExport) return res();
      time = (performance.now() - t0) / 1000;
      if (time >= P.dur){ time = P.dur - 1 / P.fps; renderComp(ctx, time, 1); return res(); }
      syncMedia(true); renderComp(ctx, time, P.motionBlur ? 6 : 1);
      const pr = $('#prog'); if (pr) pr.style.width = (time / P.dur * 100) + '%';
      requestAnimationFrame(step);
    };
    requestAnimationFrame(step);
  });
  rec.stop(); await stopped;
  exporting = false; playing = false; syncMedia(false); time = 0; draw();
  if (cancelExport) return closeOverlay();
  const type = rec.mimeType || mime || 'video/webm', ext = type.includes('mp4') ? 'mp4' : 'webm';
  showResult(new Blob(chunks, {type: type.split(';')[0]}), ext);
}
$('#exportBtn').onclick = exportVideo;

/* ===================== Keyboard ===================== */
addEventListener('keydown', e => {
  if (/INPUT|TEXTAREA|SELECT/.test(document.activeElement.tagName)) return;
  const k = e.key, mod = e.ctrlKey || e.metaKey;
  if (e.code === 'Space'){ e.preventDefault(); if (!e.repeat) playing ? pause() : play(); return; }
  if (mod && k.toLowerCase() === 'z'){ e.preventDefault(); (e.shiftKey ? $('#redo') : $('#undo')).click(); return; }
  if (mod && k.toLowerCase() === 'd'){ e.preventDefault(); layerAction(e.shiftKey ? 'split' : 'dup'); return; }
  if (mod && k.toLowerCase() === 'c'){ const ks = selectedKeys(); if (ks.length){ copyKeys(ks); renderKeybar(); toast('Keyframes copied'); } return; }
  if (mod && k.toLowerCase() === 'v'){ pasteKeys(); return; }
  if (k === 'F9'){ e.preventDefault(); keyAction(mod && e.shiftKey ? 'easeOut' : e.shiftKey ? 'easeIn' : 'easyEase'); return; }
  if (k === 'Delete' || k === 'Backspace'){ if (selK.size) keyAction('del'); else layerAction('delete'); return; }
  if (e.altKey && (k === '[' || k === '“')){ layerAction('trimIn'); return; }
  if (e.altKey && (k === ']' || k === '‘')){ layerAction('trimOut'); return; }
  if (k === 'ArrowRight'){ pause(); seek(time + (e.shiftKey ? 10 : 1) / P.fps); return; }
  if (k === 'ArrowLeft'){ pause(); seek(time - (e.shiftKey ? 10 : 1) / P.fps); return; }
  if (k === 'Home'){ $('#toStart').click(); return; }
  if (k === 'End'){ pause(); seek(P.dur); return; }
  if (mod) return;
  const lk = k.toLowerCase();
  if (lk === 'j'){ jumpKey(false); return; }
  if (lk === 'k'){ jumpKey(true); return; }
  if (lk === 'u'){ $('#uBtn').click(); return; }
  if (lk === 'v') setTool('select'); if (lk === 'h') setTool('hand'); if (lk === 'y') setTool('anchor');
  if (lk === 'q') setTool(tool === 'rect' ? 'ellipse' : 'rect'); if (lk === 'g') setTool('pen'); if (lk === 'b') setTool('brush'); if (lk === 't') setTool('text');
  if (k === '=' || k === '+') $('#zoomIn').click(); if (k === '-') $('#zoomOut').click();
  if (k === 'Enter' && tool === 'pen') finishPen(false);
  if (k === 'Escape'){ if (pen.pts.length){ pen.pts = []; requestRender(); } else { selK.clear(); selectLayer(null); } }
});

/* ===================== Demo & boot ===================== */
function demoProject(){
  const keep = P; P = newProject(); time = 0;
  const cy = P.h * .42;
  const bg = makeLayer('rect', {name:'Background', in:0, style:{w:P.w, h:P.h, radius:0, fill:'#2b1a5e', fill2:'#07070f'}});
  const orb = makeLayer('ellipse', {name:'Glow orb', in:0, style:{w:640, h:640, fill:'#7c5cff'}, props:{y:cy, opacity:40}, fx:['blur','glow']});
  orb.props.blur = 40; orb.props.glowR = 120; orb.expr.scale = 'value * (1 + 0.06 * sin(time * PI * 2))';
  const ctrl = makeLayer('null', {name:'Title control', in:0}); ctrl.props.y = cy; ctrl.expr.y = 'value + sin(time * 2) * 14';
  const title = makeLayer('text', {name:'Title', in:.3, style:{text:'BEST SHOTS', font:FONTS[1], size:150, weight:900}, fx:['glow'], props:{x:0, y:0}});
  title.parent = ctrl.id; title.props.glowR = 50; title.props.glowI = 70;
  const sub = makeLayer('text', {name:'Subtitle', in:1.2, style:{text:'motion made on mobile', size:60, weight:400, color:'#c9c2ff'}, props:{x:0, y:150, tracking:6}});
  sub.parent = ctrl.id;
  const swoosh = makeLayer('path', {name:'Swoosh', in:.8, style:{points:[[-300,40],[-120,-10],[80,30],[300,-20]], smooth:true, stroke:'#ffc940', strokeW:12}, props:{x:P.w/2, y:cy + 95}});
  const cap = makeLayer('text', {name:'Caption', in:2.6, out:9.2, style:{text:'Tap anything to edit it', size:62, weight:800, bgOn:true, bgColor:'#ffffff', color:'#111111', bgPad:22, bgRadius:20}, props:{y:P.h * .76}});
  P.layers = [cap, swoosh, sub, title, ctrl, orb, bg];
  PRESETS.find(p => p.n === 'Letters Rise').f(title);
  PRESETS.find(p => p.n === 'Word by Word').f(sub);
  PRESETS.find(p => p.n === 'Draw On').f(swoosh);
  PRESETS.find(p => p.n === 'Pop').f(cap); PRESETS.find(p => p.n === 'Fade Out').f(cap);
  kfs(orb, 'opacity', [[0, 0, 'easeOut'], [1, 40]]);
  const p = P; P = keep; return p;
}
function renderAll(){ renderCompBar(); layoutView(); renderTimeline(); refreshPanel(); requestRender(); $('#guideBtn').classList.toggle('on', !!P.guides); }
async function boot(){
  let saved = null; try { saved = await idb.get('kv', 'project'); } catch(e){}
  try { const up = await idb.get('kv', 'userPresets'); if (up) userPresets = JSON.parse(up); } catch(e){}
  setProj(newProj(newProject()));
  if (saved){
    try {
      const o = JSON.parse(saved), a = o.active; delete o.active;
      setProj(loadProject(o), a);
      const ids = [...new Set(PROJ.comps.flatMap(C => C.layers.map(l => l.style.mediaId)).filter(Boolean))];
      for (const id of ids){ const r = await idb.get('media', id); if (r) await loadMediaMeta(id, r.blob, r.kind, r.name); }
    } catch(e){ console.error(e); setProj(newProj(newProject())); }
  } else { setProj(newProj(demoProject())); time = 2; }
  lastSnap = snap(); updateUndo(); setTool('select');
  renderAll();
  downloadsNS();
  if ('serviceWorker' in navigator && location.protocol.startsWith('http') && !inClaude) navigator.serviceWorker.register('sw.js').catch(() => {});
}
boot();
