// ===== الحالة العامة + نموذج المشروع =====
import { uid } from './util.js?v=37';

export const ASPECTS = {
  '16:9': { w: 1920, h: 1080 },
  '9:16': { w: 1080, h: 1920 },
  '1:1': { w: 1080, h: 1080 },
  '4:5': { w: 1080, h: 1350 },
};

export const S = {
  proj: null,
  media: {},          // id -> media record
  fonts: [],          // [family, category, arabic, weights, variable]
  time: 0,
  playing: false,
  sel: null,          // selected clip id
  selTrack: null,
  zoom: 70,           // px per second
  snap: true,
  tab: 'media',
  muted: false,
  masterVol: 1,
  saveState: 'saved',
  undo: [],
  redo: [],
  exporting: false,
  previewAudio: null, // {src, id}
  panelOpen: false,
};

// ---- bus ----
const handlers = {};
export const bus = {
  on(ev, fn) { (handlers[ev] ||= []).push(fn); return () => off(ev, fn); },
  emit(ev, data) { (handlers[ev] || []).forEach((f) => { try { f(data); } catch (e) { console.error(ev, e); } }); },
};
function off(ev, fn) { handlers[ev] = (handlers[ev] || []).filter((f) => f !== fn); }

// ---- project model ----
export function newProject(aspect = '16:9', name = 'مشروع جديد') {
  const a = ASPECTS[aspect] || ASPECTS['16:9'];
  return {
    id: uid('p'),
    name,
    aspect,
    w: a.w,
    h: a.h,
    fps: 30,
    bg: '#000000',
    tracks: [
      mkTrack('video', 'فيديو 1'),
      mkTrack('audio', 'صوت 1'),
    ],
    createdAt: Date.now(),
    updatedAt: Date.now(),
  };
}

export function mkTrack(type, name) {
  return { id: uid('t'), type, name: name || (type === 'video' ? 'مسار فيديو' : type === 'text' ? 'نص' : 'صوت'), clips: [], muted: false, hidden: false, locked: false };
}

export function mkClip(kind, opts = {}) {
  const base = {
    id: uid('c'),
    kind,
    name: opts.name || 'مقطع',
    mediaId: opts.mediaId || null,
    start: opts.start ?? 0,
    dur: opts.dur ?? 5,
    in: 0,
    speed: 1,
    x: 0, y: 0, scale: 1, rot: 0, opacity: 1,
    volume: 1, fadeIn: 0, fadeOut: 0, trans: 'fade',
    filter: { brightness: 1, contrast: 1, saturate: 1, hue: 0, blur: 0, grayscale: 0, sepia: 0, invert: 0 },
    effect: 'none', effectAmt: 0.6,
  };
  if (kind === 'text') {
    base.text = {
      content: opts.textContent || 'اكتب النص هنا',
      font: 'Cairo', weight: 700, size: 96, color: '#ffffff',
      stroke: '#000000', strokeW: 0, shadow: 1, shadowColor: '#000000',
      bg: '', bgOpacity: 0.55, align: 'center', lh: 1.25, ls: 0,
      anim: 'none', animDur: 0.6, caps: 0,
    };
    base.dur = opts.dur ?? 4;
  }
  if (kind === 'sticker') base.sticker = { glyph: opts.glyph || '✨', size: 0.28 };
  if (kind === 'shape') base.shape = { type: opts.shape || 'rect', color: '#7c5cff', stroke: '', strokeW: 0, size: 0.4, radius: 0.08 };
  const { text, ...rest } = opts;
  return { ...base, ...rest, filter: { ...base.filter, ...(opts.filter || {}) } };
}

// ---- derived ----
export function duration() {
  let d = 0;
  for (const t of S.proj?.tracks || []) for (const c of t.clips) d = Math.max(d, c.start + c.dur);
  return d;
}
export function allClips() {
  return (S.proj?.tracks || []).flatMap((t) => t.clips.map((c) => ({ c, t })));
}
export function findClip(id) {
  for (const t of S.proj?.tracks || []) {
    const c = t.clips.find((x) => x.id === id);
    if (c) return { c, t };
  }
  return null;
}
export function clipAt(track, time) {
  return track.clips.filter((c) => time >= c.start - 1e-6 && time < c.start + c.dur - 1e-6);
}
export function nextClip(track, clip) {
  const i = track.clips.indexOf(clip);
  return i >= 0 ? track.clips[i + 1] : null;
}

// ---- history ----
export function snapshot() {
  return JSON.stringify(S.proj);
}
export function pushHistory() {
  S.undo.push(snapshot());
  if (S.undo.length > 60) S.undo.shift();
  S.redo.length = 0;
  bus.emit('history');
}
export function undo() {
  if (!S.undo.length) return false;
  S.redo.push(snapshot());
  S.proj = JSON.parse(S.undo.pop());
  bus.emit('project');
  return true;
}
export function redo() {
  if (!S.redo.length) return false;
  S.undo.push(snapshot());
  S.proj = JSON.parse(S.redo.pop());
  bus.emit('project');
  return true;
}
