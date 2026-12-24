// ===== عمليات التحرير =====
import { S, bus, mkClip, mkTrack, duration, findClip, pushHistory, undo, redo, ASPECTS, clipAt } from './state.js?v=18';
import { db } from './db.js?v=18';
import { addFiles, getMedia } from './media.js?v=18';
import { dropClipEls } from './render.js?v=18';
import { toast, uid, clamp, debounce } from './util.js?v=18';

export function emitChange(history = true) {
  if (history) pushHistory();
  S.proj.updatedAt = Date.now();
  markDirty();
  bus.emit('change');
}

export const autosave = debounce(async () => {
  try {
    await db.put('projects', { ...S.proj, savedAt: Date.now() });
    await db.kvSet('current', S.proj.id);
    S.saveState = 'saved';
    bus.emit('save');
  } catch (e) { console.error(e); }
}, 900);

export function markDirty() {
  S.saveState = 'dirty';
  bus.emit('save');
  autosave();
}

// ---------- time ----------
export function setTime(t, silent = false) {
  S.time = clamp(t, 0, Math.max(0.05, duration()));
  if (!silent) bus.emit('time');
}

// ---------- selection ----------
export function select(id) {
  S.sel = id;
  bus.emit('sel');
}

// ---------- add clips ----------
export function trackFor(kind) {
  const want = kind === 'audio' ? 'audio' : kind === 'text' ? 'text' : 'video';
  const found = S.proj.tracks.find((t) => t.type === want && !t.locked);
  if (found) return found;
  const t = mkTrack(want, want === 'text' ? 'نص ' + (S.proj.tracks.filter((x) => x.type === 'text').length + 1) : want === 'audio' ? 'صوت ' + (S.proj.tracks.filter((x) => x.type === 'audio').length + 1) : 'فيديو ' + (S.proj.tracks.filter((x) => x.type === 'video').length + 1));
  S.proj.tracks.push(t);
  return t;
}

export function freeStart(track, want, dur, ignoreId) {
  const clips = track.clips.filter((c) => c.id !== ignoreId).sort((a, b) => a.start - b.start);
  let s = Math.max(0, want);
  let moved = true;
  let guard = 0;
  while (moved && guard++ < 200) {
    moved = false;
    for (const c of clips) {
      if (s < c.start + c.dur - 1e-4 && s + dur > c.start + 1e-4) { s = c.start + c.dur; moved = true; }
    }
  }
  return s;
}

export function addMediaClip(mediaId, at = S.time, kind) {
  const rec = getMedia(mediaId);
  if (!rec) return null;
  const k = kind || (rec.kind === 'audio' ? 'audio' : rec.kind === 'video' ? 'video' : 'image');
  const track = trackFor(k === 'audio' ? 'audio' : 'video');
  const dur = k === 'image' ? 4 : Math.max(0.4, rec.dur || 4);
  const start = freeStart(track, at, dur);
  const clip = mkClip(k, { mediaId, name: rec.name, start, dur, trans: 'fade', fadeIn: 0, fadeOut: 0 });
  track.clips.push(clip);
  emitChange();
  select(clip.id);
  return clip;
}

export function addTextClip(text = 'نص جديد', at = S.time, dur = 4) {
  const track = trackFor('text');
  const start = freeStart(track, at, dur);
  const clip = mkClip('text', { textContent: text, start, dur, name: text.slice(0, 18) });
  clip.text.size = Math.round(S.proj.h * 0.075);
  clip.y = S.proj.h * 0.12;
  track.clips.push(clip);
  emitChange();
  select(clip.id);
  return clip;
}

export function addStickerClip(glyph, at = S.time) {
  const track = trackFor('text');
  const dur = 3;
  const start = freeStart(track, at, dur);
  const clip = mkClip('sticker', { glyph, start, dur, name: glyph });
  track.clips.push(clip);
  emitChange();
  select(clip.id);
  return clip;
}

export function addShapeClip(type, at = S.time) {
  const track = trackFor('text');
  const dur = 3;
  const start = freeStart(track, at, dur);
  const clip = mkClip('shape', { shape: type, start, dur, name: type });
  track.clips.push(clip);
  emitChange();
  select(clip.id);
  return clip;
}

