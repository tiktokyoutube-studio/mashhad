// ===== محرّك الرسم: يجمع كل الطبقات في الكانفاس =====
import { S, bus } from './state.js?v=31';
import { mediaUrl } from './media.js?v=31';
import { filterCSS } from './library.js?v=31';
import { ensureFont } from './fonts.js?v=31';
import { clamp } from './util.js?v=31';

const vels = new Map(); // clipId -> video element
const imgs = new Map(); // mediaId -> Image
const grainTile = { c: null };
let nudgeTimer = null;

export function canvasEl() { return document.getElementById('canvas'); }
export function ctx2d() { return canvasEl().getContext('2d'); }

export function syncCanvasSize() {
  const cv = canvasEl();
  if (cv.width !== S.proj.w || cv.height !== S.proj.h) {
    cv.width = S.proj.w;
    cv.height = S.proj.h;
  }
}

// ---------- media elements ----------
export function mediaPool() {
  let pool = document.getElementById('mediaPool');
  if (!pool) {
    pool = document.createElement('div');
    pool.id = 'mediaPool';
    pool.style.cssText = 'position:fixed;left:-9999px;top:0;width:2px;height:2px;overflow:hidden;opacity:.01;pointer-events:none';
    document.body.appendChild(pool);
  }
  return pool;
}

export function videoEl(clip) {
  const rec = S.media[clip.mediaId];
  if (!rec) return null;
  let v = vels.get(clip.id);
  if (!v) {
    v = document.createElement('video');
    v.src = mediaUrl(rec);
    v.preload = 'auto';
    v.playsInline = true;
    v.crossOrigin = 'anonymous';
    v.muted = false;
    mediaPool().appendChild(v);
    v.addEventListener('loadeddata', () => { try { v.currentTime = Math.max(0, localFor(clip, S.time)); } catch (e) {} bus.emit('time'); });
    v.addEventListener('seeked', () => bus.emit('time'));
    vels.set(clip.id, v);
  }
  return v;
}
export function imageEl(mediaId) {
  if (imgs.has(mediaId)) return imgs.get(mediaId);
  const rec = S.media[mediaId];
  if (!rec) return null;
  const im = new Image();
  im.src = mediaUrl(rec);
  imgs.set(mediaId, im);
  return im;
}
export function dropClipEls(clipId) {
  const v = vels.get(clipId);
  if (v) { try { v.pause(); v.removeAttribute('src'); v.load(); } catch (e) {} vels.delete(clipId); }
}
export function allVideoEls() { return [...vels.values()]; }

function localFor(c, t) { return Math.max(0, (t - c.start) * (c.speed || 1) + (c.in || 0)); }

export function activeAt(c, t) { return t >= c.start - 1e-6 && t < c.start + c.dur - 1e-6; }
export function localTime(c, t) { return clamp((t - c.start) * (c.speed || 1) + (c.in || 0), 0, Math.max(0.02, (S.media[c.mediaId]?.dur || 1e9))); }

// ---------- transition math ----------
function edgeState(c, t) {
  const st = { alpha: c.opacity ?? 1, dx: 0, dy: 0, sc: 1, rot: 0, blur: 0 };
  const p = t - c.start;
  const T = c.trans || 'fade';
  const W = S.proj.w, H = S.proj.h;
  const apply = (k, sign) => {
    switch (T) {
      case 'none': st.alpha *= sign > 0 ? (k < 1 ? 0 : 1) : (k > 0 ? 0 : 1); break;
      case 'fade': st.alpha *= 1 - k; break;
      case 'slide': st.dx += sign * W * k * 0.9; break;
      case 'slideUp': st.dy += sign * H * k * 0.9; break;
      case 'zoom': st.sc *= 1 + 0.35 * k; st.alpha *= 1 - k * 0.85; break;
      case 'zoomOut': st.sc *= 1 - 0.35 * k; st.alpha *= 1 - k * 0.85; break;
      case 'wipe': st.dx += sign * W * k; break;
      case 'blur': st.blur += 22 * k; st.alpha *= 1 - k * 0.7; break;
      case 'spin': st.rot += sign * 60 * k; st.sc *= 1 - 0.15 * k; st.alpha *= 1 - k * 0.6; break;
      case 'glitch': st.dx += (Math.random() - 0.5) * 60 * k; st.alpha *= 1 - k * 0.5; break;
      default: st.alpha *= 1 - k;
    }
  };
  if (c.fadeIn > 0 && p < c.fadeIn) apply(1 - Math.max(0, p) / c.fadeIn, 1);
  if (c.fadeOut > 0 && p > c.dur - c.fadeOut) apply(clamp((p - (c.dur - c.fadeOut)) / c.fadeOut, 0, 1), -1);
  return st;
}

