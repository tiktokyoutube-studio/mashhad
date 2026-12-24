// ===== التايم لاين =====
import { S, bus, duration, findClip } from './state.js?v=24';
import { setTime, select, emitChange, freeStart, addTrack, removeTrack, splitAt, duplicateClip, deleteClip } from './actions.js?v=24';
import { drawPeaks } from './media.js?v=24';
import { fmtShort, clamp, esc, icon } from './util.js?v=24';
import { openTrackFx } from './fxui.js?v=24';

const TH = { video: 58, text: 44, audio: 46 };
const el = (id) => document.getElementById(id);

export function pxPerSec() { return S.zoom; }

export function renderTimeline() {
  const tracks = el('tracks'), gutter = el('gutter'), ruler = el('ruler');
  if (!tracks) return;
  const order = [...S.proj.tracks].reverse();
  const total = Math.max(20, duration() + 12);
  const wpx = total * pxPerSec();

  // ruler
  ruler.style.width = wpx + 'px';
  ruler.innerHTML = '';
  const step = pickStep();
  for (let t = 0; t <= total; t += step) {
    const x = t * pxPerSec();
    const major = Math.abs(t % (step * 5)) < 1e-6 || step >= 5;
    ruler.insertAdjacentHTML('beforeend', `<div class="tk${major ? ' major' : ''}" style="left:${x}px"></div>`);
    if (major) ruler.insertAdjacentHTML('beforeend', `<div class="lb" style="left:${x}px">${fmtShort(t)}</div>`);
  }

  // gutter
  gutter.innerHTML = '<div class="g-spacer"></div>';
  for (const tr of order) {
    const h = TH[tr.type] || 52;
    const g = document.createElement('div');
    g.className = 'g-track';
    g.style.setProperty('--th', h + 'px');
    g.dataset.track = tr.id;
    g.innerHTML = `<span class="gname">${esc(tr.name)}</span>
      ${tr.type === 'audio' || tr.type === 'video' ? `<button class="gbtn ${hasFx(tr) ? 'on' : ''}" data-act="fx" title="مؤثرات الصوت">${icon('sliders')}</button>` : ''}
      <button class="gbtn ${tr.muted ? 'on' : ''}" data-act="mute" title="كتم">${icon('volume')}</button>
      <button class="gbtn ${tr.hidden ? 'on' : ''}" data-act="hide" title="إخفاء">${icon('eye')}</button>
      <button class="gbtn ${tr.locked ? 'on' : ''}" data-act="lock" title="قفل">${icon('lock')}</button>`;
    gutter.appendChild(g);
  }

  // tracks
  tracks.innerHTML = '';
  for (const tr of order) {
    const h = TH[tr.type] || 52;
    const row = document.createElement('div');
    row.className = 'track' + (tr.locked ? ' locked' : '');
    row.style.setProperty('--th', h + 'px');
    row.style.width = wpx + 'px';
    row.dataset.track = tr.id;
    for (const c of tr.clips) row.appendChild(clipEl(c, tr, h));
    tracks.appendChild(row);
  }
  tracks.style.width = wpx + 'px';
  positionPlayhead();
}

function hasFx(tr) {
  const fx = tr.fx || {};
  return ['gate', 'eq', 'comp', 'dist', 'delay', 'reverb', 'conv', 'duck'].some((k) => fx[k]?.on);
}

function pickStep() {
  const z = pxPerSec();
  const steps = [0.5, 1, 2, 5, 10, 15, 30, 60, 120, 300];
  for (const s of steps) if (s * z >= 56) return s;
  return 300;
}

function clipEl(c, tr, h) {
  const d = document.createElement('div');
  d.className = `clip k-${c.kind}` + (S.sel === c.id ? ' sel' : '');
  d.dataset.clip = c.id;
  d.style.left = c.start * pxPerSec() + 'px';
  d.style.width = Math.max(10, c.dur * pxPerSec()) + 'px';
  const body = document.createElement('div');
  body.className = 'cbody';

  if (c.kind === 'video' || c.kind === 'image') {
    const rec = S.media[c.mediaId];
    if (rec && (rec.thumbs?.length || rec.thumb)) {
      const strip = document.createElement('div');
      strip.className = 'cthumbs';
      const src = rec.thumbs?.length ? rec.thumbs : [rec.thumb];
      const count = clamp(Math.ceil((c.dur * pxPerSec()) / (h * 1.6)), 1, 20);
      for (let i = 0; i < count; i++) {
        const im = document.createElement('img');
        im.src = src[Math.floor(i * src.length / count)] || src[0];
        im.style.width = (h * 1.6) + 'px';
        strip.appendChild(im);
      }
      body.appendChild(strip);
    }
  } else if (c.kind === 'audio') {
    const rec = S.media[c.mediaId];
    if (rec?.peaks) {
      const cv = document.createElement('canvas');
      cv.className = 'cwave';
      const w = Math.max(20, Math.round(c.dur * pxPerSec()));
      cv.width = w; cv.height = h - 10;
      cv.style.width = w + 'px';
      body.appendChild(cv);
      requestAnimationFrame(() => drawPeaks(cv.getContext('2d'), rec.peaks, cv.width, cv.height));
    }
  } else {
    const t = document.createElement('div');
    t.className = 'ctext';
    t.textContent = c.kind === 'text' ? (c.text?.content || '').slice(0, 40) : c.kind === 'sticker' ? (c.sticker?.glyph || '') : (c.name || '');
    body.appendChild(t);
  }

  const label = document.createElement('div');
  label.className = 'clabel';
  label.textContent = c.name || '';
  body.appendChild(label);
  d.appendChild(body);
  d.insertAdjacentHTML('beforeend', '<div class="cgrip l"></div><div class="cgrip r"></div>');
  return d;
}

