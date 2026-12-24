// ===== مشهد — تنزيل للمشاهدة أوفلاين (IndexedDB) =====
import { supabase, state, toast } from './lib.js';

const DB_NAME = 'mashhad-offline';
const STORE = 'videos';
const LIMIT_KEY = 'mashhad_offline_limit_mb';
const DEFAULT_LIMIT = 1024;

let dbPromise = null;
function db() {
  if (!dbPromise) {
    dbPromise = new Promise((resolve, reject) => {
      const req = indexedDB.open(DB_NAME, 1);
      req.onupgradeneeded = () => {
        const d = req.result;
        if (!d.objectStoreNames.contains(STORE)) d.createObjectStore(STORE, { keyPath: 'id' });
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
  }
  return dbPromise;
}

function tx(mode, fn) {
  return db().then(d => new Promise((resolve, reject) => {
    const t = d.transaction(STORE, mode);
    const store = t.objectStore(STORE);
    const out = fn(store);
    t.oncomplete = () => resolve(out && out.result !== undefined ? out.result : out);
    t.onerror = () => reject(t.error);
    t.onabort = () => reject(t.error);
  }));
}

export async function offlineList() {
  const rows = await tx('readonly', s => s.getAll());
  return (rows || []).sort((a, b) => b.savedAt - a.savedAt);
}

export async function offlineGet(id) {
  return tx('readonly', s => s.get(id));
}

export async function offlineRemove(id) {
  return tx('readwrite', s => s.delete(id));
}

export async function offlineClear() {
  return tx('readwrite', s => s.clear());
}

export function limitMB() {
  const v = Number(localStorage.getItem(LIMIT_KEY));
  return v > 0 ? v : DEFAULT_LIMIT;
}
export function setLimitMB(mb) {
  localStorage.setItem(LIMIT_KEY, String(Math.max(50, Number(mb) || DEFAULT_LIMIT)));
}

export async function storageInfo() {
  let used = 0, quota = 0;
  try {
    const est = await navigator.storage.estimate();
    used = est.usage || 0; quota = est.quota || 0;
  } catch (e) { /* ignore */ }
  const rows = await offlineList();
  const offlineBytes = rows.reduce((a, r) => a + (r.size || 0), 0);
  return { used, quota, offlineBytes, count: rows.length, limitBytes: limitMB() * 1024 * 1024 };
}

export async function requestPersist() {
  try { if (navigator.storage && navigator.storage.persist) return await navigator.storage.persist(); } catch (e) {}
  return false;
}

// ما ينفعش ننزّل يوتيوب (مفيش ملف). الأرشيف والرفع ينفعوا.
export function offlineSource(video) {
  if (!video) return null;
  if (video.source === 'youtube') return null;
  if (video.source === 'archive') {
    const f = (video.embed_file || '').trim();
    if (!video.archive_id || !/\.mp4$/i.test(f)) return null;
    return `https://archive.org/download/${encodeURIComponent(video.archive_id)}/${encodeURIComponent(f)}`;
  }
  if (video.storage_path) {
    return supabase.storage.from('videos').getPublicUrl(video.storage_path).data.publicUrl;
  }
  return null;
}

export function offlineBlockedReason(video) {
  if (!video) return 'الفيديو مش متاح';
  if (video.source === 'youtube') return 'الفيديوهات المتضمنة من يوتيوب مش بتتقدر تتنزّل أوفلاين';
  return 'الفيديو ده مش متاح للتنزيل';
}

async function blobToPoster(url) {
  try {
    const res = await fetch(url, { mode: 'cors' });
    if (!res.ok) return null;
    return await res.blob();
  } catch (e) { return null; }
}

export async function offlineDownload(video, onProgress) {
  const url = offlineSource(video);
  if (!url) throw new Error(offlineBlockedReason(video));
  await requestPersist();

  const res = await fetch(url);
  if (!res.ok) throw new Error('الخادم رفض التنزيل (' + res.status + ')');
  const total = Number(res.headers.get('content-length') || 0);
  const type = res.headers.get('content-type') || 'video/mp4';
  const reader = res.body.getReader();
  const chunks = [];
  let received = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    chunks.push(value);
    received += value.length;
    if (onProgress) onProgress(received, total);
    if (total && received > total * 1.2) break;
  }
  const blob = new Blob(chunks, { type });

  let poster = null;
  if (video.thumbnail_path) {
    const pUrl = video.source === 'archive'
      ? `https://archive.org/services/img/${video.archive_id}`
      : supabase.storage.from('media').getPublicUrl(video.thumbnail_path).data.publicUrl;
    poster = await blobToPoster(pUrl);
  }

  const rec = {
    id: video.id,
    title: video.title || '',
    duration_seconds: Number(video.duration_seconds || 0),
    source: video.source || 'upload',
    channel: video.channel?.display_name || video.external_channel || '',
    blob, poster, size: blob.size, type,
    savedAt: Date.now()
  };
  await tx('readwrite', s => s.put(rec));
  await enforceLimit(video.id);
  try {
    await supabase.rpc('record_offline_download', { p_video: video.id, p_session: state.sessionId, p_bytes: blob.size });
  } catch (e) { /* analytics is best-effort */ }
  return { size: blob.size, count: chunks.length };
}

async function enforceLimit(keepId) {
  const limit = limitMB() * 1024 * 1024;
  let rows = await offlineList();
  let total = rows.reduce((a, r) => a + (r.size || 0), 0);
  const removed = [];
  while (total > limit && rows.length > 1) {
    const oldest = rows.filter(r => r.id !== keepId).pop();
    if (!oldest) break;
    await offlineRemove(oldest.id);
    total -= oldest.size || 0;
    removed.push(oldest.title);
    rows = rows.filter(r => r.id !== oldest.id);
  }
  if (removed.length) toast('مسحت ' + removed.length + ' فيديو قديم عشان المساحة', 'ok');
}

export async function offlineUrlFor(id) {
  const rec = await offlineGet(id);
  if (!rec || !rec.blob) return null;
  return URL.createObjectURL(rec.blob);
}

export function fmtBytes(n) {
  n = Number(n) || 0;
  if (n < 1024) return n + ' بايت';
  if (n < 1024 * 1024) return (n / 1024).toFixed(0) + ' كيلو';
  if (n < 1024 * 1024 * 1024) return (n / 1024 / 1024).toFixed(1) + ' ميجا';
  return (n / 1024 / 1024 / 1024).toFixed(2) + ' جيجا';
}