// ---------- main render ----------
export function renderAt(t, opts = {}) {
  const cv = canvasEl();
  const ctx = cv.getContext('2d');
  syncCanvasSize();
  const W = cv.width, H = cv.height;
  ctx.save();
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.globalAlpha = 1;
  ctx.globalCompositeOperation = 'source-over';
  ctx.filter = 'none';
  ctx.fillStyle = S.proj.bg || '#000';
  ctx.fillRect(0, 0, W, H);

  for (const tr of S.proj.tracks) {
    if (tr.hidden) continue;
    for (const c of tr.clips) {
      if (!activeAt(c, t)) continue;
      try { drawClip(ctx, c, t); } catch (e) { /* keep drawing */ }
    }
  }
  if (!opts.noSelection) drawSelection(ctx);
  ctx.restore();
}

export function drawClip(ctx, c, t) {
  const W = S.proj.w, H = S.proj.h;
  const st = edgeState(c, t);
  if (st.alpha <= 0.002) return;
  const ef = c.effect || 'none';
  const amt = c.effectAmt ?? 0.6;

  // motion effects
  if (ef === 'shake') { const a = 14 * amt; st.dx += Math.sin(t * 47) * a; st.dy += Math.cos(t * 39) * a; }
  if (ef === 'zoompulse') st.sc *= 1 + Math.sin(t * 3.2) * 0.06 * amt;
  if (ef === 'blurpulse') st.blur += (0.5 + 0.5 * Math.sin(t * 2.4)) * 10 * amt;
  if (ef === 'glitch') st.dx += (Math.random() - 0.5) * 22 * amt;
  if (ef === 'heat') st.dy += Math.sin(t * 6) * 6 * amt;

  ctx.save();
  ctx.globalAlpha = st.alpha;
  const cx = W / 2 + (c.x || 0) + st.dx;
  const cy = H / 2 + (c.y || 0) + st.dy;
  ctx.translate(cx, cy);
  if (st.rot || c.rot) ctx.rotate(((c.rot || 0) + st.rot) * Math.PI / 180);
  const sc = (c.scale || 1) * st.sc;
  ctx.scale(sc, sc);
  if (c.flipH) ctx.scale(-1, 1);
  if (c.flipV) ctx.scale(1, -1);

  const baseFilter = filterCSS(c.filter);
  const extra = st.blur ? ` blur(${st.blur}px)` : '';
  ctx.filter = (baseFilter === 'none' && !extra) ? 'none' : (baseFilter === 'none' ? extra.trim() : baseFilter + extra);

  if (c.kind === 'video' || c.kind === 'image') drawVisual(ctx, c, t, ef, amt);
  else if (c.kind === 'text') drawText(ctx, c, t);
  else if (c.kind === 'sticker') drawSticker(ctx, c, t);
  else if (c.kind === 'shape') drawShape(ctx, c, t);

  ctx.restore();

  // overlay effects (screen space, clipped to layer box)
  if (['vignette', 'grain', 'scanlines', 'leak', 'snow', 'confetti', 'sparkle', 'oldfilm', 'vhs', 'neon', 'duotone'].includes(ef)) {
    ctx.save();
    ctx.globalAlpha = Math.min(1, st.alpha);
    const box = layerBox(c);
    ctx.translate(W / 2 + (c.x || 0) + st.dx, H / 2 + (c.y || 0) + st.dy);
    if (c.rot) ctx.rotate((c.rot || 0) * Math.PI / 180);
    ctx.scale(sc, sc);
    overlayEffect(ctx, ef, box, t, amt);
    ctx.restore();
  }
}