export function positionPlayhead() {
  const ph = el('playhead');
  if (ph) ph.style.left = S.time * pxPerSec() + 'px';
  const tc = el('tc');
  if (tc) {
    const t = S.time;
    const m = Math.floor(t / 60), s = Math.floor(t % 60), f = Math.floor((t % 1) * (S.proj.fps || 30));
    tc.innerHTML = `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}:${String(Math.floor(f)).padStart(2, '0')}<span class="tc-frames">:${String(Math.floor((t % 1) * 100)).padStart(2, '0')}</span>`;
  }
}

// ---------- interactions ----------
let drag = null;

export function initTimeline() {
  const scroll = el('tlScroll');
  const ruler = el('ruler');
  const tracks = el('tracks');
  const gutter = el('gutter');

  scroll.addEventListener('scroll', () => { gutter.scrollTop = scroll.scrollTop; }, { passive: true });

  const timeFromEvent = (e) => {
    const rect = tracks.getBoundingClientRect();
    return Math.max(0, (e.clientX - rect.left) / pxPerSec());
  };

  const startSeek = (e) => {
    e.preventDefault();
    S.playing = false;
    bus.emit('pause');
    const move = (ev) => setTime(timeFromEvent(ev));
    move(e);
    const up = () => { document.removeEventListener('pointermove', move); document.removeEventListener('pointerup', up); };
    document.addEventListener('pointermove', move);
    document.addEventListener('pointerup', up);
  };
  ruler.addEventListener('pointerdown', startSeek);
  el('playhead').addEventListener('pointerdown', startSeek);

  tracks.addEventListener('pointerdown', (e) => {
    const clipDom = e.target.closest('.clip');
    const row = e.target.closest('.track');
    if (!clipDom) {
      if (row) {
        const tr = S.proj.tracks.find((t) => t.id === row.dataset.track);
        if (tr?.locked) return;
        select(null);
        startSeek(e);
      }
      return;
    }
    const id = clipDom.dataset.clip;
    const f = findClip(id);
    if (!f) return;
    select(id);
    const grip = e.target.closest('.cgrip');
    const startX = e.clientX;
    const c0 = { ...f.c };
    drag = { id, mode: grip ? (grip.classList.contains('l') ? 'trimL' : 'trimR') : 'move', startX, c0, track: f.t, moved: false };
    e.preventDefault();
    e.stopPropagation();
  });

  document.addEventListener('pointermove', (e) => {
    if (!drag) return;
    const dx = (e.clientX - drag.startX) / pxPerSec();
    if (Math.abs(dx) < 0.02) return;
    if (!drag.moved) { drag.moved = true; }
    const f = findClip(drag.id);
    if (!f) return;
    const c = f.c;
    if (drag.mode === 'move') {
      let ns = Math.max(0, drag.c0.start + dx);
      ns = snap(ns, c.dur, drag.id);
      c.start = Math.round(ns * 1000) / 1000;
    } else if (drag.mode === 'trimL') {
      const maxDelta = drag.c0.dur - 0.2;
      let d = clamp(dx, -drag.c0.start, maxDelta);
      let ns = drag.c0.start + d;
      ns = snap(ns, c.dur, drag.id, true);
      d = ns - drag.c0.start;
      c.start = drag.c0.start + d;
      c.dur = Math.max(0.2, drag.c0.dur - d);
      c.in = Math.max(0, (drag.c0.in || 0) + d * (c.speed || 1));
    } else {
      let ne = drag.c0.start + drag.c0.dur + dx;
      ne = snap(ne, 0, drag.id, true);
      c.dur = Math.max(0.2, ne - drag.c0.start);
    }
    const dom = document.querySelector(`.clip[data-clip="${drag.id}"]`);
    if (dom) { dom.style.left = c.start * pxPerSec() + 'px'; dom.style.width = Math.max(10, c.dur * pxPerSec()) + 'px'; }
    else renderTimeline();
    bus.emit('time');
    bus.emit('propsDirty');
  });

  document.addEventListener('pointerup', () => {
    if (drag && drag.moved) emitChange();
    drag = null;
  });

  gutter.addEventListener('click', (e) => {
    const btn = e.target.closest('.gbtn');
    if (!btn) return;
    const tr = S.proj.tracks.find((t) => t.id === btn.closest('.g-track').dataset.track);
    if (!tr) return;
    if (btn.dataset.act === 'fx') { openTrackFx(tr); return; }
    if (btn.dataset.act === 'mute') tr.muted = !tr.muted;
    if (btn.dataset.act === 'hide') tr.hidden = !tr.hidden;
    if (btn.dataset.act === 'lock') tr.locked = !tr.locked;
    emitChange();
    bus.emit('change');
  });

  // wheel zoom with ctrl
  scroll.addEventListener('wheel', (e) => {
    if (!e.ctrlKey && !e.metaKey) return;
    e.preventDefault();
    const z = clamp(S.zoom * (e.deltaY < 0 ? 1.12 : 0.89), 20, 260);
    S.zoom = z;
    const zi = el('zoom'); if (zi) zi.value = z;
    renderTimeline();
  }, { passive: false });
}

function snap(t, dur, ignoreId, edgeOnly) {
  if (!S.snap) return Math.max(0, t);
  const px = 8 / pxPerSec();
  const targets = [0, S.time];
  for (const tr of S.proj.tracks) for (const c of tr.clips) {
    if (c.id === ignoreId) continue;
    targets.push(c.start, c.start + c.dur);
  }
  let best = t, bd = px;
  for (const g of targets) { const d = Math.abs(g - t); if (d < bd) { bd = d; best = g; } }
  return Math.max(0, best);
}
