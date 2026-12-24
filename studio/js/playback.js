// ===== محرك التشغيل والصوت =====
import { S, bus, duration } from './state.js?v=18';
import { renderAt, videoEl, allVideoEls, mediaPool } from './render.js?v=18';
import { mediaUrl } from './media.js?v=18';
import { clamp } from './util.js?v=18';
import { buildChain, normFx } from './audiofx.js?v=18';

export const audio = { ctx: null, master: null, dest: null, gains: new Map(), els: new Map(), srcs: new Map(), chains: new Map(), duckTimer: null, record: null };

export function ensureAudio() {
  if (audio.ctx) return audio.ctx;
  const AC = window.AudioContext || window.webkitAudioContext;
  audio.ctx = new AC({ latencyHint: 'interactive' });
  audio.master = audio.ctx.createGain();
  audio.master.gain.value = S.muted ? 0 : S.masterVol;
  audio.master.connect(audio.ctx.destination);
  return audio.ctx;
}

export function audioDestination() {
  ensureAudio();
  if (!audio.dest) {
    audio.dest = audio.ctx.createMediaStreamDestination();
    audio.master.connect(audio.dest);
  }
  return audio.dest;
}

// مسار المقطع: نلاقي المسار اللي فيه المقطع
function trackOf(clipId) {
  for (const tr of S.proj?.tracks || []) if (tr.clips.some((c) => c.id === clipId)) return tr;
  return null;
}

// سلسلة مؤثرات المسار (تتبني مرة واحدة، وبعدها البارامترات بتتحدث)
export function chainFor(track) {
  ensureAudio();
  if (!track) return null;
  let ch = audio.chains.get(track.id);
  if (!ch) {
    ch = buildChain(audio.ctx, track.fx || {}, audio.master);
    audio.chains.set(track.id, ch);
    startDuckLoop();
  }
  return ch;
}

export function refreshFx(track) {
  const ch = audio.chains.get(track.id);
  if (ch) ch.update(track.fx || {});
  else if (track.clips.length) chainFor(track);
}

export function dropChain(trackId) {
  const ch = audio.chains.get(trackId);
  if (ch) { try { ch.out.disconnect(); ch.input.disconnect(); } catch (e) {} audio.chains.delete(trackId); }
}

// sidechain/ducking: نخفّض المسار لما مسار تاني (صوت/فيديو) يكون شغال
function startDuckLoop() {
  if (audio.duckTimer) return;
  audio.duckTimer = setInterval(() => {
    if (!audio.ctx) return;
    const t = audio.ctx.currentTime;
    const levels = new Map();
    audio.chains.forEach((ch, id) => {
      ch.analyser.getFloatTimeDomainData(ch.analyserBuf);
      let s = 0;
      for (let i = 0; i < ch.analyserBuf.length; i++) s += ch.analyserBuf[i] ** 2;
      levels.set(id, Math.sqrt(s / ch.analyserBuf.length));
    });
    audio.chains.forEach((ch, id) => {
      const tr = S.proj?.tracks.find((x) => x.id === id);
      const duck = tr?.fx?.duck;
      if (!duck || !duck.on) { ch.out.gain.setTargetAtTime(1, t, 0.08); return; }
      let other = 0;
      levels.forEach((v, k) => { if (k !== id) other = Math.max(other, v); });
      const active = other > (duck.threshold ?? 0.04);
      const target = active ? Math.max(0.05, 1 - (duck.amount ?? 0.6)) : 1;
      ch.out.gain.setTargetAtTime(target, t, active ? 0.05 : 0.25);
    });
  }, 60);
}

function gainFor(clipOrKey) {
  ensureAudio();
  const clip = typeof clipOrKey === 'string' ? { id: clipOrKey } : clipOrKey;
  const key = clip.id;
  if (audio.gains.has(key)) return audio.gains.get(key);
  const g = audio.ctx.createGain();
  const tr = trackOf(key);
  const ch = tr ? chainFor(tr) : null;
  g.connect(ch ? ch.input : audio.master);
  audio.gains.set(key, g);
  return g;
}

function sourceFor(el, key) {
  ensureAudio();
  if (audio.srcs.has(key)) return audio.srcs.get(key);
  let node;
  try { node = audio.ctx.createMediaElementSource(el); } catch (e) { return null; }
  const g = gainFor(key);
  node.connect(g);
  audio.srcs.set(key, node);
  return node;
}

export function setMasterVolume(v) {
  S.masterVol = v;
  if (audio.master) audio.master.gain.value = S.muted ? 0 : v;
}
export function setMuted(m) {
  S.muted = m;
  if (audio.master) audio.master.gain.value = m ? 0 : S.masterVol;
}

// audio element for audio-only clips
function audioEl(clip) {
  if (audio.els.has(clip.id)) return audio.els.get(clip.id);
  const rec = S.media[clip.mediaId];
  if (!rec) return null;
  const a = document.createElement('audio');
  a.src = mediaUrl(rec);
  a.preload = 'auto';
  a.crossOrigin = 'anonymous';
  mediaPool().appendChild(a);
  audio.els.set(clip.id, a);
  sourceFor(a, clip.id);
  return a;
}