function layerBox(c) {
  const W = S.proj.w, H = S.proj.h;
  if (c.kind === 'text') return { w: W * 0.92, h: H * 0.9 };
  if (c.kind === 'sticker' || c.kind === 'shape') { const s = (c.sticker?.size || c.shape?.size || 0.4) * Math.min(W, H) * 1.4; return { w: s, h: s }; }
  const rec = S.media[c.mediaId];
  if (!rec || !rec.w) return { w: W, h: H };
  const ar = rec.w / rec.h;
  let bw = W, bh = W / ar;
  if (bh > H) { bh = H; bw = H * ar; }
  return { w: bw, h: bh };
}

// ---------- visual (video / image) ----------
function drawVisual(ctx, c, t, ef, amt) {
  const box = layerBox(c);
  const bw = box.w, bh = box.h;
  let src = null;
  if (c.kind === 'video') {
    const v = videoEl(c);
    if (v && v.readyState < 2 && v.readyState >= 1 && !v._seeking) {
      v._seeking = true;
      try { v.currentTime = localFor(c, t); } catch (e) {}
      setTimeout(() => { v._seeking = false; }, 600);
    }
    if (!v || v.readyState < 2) {
      drawPlaceholder(ctx, bw, bh, c.kind);
      if (v && !nudgeTimer) nudgeTimer = setTimeout(() => { nudgeTimer = null; bus.emit('time'); }, 260);
      return;
    }
    src = v;
  } else {
    const im = imageEl(c.mediaId);
    if (!im || !im.complete || !im.naturalWidth) { drawPlaceholder(ctx, bw, bh, c.kind); return; }
    src = im;
  }
  const x = -bw / 2, y = -bh / 2;

  if (ef === 'rgbsplit') {
    ctx.globalCompositeOperation = 'lighter';
    const off = 8 * amt;
    ctx.globalAlpha *= 0.5;
    ctx.drawImage(src, x - off, y, bw, bh);
    ctx.drawImage(src, x + off, y, bw, bh);
    ctx.globalAlpha *= 2;
    ctx.globalCompositeOperation = 'source-over';
  } else if (ef === 'mirror') {
    ctx.save();
    ctx.beginPath(); ctx.rect(x, y, bw / 2, bh); ctx.clip();
    ctx.drawImage(src, x, y, bw, bh);
    ctx.restore();
    ctx.save();
    ctx.beginPath(); ctx.rect(x + bw / 2, y, bw / 2, bh); ctx.clip();
    ctx.translate(bw, 0); ctx.scale(-1, 1);
    ctx.globalAlpha *= 0.55;
    ctx.drawImage(src, x, y, bw, bh);
    ctx.restore();
  } else if (ef === 'glitch') {
    ctx.drawImage(src, x, y, bw, bh);
    const bands = 4;
    for (let i = 0; i < bands; i++) {
      const by = y + Math.random() * bh, bhh = 6 + Math.random() * bh * 0.12;
      ctx.save();
      ctx.beginPath(); ctx.rect(x, by, bw, bhh); ctx.clip();
      ctx.globalAlpha *= 0.9;
      ctx.drawImage(src, x + (Math.random() - 0.5) * 60 * amt, y, bw, bh);
      ctx.restore();
    }
  } else if (ef === 'heat') {
    const bands = 14;
    for (let i = 0; i < bands; i++) {
      const by = y + (bh / bands) * i;
      ctx.save();
      ctx.beginPath(); ctx.rect(x, by, bw, bh / bands + 1); ctx.clip();
      ctx.drawImage(src, x + Math.sin(t * 5 + i) * 4 * amt, y, bw, bh);
      ctx.restore();
    }
  } else {
    ctx.drawImage(src, x, y, bw, bh);
  }
}