export async function addMusicTrack(t) {
  try {
    const res = await fetch(t.file);
    const blob = await res.blob();
    const file = new File([blob], `${t.title}.mp3`, { type: 'audio/mpeg' });
    const [rec] = await addFiles([file]);
    if (!rec) return null;
    rec.credit = { artist: t.artist, license: t.license, licenseUrl: t.licenseUrl, sourceUrl: t.sourceUrl };
    await db.put('media', rec);
    const clip = addMediaClip(rec.id, S.time, 'audio');
    if (clip) {
      clip.name = t.title;
      clip.credit = rec.credit;
      emitChange();
    }
    return clip;
  } catch (e) {
    console.error(e);
    toast('مش قادر أجيب المقطع');
    return null;
  }
}

// ---------- edit ops ----------
export function splitAt(time = S.time) {
  let did = 0;
  for (const tr of S.proj.tracks) {
    for (const c of [...tr.clips]) {
      if (time > c.start + 0.05 && time < c.start + c.dur - 0.05) {
        const right = JSON.parse(JSON.stringify(c));
        right.id = uid('c');
        right.start = time;
        right.dur = c.start + c.dur - time;
        right.in = (c.in || 0) + (time - c.start) * (c.speed || 1);
        right.fadeIn = 0;
        c.dur = time - c.start;
        c.fadeOut = 0;
        tr.clips.push(right);
        did++;
      }
    }
  }
  if (did) { emitChange(); toast('تم التقسيم'); }
  else toast('حط المؤشر جوه مقطع الأول');
  return did;
}

export function deleteClip(id) {
  for (const tr of S.proj.tracks) {
    const i = tr.clips.findIndex((c) => c.id === id);
    if (i >= 0) {
      tr.clips.splice(i, 1);
      dropClipEls(id);
      if (S.sel === id) S.sel = null;
      emitChange();
      return true;
    }
  }
  return false;
}

export function duplicateClip(id) {
  const f = findClip(id);
  if (!f) return null;
  const copy = JSON.parse(JSON.stringify(f.c));
  copy.id = uid('c');
  copy.start = freeStart(f.t, f.c.start + f.c.dur, f.c.dur);
  f.t.clips.push(copy);
  emitChange();
  select(copy.id);
  return copy;
}

export function addTrack(type = 'video') {
  const n = S.proj.tracks.filter((t) => t.type === type).length + 1;
  const name = type === 'video' ? 'فيديو ' + n : type === 'text' ? 'نص ' + n : 'صوت ' + n;
  const t = mkTrack(type, name);
  const idx = type === 'audio' ? S.proj.tracks.length : S.proj.tracks.findIndex((x) => x.type === 'audio');
  if (idx < 0) S.proj.tracks.push(t);
  else S.proj.tracks.splice(idx, 0, t);
  emitChange();
  return t;
}

export function removeTrack(id) {
  const i = S.proj.tracks.findIndex((t) => t.id === id);
  if (i < 0) return;
  if (S.proj.tracks.length <= 1) { toast('لازم مسار واحد على الأقل'); return; }
  S.proj.tracks[i].clips.forEach((c) => dropClipEls(c.id));
  S.proj.tracks.splice(i, 1);
  emitChange();
}

export function setAspect(a) {
  const A = ASPECTS[a];
  if (!A) return;
  S.proj.aspect = a;
  S.proj.w = A.w; S.proj.h = A.h;
  emitChange();
}

// ---------- properties ----------
export function setProp(id, path, value) {
  const f = findClip(id);
  if (!f) return;
  const parts = path.split('.');
  let o = f.c;
  for (let i = 0; i < parts.length - 1; i++) { o = o[parts[i]]; if (!o) return; }
  o[parts[parts.length - 1]] = value;
  S.proj.updatedAt = Date.now();
  markDirty();
  bus.emit('change');
}

export function applyFilterPreset(clip, preset) {
  if (!clip) return;
  clip.filter = { brightness: 1, contrast: 1, saturate: 1, hue: 0, blur: 0, grayscale: 0, sepia: 0, invert: 0, ...preset.f };
  if (preset.fx) clip.effect = preset.fx;
  emitChange();
}

export function applyTransition(clip, type, dur = 0.6) {
  if (!clip) return;
  clip.trans = type;
  if (type === 'none') { clip.fadeIn = 0; clip.fadeOut = 0; }
  else { clip.fadeIn = Math.min(dur, clip.dur / 2); clip.fadeOut = Math.min(dur, clip.dur / 2); }
  emitChange();
}

export function alignPlayheadToSel() {
  const f = findClip(S.sel);
  if (f) setTime(f.c.start);
}

export { undo, redo };