function clipGain(clip, t, startCtxTime) {
  const g = gainFor(clip);
  const vol = clamp((clip.volume ?? 1) * (clip.muted ? 0 : 1), 0, 2);
  const now = startCtxTime;
  g.gain.cancelScheduledValues(now);
  g.gain.setValueAtTime(vol, now);
  const fi = clip.fadeIn || 0, fo = clip.fadeOut || 0;
  const clipEndRel = clip.start + clip.dur - t;
  if (fi > 0) {
    const relIn = clip.start - t;
    if (relIn > 0) { g.gain.setValueAtTime(0, now + relIn); g.gain.linearRampToValueAtTime(vol, now + relIn + fi); }
    else { const done = clamp(-relIn / fi, 0, 1); g.gain.setValueAtTime(vol * done, now); g.gain.linearRampToValueAtTime(vol, now + Math.max(0.01, fi - (-relIn))); }
  }
  if (fo > 0 && clipEndRel > 0) {
    g.gain.setValueAtTime(vol, now + Math.max(0, clipEndRel - fo));
    g.gain.linearRampToValueAtTime(0, now + clipEndRel);
  }
  return g;
}

let raf = null, t0 = 0, startT = 0, onEnd = null;

export function isPlaying() { return S.playing; }

export function play(from = S.time, endCb = null) {
  ensureAudio();
  if (audio.ctx.state === 'suspended') audio.ctx.resume();
  stop(true);
  S.playing = true;
  onEnd = endCb;
  startT = from;
  t0 = performance.now();
  const now = audio.ctx.currentTime;

  for (const tr of S.proj.tracks) {
    if (tr.muted) continue;
    for (const c of tr.clips) {
      const end = c.start + c.dur;
      if (end <= from) continue;
      const isAudio = c.kind === 'audio';
      const el2 = isAudio ? audioEl(c) : (c.kind === 'video' ? videoEl(c) : null);
      if (!el2) continue;
      if (!isAudio) sourceFor(el2, c.id);
      const local = (from - c.start) + (c.in || 0);
      const delay = Math.max(0, c.start - from);
      const startIt = () => {
        if (!S.playing) return;
        try {
          el2.currentTime = Math.max(0, local + Math.max(0, (performance.now() - t0) / 1000 - (c.start - from)) * 0);
          el2.currentTime = Math.max(0, isAudio ? local : Math.max(0, (from + delay - c.start) + (c.in || 0)));
        } catch (e) {}
        el2.play().catch(() => {});
        clipGain(c, from + delay, audio.ctx.currentTime);
      };
      if (delay < 0.06) startIt();
      else setTimeout(startIt, delay * 1000);
    }
  }
  bus.emit('play');
  tick();
}

function tick() {
  if (!S.playing) return;
  const t = startT + (performance.now() - t0) / 1000;
  const d = duration();
  if (t >= d) {
    S.time = d;
    renderAt(d);
    stop();
    bus.emit('time');
    if (onEnd) { const cb = onEnd; onEnd = null; cb(); }
    return;
  }
  S.time = t;
  syncMedia(t);
  renderAt(t);
  bus.emit('time');
  raf = requestAnimationFrame(tick);
}

export function syncMedia(t) {
  for (const tr of S.proj.tracks) {
    const muted = tr.muted;
    for (const c of tr.clips) {
      const act = t >= c.start - 1e-3 && t < c.start + c.dur;
      if (c.kind === 'video') {
        const v = videoEl(c);
        if (!v) continue;
        if (!act) { if (!v.paused) v.pause(); continue; }
        const local = (t - c.start) + (c.in || 0);
        if (Math.abs(v.currentTime - local) > 0.3) { try { v.currentTime = local; } catch (e) {} }
        if (v.paused) v.play().catch(() => {});
        const g = audio.gains.get(c.id);
        if (g) g.gain.value = muted || S.muted ? 0 : clamp((c.volume ?? 1), 0, 2) * (S.masterVol || 1);
      } else if (c.kind === 'audio') {
        const a = audio.els.get(c.id);
        if (!a) continue;
        if (!act) { if (!a.paused) a.pause(); continue; }
        const local = (t - c.start) + (c.in || 0);
        if (Math.abs(a.currentTime - local) > 0.35) { try { a.currentTime = local; } catch (e) {} }
        if (a.paused) a.play().catch(() => {});
        const g = audio.gains.get(c.id);
        if (g) g.gain.value = muted || S.muted ? 0 : clamp((c.volume ?? 1), 0, 2) * (S.masterVol || 1);
      }
    }
  }
}

export function stop(silent = false) {
  S.playing = false;
  if (raf) cancelAnimationFrame(raf);
  raf = null;
  allVideoEls().forEach((v) => { try { v.pause(); } catch (e) {} });
  audio.els.forEach((a) => { try { a.pause(); } catch (e) {} });
  if (!silent) bus.emit('pause');
}

export function seek(t) {
  S.time = clamp(t, 0, Math.max(0.05, duration()));
  for (const tr of S.proj.tracks) {
    for (const c of tr.clips) {
      const local = (S.time - c.start) + (c.in || 0);
      if (c.kind === 'video') {
        const v = videoEl(c);
        if (v && S.time >= c.start && S.time < c.start + c.dur) { try { v.currentTime = Math.max(0, local); } catch (e) {} }
      } else if (c.kind === 'audio') {
        const a = audio.els.get(c.id);
        if (a && S.time >= c.start && S.time < c.start + c.dur) { try { a.currentTime = Math.max(0, local); } catch (e) {} }
      }
    }
  }
  renderAt(S.time);
  bus.emit('time');
}

export function toggle() {
  if (S.playing) stop();
  else play(S.time);
}