function drawPlaceholder(ctx, w, h, kind) {
  ctx.save();
  ctx.fillStyle = 'rgba(255,255,255,.06)';
  ctx.fillRect(-w / 2, -h / 2, w, h);
  ctx.fillStyle = 'rgba(255,255,255,.5)';
  ctx.font = '600 34px Cairo, sans-serif';
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.fillText(kind === 'video' ? '⏳ جاري تحميل الفيديو' : '🖼️ صورة', 0, 0);
  ctx.restore();
}

// ---------- text ----------
export function textLines(ctx, clip) {
  const tp = clip.text;
  const W = S.proj.w;
  const maxW = W * 0.86;
  const raw = String(tp.content || '');
  const out = [];
  for (const para of raw.split('\n')) {
    if (!para.trim()) { out.push(''); continue; }
    const words = para.split(' ');
    let line = '';
    for (const w of words) {
      const test = line ? line + ' ' + w : w;
      if (ctx.measureText(test).width > maxW && line) { out.push(line); line = w; }
      else line = test;
    }
    if (line) out.push(line);
  }
  return out;
}

function drawText(ctx, c, t) {
  const tp = c.text || {};
  const W = S.proj.w, H = S.proj.h;
  const fam = tp.font || 'Cairo';
  const weight = tp.weight || 700;
  const size = tp.size || 96;
  ensureFont(fam, weight);
  ctx.font = `${weight} ${size}px "${fam}", "Cairo", sans-serif`;
  ctx.textAlign = tp.align === 'start' ? 'right' : tp.align === 'end' ? 'left' : 'center';
  ctx.textBaseline = 'middle';
  ctx.direction = 'rtl';

  const p = t - c.start;
  const ad = Math.max(0.05, tp.animDur || 0.6);
  const k = clamp(p / ad, 0, 1);
  const e = 1 - Math.pow(1 - k, 3);
  let dx = 0, dy = 0, sc = 1, rot = 0, alpha = 1, blur = 0, typed = null;
  switch (tp.anim) {
    case 'fade': alpha = e; break;
    case 'up': alpha = e; dy = (1 - e) * size * 1.2; break;
    case 'down': alpha = e; dy = -(1 - e) * size * 1.2; break;
    case 'pop': sc = 0.5 + 0.5 * e + Math.sin(k * Math.PI) * 0.08; alpha = Math.min(1, e * 1.6); break;
    case 'type': typed = k; break;
    case 'zoom': sc = 1.6 - 0.6 * e; alpha = e; break;
    case 'bounce': { const b = Math.abs(Math.sin(k * Math.PI * 2)) * (1 - k); dy = -b * size * 0.8; alpha = e; break; }
    case 'slide': dx = (1 - e) * W * 0.4; alpha = e; break;
    case 'shake': dx = Math.sin(t * 40) * 6 * (1 - k); alpha = e; break;
    case 'rotate': rot = (1 - e) * -30; alpha = e; break;
    case 'blur': blur = (1 - e) * 18; alpha = e; break;
  }
  if (blur) ctx.filter = `blur(${blur}px)`;

  ctx.save();
  ctx.globalAlpha *= alpha;
  if (sc !== 1 || rot || dx || dy) {
    ctx.translate(dx, dy);
    if (rot) ctx.rotate(rot * Math.PI / 180);
    if (sc !== 1) ctx.scale(sc, sc);
  }

  const lines = textLines(ctx, c);
  const lh = size * (tp.lh || 1.25);
  const totalH = lh * Math.max(1, lines.length);
  const startY = -totalH / 2 + lh / 2;

  // background
  if (tp.bg) {
    const maxLineW = Math.max(...lines.map((l) => ctx.measureText(l).width), 10);
    ctx.save();
    ctx.globalAlpha *= tp.bgOpacity ?? 0.55;
    ctx.fillStyle = tp.bg;
    const padX = size * 0.35, padY = size * 0.22;
    roundRect(ctx, -maxLineW / 2 - padX, -totalH / 2 - padY, maxLineW + padX * 2, totalH + padY * 2, size * 0.16);
    ctx.fill();
    ctx.restore();
  }

  ctx.lineJoin = 'round';
  ctx.miterLimit = 2;
  lines.forEach((line, i) => {
    let text = line;
    if (typed != null) {
      const all = lines.join(' ').length || 1;
      const shown = Math.floor(typed * all);
      let acc = 0;
      text = '';
      for (let j = 0; j < lines.length; j++) {
        if (acc + lines[j].length <= shown) { text += (j ? ' ' : '') + lines[j]; acc += lines[j].length; }
      }
      if (!text && typed < 1) return;
    }
    const y = startY + i * lh;
    if (tp.shadow) {
      ctx.save();
      ctx.shadowColor = hexA(tp.shadowColor || '#000000', 0.85);
      ctx.shadowBlur = size * 0.28;
      ctx.shadowOffsetY = size * 0.06;
      ctx.fillStyle = tp.color || '#fff';
      ctx.fillText(text, 0, y);
      ctx.restore();
    }
    if (tp.strokeW > 0) {
      ctx.strokeStyle = tp.stroke || '#000';
      ctx.lineWidth = tp.strokeW * 2;
      ctx.strokeText(text, 0, y);
    }
    ctx.fillStyle = tp.color || '#fff';
    ctx.fillText(text, 0, y);
  });
  ctx.restore();
}

