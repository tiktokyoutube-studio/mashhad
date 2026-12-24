// ===== استيراد الوسائط: فيديو / صورة / صوت =====
import { S, bus } from './state.js?v=21';
import { db } from './db.js?v=21';
import { uid, toast } from './util.js?v=21';

const urls = new Map();

export function mediaUrl(rec) {
  if (!rec) return '';
  if (urls.has(rec.id)) return urls.get(rec.id);
  const u = URL.createObjectURL(rec.blob);
  urls.set(rec.id, u);
  return u;
}

export function getMedia(id) { return S.media[id] || null; }

export async function loadMediaFromDb() {
  const rows = await db.all('media');
  for (const r of rows) S.media[r.id] = r;
  bus.emit('media');
}

export async function addFiles(files) {
  const list = [...files].filter((f) => /^(video|image|audio)\//.test(f.type) || /\.(mp4|webm|mov|m4v|jpg|jpeg|png|webp|gif|avif|mp3|wav|m4a|aac|ogg|flac)$/i.test(f.name));
  if (!list.length) { toast('الملف مش مدعوم'); return []; }
  const added = [];
  for (const f of list) {
    try {
      const kind = f.type.startsWith('video') ? 'video' : f.type.startsWith('audio') ? 'audio' : 'image';
      const rec = { id: uid('m'), name: f.name.replace(/\.[^.]+$/, ''), kind, mime: f.type || '', blob: f, size: f.size, dur: 0, w: 0, h: 0, thumb: '', thumbs: [], peaks: null };
      if (kind === 'video') await probeVideo(rec);
      else if (kind === 'image') await probeImage(rec);
      else await probeAudio(rec);
      S.media[rec.id] = rec;
      await db.put('media', rec);
      added.push(rec);
    } catch (e) {
      console.error(e);
      toast('مش قادر أقرأ ' + f.name);
    }
  }
  bus.emit('media');
  return added;
}

function probeVideo(rec) {
  return new Promise((res, rej) => {
    const v = document.createElement('video');
    v.preload = 'auto'; v.muted = true; v.playsInline = true;
    v.src = mediaUrl(rec);
    const done = async () => {
      try {
        rec.dur = isFinite(v.duration) ? v.duration : 0;
        rec.w = v.videoWidth; rec.h = v.videoHeight;
        rec.thumb = await grab(v, Math.min(0.6, rec.dur * 0.2), 320);
        rec.thumbs = [];
        const n = 8;
        for (let i = 0; i < n; i++) {
          const t = rec.dur * (i + 0.5) / n;
          rec.thumbs.push(await grab(v, t, 128));
        }
        v.removeAttribute('src'); v.load();
        res(rec);
      } catch (e) { rej(e); }
    };
    v.onloadeddata = () => { if (v.videoWidth) done(); };
    v.onerror = () => rej(new Error('video error'));
    setTimeout(() => { if (!rec.dur) rej(new Error('timeout')); }, 15000);
  });
}

function grab(video, t, w) {
  return new Promise((res) => {
    const on = () => {
      try {
        const c = document.createElement('canvas');
        const ar = video.videoHeight / video.videoWidth || 0.5625;
        c.width = w; c.height = Math.round(w * ar);
        c.getContext('2d').drawImage(video, 0, 0, c.width, c.height);
        res(c.toDataURL('image/jpeg', 0.62));
      } catch (e) { res(''); }
      video.removeEventListener('seeked', on);
    };
    video.addEventListener('seeked', on);
    try { video.currentTime = Math.min(Math.max(0.05, t), Math.max(0.05, (video.duration || 1) - 0.05)); } catch (e) { res(''); }
    setTimeout(() => res(''), 4000);
  });
}

function probeImage(rec) {
  return new Promise((res, rej) => {
    const im = new Image();
    im.onload = () => {
      rec.w = im.naturalWidth; rec.h = im.naturalHeight; rec.dur = 0;
      const c = document.createElement('canvas');
      const ar = im.naturalHeight / im.naturalWidth;
      c.width = 320; c.height = Math.round(320 * ar);
      c.getContext('2d').drawImage(im, 0, 0, c.width, c.height);
      rec.thumb = c.toDataURL('image/jpeg', 0.7);
      res(rec);
    };
    im.onerror = () => rej(new Error('image error'));
    im.src = mediaUrl(rec);
  });
}

async function probeAudio(rec) {
  const buf = await rec.blob.arrayBuffer();
  const AC = window.AudioContext || window.webkitAudioContext;
  const ctx = new AC();
  try {
    const ab = await ctx.decodeAudioData(buf.slice(0));
    rec.dur = ab.duration;
    const ch = ab.getChannelData(0);
    const N = 600, step = Math.floor(ch.length / N) || 1, peaks = [];
    for (let i = 0; i < N; i++) {
      let max = 0;
      for (let j = 0; j < step; j += 8) { const v = Math.abs(ch[i * step + j] || 0); if (v > max) max = v; }
      peaks.push(Math.min(1, max));
    }
    rec.peaks = peaks;
  } catch (e) {
    rec.dur = 0; rec.peaks = null;
  } finally {
    ctx.close();
  }
  return rec;
}

export async function deleteMedia(id) {
  const rec = S.media[id];
  if (!rec) return;
  const used = (S.proj?.tracks || []).some((t) => t.clips.some((c) => c.mediaId === id));
  if (used) { toast('المقطع مستخدم في التايم لاين — احذفه الأول'); return; }
  if (urls.has(id)) { URL.revokeObjectURL(urls.get(id)); urls.delete(id); }
  delete S.media[id];
  await db.del('media', id);
  bus.emit('media');
}

// ---- canvas helpers ----
export function drawPeaks(ctx, peaks, w, h, color = 'rgba(46,230,168,.75)') {
  if (!peaks || !peaks.length) return;
  ctx.clearRect(0, 0, w, h);
  ctx.fillStyle = color;
  const n = Math.min(peaks.length, Math.floor(w / 2));
  for (let i = 0; i < n; i++) {
    const p = peaks[Math.floor(i * peaks.length / n)] || 0;
    const bh = Math.max(1, p * h * 0.9);
    ctx.fillRect(i * 2, (h - bh) / 2, 1.4, bh);
  }
}

// ---- audio decode cache ----
const bufCache = new Map();
export async function audioBuffer(ctx, rec) {
  if (bufCache.has(rec.id)) return bufCache.get(rec.id);
  const ab = await rec.blob.arrayBuffer();
  const b = await ctx.decodeAudioData(ab);
  bufCache.set(rec.id, b);
  return b;
}