function hexA(hex, a) {
  const m = /^#?([a-f\d]{2})([a-f\d]{2})([a-f\d]{2})$/i.exec(hex || '');
  if (!m) return `rgba(0,0,0,${a})`;
  return `rgba(${parseInt(m[1], 16)},${parseInt(m[2], 16)},${parseInt(m[3], 16)},${a})`;
}
export { hexA };

// ---------- stickers ----------
function drawSticker(ctx, c, t) {
  const W = S.proj.w, H = S.proj.h;
  const sz = (c.sticker?.size || 0.28) * Math.min(W, H);
  const p = t - c.start, k = clamp(p / 0.45, 0, 1);
  const e = 1 - Math.pow(1 - k, 3);
  ctx.save();
  ctx.scale(0.6 + 0.4 * e, 0.6 + 0.4 * e);
  ctx.globalAlpha *= e;
  ctx.font = `${sz}px "Apple Color Emoji","Segoe UI Emoji","Noto Color Emoji",sans-serif`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(c.sticker?.glyph || '✨', 0, 0);
  ctx.restore();
}

// ---------- shapes ----------
export function shapePath(ctx, type, w, h, radius = 0.1) {
  const r = Math.min(w, h) * radius;
  ctx.beginPath();
  switch (type) {
    case 'circle': ctx.ellipse(0, 0, w / 2, h / 2, 0, 0, Math.PI * 2); break;
    case 'round': roundRect(ctx, -w / 2, -h / 2, w, h, r); break;
    case 'triangle': ctx.moveTo(0, -h / 2); ctx.lineTo(w / 2, h / 2); ctx.lineTo(-w / 2, h / 2); ctx.closePath(); break;
    case 'star': star(ctx, 0, 0, 5, w / 2, w / 4.6); break;
    case 'heart': heart(ctx, 0, 0, w, h); break;
    case 'arrow': arrow(ctx, -w / 2, -h / 2, w, h); break;
    case 'bubble': bubble(ctx, -w / 2, -h / 2, w, h, r); break;
    case 'burst': star(ctx, 0, 0, 12, w / 2, w / 3); break;
    case 'line': ctx.rect(-w / 2, -h / 2, w, Math.max(2, h)); break;
    case 'ring': ctx.ellipse(0, 0, w / 2, h / 2, 0, 0, Math.PI * 2); break;
    case 'hex': poly(ctx, 0, 0, 6, w / 2); break;
    case 'banner': ctx.rect(-w / 2, -h / 2, w, h); break;
    case 'play': ctx.moveTo(-w / 3, -h / 2); ctx.lineTo(w / 2, 0); ctx.lineTo(-w / 3, h / 2); ctx.closePath(); break;
    case 'cross': ctx.rect(-w / 2, -h / 6, w, h / 3); ctx.rect(-w / 6, -h / 2, w / 3, h); break;
    case 'check': ctx.moveTo(-w / 2, 0); ctx.lineTo(-w / 8, h / 2.4); ctx.lineTo(w / 2, -h / 2.2); break;
    default: ctx.rect(-w / 2, -h / 2, w, h);
  }
}
function roundRect(ctx, x, y, w, h, r) {
  r = Math.min(r, w / 2, h / 2);
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}
function star(ctx, cx, cy, n, R, r) {
  for (let i = 0; i < n * 2; i++) {
    const a = (i * Math.PI) / n - Math.PI / 2;
    const rad = i % 2 ? r : R;
    const x = cx + Math.cos(a) * rad, y = cy + Math.sin(a) * rad;
    i ? ctx.lineTo(x, y) : ctx.moveTo(x, y);
  }
  ctx.closePath();
}
function poly(ctx, cx, cy, n, R) {
  for (let i = 0; i < n; i++) {
    const a = (i * Math.PI * 2) / n - Math.PI / 2;
    const x = cx + Math.cos(a) * R, y = cy + Math.sin(a) * R;
    i ? ctx.lineTo(x, y) : ctx.moveTo(x, y);
  }
  ctx.closePath();
}
function heart(ctx, cx, cy, w, h) {
  const s = w / 2;
  ctx.moveTo(cx, cy + h * 0.35);
  ctx.bezierCurveTo(cx - s * 1.4, cy - h * 0.2, cx - s * 0.5, cy - h * 0.65, cx, cy - h * 0.22);
  ctx.bezierCurveTo(cx + s * 0.5, cy - h * 0.65, cx + s * 1.4, cy - h * 0.2, cx, cy + h * 0.35);
  ctx.closePath();
}
function arrow(ctx, x, y, w, h) {
  const t = h * 0.28;
  ctx.moveTo(x, y + t);
  ctx.lineTo(x + w * 0.62, y + t);
  ctx.lineTo(x + w * 0.62, y);
  ctx.lineTo(x + w, y + h / 2);
  ctx.lineTo(x + w * 0.62, y + h);
  ctx.lineTo(x + w * 0.62, y + h - t);
  ctx.lineTo(x, y + h - t);
  ctx.closePath();
}
function bubble(ctx, x, y, w, h, r) {
  roundRect(ctx, x, y, w, h * 0.82, r);
  ctx.moveTo(x + w * 0.22, y + h * 0.82);
  ctx.lineTo(x + w * 0.18, y + h);
  ctx.lineTo(x + w * 0.42, y + h * 0.82);
}

function drawShape(ctx, c, t) {
  const W = S.proj.w, H = S.proj.h;
  const sh = c.shape || {};
  const sz = (sh.size || 0.4) * Math.min(W, H);
  const w = sz, h = sh.type === 'line' ? Math.max(6, sz * 0.06) : sz;
  const p = t - c.start, k = clamp(p / 0.4, 0, 1), e = 1 - Math.pow(1 - k, 3);
  ctx.save();
  ctx.scale(0.7 + 0.3 * e, 0.7 + 0.3 * e);
  ctx.globalAlpha *= e;
  shapePath(ctx, sh.type || 'rect', w, h, sh.radius ?? 0.1);
  if (sh.type === 'check') {
    ctx.strokeStyle = sh.color || '#fff';
    ctx.lineWidth = Math.max(6, sz * 0.12);
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.stroke();
  } else if (sh.type === 'ring') {
    ctx.strokeStyle = sh.color || '#fff';
    ctx.lineWidth = Math.max(4, sz * 0.08);
    ctx.stroke();
  } else {
    if (sh.strokeW) { ctx.strokeStyle = sh.stroke || '#000'; ctx.lineWidth = sh.strokeW * 2; ctx.stroke(); }
    ctx.fillStyle = sh.color || '#7c5cff';
    ctx.fill();
  }
  ctx.restore();
}

// ---------- overlay effects ----------
function grain(ctx) {
  if (!grainTile.c) {
    const c = document.createElement('canvas');
    c.width = c.height = 140;
    const g = c.getContext('2d');
    const d = g.createImageData(140, 140);
    for (let i = 0; i < d.data.length; i += 4) {
      const v = 128 + (Math.random() - 0.5) * 190;
      d.data[i] = d.data[i + 1] = d.data[i + 2] = v;
      d.data[i + 3] = 34;
    }
    g.putImageData(d, 0, 0);
    grainTile.c = c;
  }
  return grainTile.c;
}

function overlayEffect(ctx, ef, box, t, amt) {
  const w = box.w, h = box.h, x = -w / 2, y = -h / 2;
  const W = S.proj.w, H = S.proj.h;
  switch (ef) {
    case 'vignette': {
      const g = ctx.createRadialGradient(0, 0, Math.min(w, h) * 0.25, 0, 0, Math.max(w, h) * 0.72);
      g.addColorStop(0, 'rgba(0,0,0,0)');
      g.addColorStop(1, `rgba(0,0,0,${0.55 * amt})`);
      ctx.fillStyle = g; ctx.fillRect(x, y, w, h);
      break;
    }
    case 'grain': {
      const g = ctx.createPattern(grain(), 'repeat');
      ctx.save();
      ctx.globalAlpha *= 0.9 * amt;
      ctx.translate((t * 60) % 140, (t * 37) % 140);
      ctx.fillStyle = g;
      ctx.fillRect(x - 140, y - 140, w + 280, h + 280);
      ctx.restore();
      break;
    }
    case 'scanlines': {
      ctx.save();
      ctx.globalAlpha *= 0.5 * amt;
      ctx.fillStyle = 'rgba(0,0,0,.55)';
      for (let i = 0; i < h; i += 4) ctx.fillRect(x, y + i, w, 1.6);
      ctx.restore();
      break;
    }
    case 'leak': {
      const g = ctx.createLinearGradient(x + w, y, x + w * 0.2, y + h);
      const ph = 0.5 + 0.5 * Math.sin(t * 1.4);
      g.addColorStop(0, `rgba(255,160,60,${0.0 + 0.35 * amt * ph})`);
      g.addColorStop(0.45, `rgba(255,90,140,${0.14 * amt})`);
      g.addColorStop(1, 'rgba(255,255,255,0)');
      ctx.save(); ctx.globalCompositeOperation = 'screen'; ctx.fillStyle = g; ctx.fillRect(x, y, w, h); ctx.restore();
      break;
    }
    case 'snow': {
      ctx.save();
      ctx.fillStyle = 'rgba(255,255,255,.9)';
      for (let i = 0; i < 70; i++) {
        const sx = x + ((i * 97 + t * 40 * (0.4 + (i % 5) / 5)) % w);
        const sy = y + ((i * 53 + t * 90 * (0.3 + (i % 7) / 7)) % h);
        ctx.globalAlpha = 0.25 + 0.6 * amt * (0.5 + 0.5 * Math.sin(i + t * 3));
        ctx.beginPath(); ctx.arc(sx, sy, 1.6 + (i % 3), 0, 7); ctx.fill();
      }
      ctx.restore();
      break;
    }
    case 'confetti': {
      ctx.save();
      const cols = ['#7c5cff', '#ff4d8d', '#ffd166', '#2ee6a8', '#4da3ff'];
      for (let i = 0; i < 46; i++) {
        const sp = 0.4 + (i % 9) / 9;
        const sx = x + ((i * 137 + Math.sin(t * 2 + i) * 30) % w);
        const sy = y + ((i * 71 + t * 120 * sp) % h);
        ctx.globalAlpha = 0.85 * amt;
        ctx.fillStyle = cols[i % cols.length];
        ctx.save();
        ctx.translate(sx, sy); ctx.rotate(t * 4 + i);
        ctx.fillRect(-3, -5, 6, 10);
        ctx.restore();
      }
      ctx.restore();
      break;
    }
    case 'sparkle': {
      ctx.save();
      for (let i = 0; i < 18; i++) {
        const sx = x + ((i * 173) % w), sy = y + ((i * 97) % h);
        const ph = Math.max(0, Math.sin(t * 3 + i * 1.7));
        if (ph < 0.05) continue;
        const r = 6 + ph * 16;
        ctx.globalAlpha = ph * amt;
        ctx.strokeStyle = '#fff'; ctx.lineWidth = 2;
        ctx.beginPath(); ctx.moveTo(sx - r, sy); ctx.lineTo(sx + r, sy); ctx.moveTo(sx, sy - r); ctx.lineTo(sx, sy + r); ctx.stroke();
      }
      ctx.restore();
      break;
    }
    case 'oldfilm': {
      ctx.save();
      ctx.globalAlpha *= 0.5 * amt;
      ctx.fillStyle = 'rgba(0,0,0,.5)';
      for (let i = 0; i < h; i += 3) ctx.fillRect(x, y + i, w, 1);
      ctx.fillStyle = 'rgba(255,255,255,.25)';
      for (let i = 0; i < 4; i++) {
        const sx = x + ((t * 90 + i * 211) % w);
        ctx.fillRect(sx, y, 1.5, h);
      }
      ctx.restore();
      break;
    }
    case 'vhs': {
      ctx.save();
      ctx.globalAlpha *= 0.35 * amt;
      const g = ctx.createLinearGradient(x, y, x, y + h);
      g.addColorStop(0, 'rgba(255,0,80,.35)');
      g.addColorStop(0.5, 'rgba(0,255,200,.16)');
      g.addColorStop(1, 'rgba(80,0,255,.35)');
      ctx.globalCompositeOperation = 'screen';
      ctx.fillStyle = g; ctx.fillRect(x, y, w, h);
      ctx.restore();
      break;
    }
    case 'neon': {
      ctx.save();
      ctx.globalCompositeOperation = 'screen';
      ctx.globalAlpha *= 0.35 * amt;
      const g = ctx.createLinearGradient(x, y, x + w, y + h);
      g.addColorStop(0, '#7c5cff'); g.addColorStop(0.5, '#ff4d8d'); g.addColorStop(1, '#4da3ff');
      ctx.fillStyle = g; ctx.fillRect(x, y, w, h);
      ctx.restore();
      break;
    }
    case 'duotone': {
      ctx.save();
      ctx.globalCompositeOperation = 'color';
      ctx.globalAlpha *= 0.9 * amt;
      const g = ctx.createLinearGradient(x, y, x + w, y + h);
      g.addColorStop(0, '#3a1d6e'); g.addColorStop(1, '#ff7a4d');
      ctx.fillStyle = g; ctx.fillRect(x, y, w, h);
      ctx.restore();
      break;
    }
  }
}

// ---------- selection ----------
function drawSelection(ctx) {
  if (!S.sel || S.playing) return;
  const f = findClipLocal(S.sel);
  if (!f) return;
  const c = f.c;
  const W = S.proj.w, H = S.proj.h;
  const box = layerBox(c);
  const w = (c.kind === 'text' ? Math.min(W * 0.9, Math.max(...textLines(ctx, c).map((l) => ctx.measureText(l).width), 40) + 30) : box.w) * (c.scale || 1);
  const h = (c.kind === 'text' ? Math.max(60, (c.text.size || 96) * (c.text.lh || 1.25) * Math.max(1, textLines(ctx, c).length)) : box.h) * (c.scale || 1);
  ctx.save();
  ctx.translate(W / 2 + (c.x || 0), H / 2 + (c.y || 0));
  if (c.rot) ctx.rotate((c.rot || 0) * Math.PI / 180);
  ctx.strokeStyle = '#7c5cff';
  ctx.lineWidth = Math.max(2, W / 640);
  ctx.setLineDash([10, 7]);
  ctx.strokeRect(-w / 2, -h / 2, w, h);
  ctx.setLineDash([]);
  ctx.fillStyle = '#7c5cff';
  const s = Math.max(7, W / 160);
  [[-w / 2, -h / 2], [w / 2, -h / 2], [-w / 2, h / 2], [w / 2, h / 2]].forEach(([px, py]) => {
    ctx.fillRect(px - s / 2, py - s / 2, s, s);
  });
  ctx.restore();
}

function findClipLocal(id) {
  for (const t of S.proj.tracks) {
    const c = t.clips.find((x) => x.id === id);
    if (c) return { c, t };
  }
  return null;
}
