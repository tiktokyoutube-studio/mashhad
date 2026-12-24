// ===== تصدير MP4 من المتصفح =====
import { S, duration, bus } from './state.js?v=26';
import { canvasEl, renderAt } from './render.js?v=26';
import { play, stop, audioDestination, ensureAudio } from './playback.js?v=26';
import { toast, download } from './util.js?v=26';

const MIMES = [
  'video/mp4;codecs=avc1.4d002a,mp4a.40.2',
  'video/mp4;codecs=avc1.42E01E,mp4a.40.2',
  'video/mp4;codecs=h264,aac',
  'video/mp4',
  'video/webm;codecs=vp9,opus',
  'video/webm;codecs=vp8,opus',
  'video/webm',
];

export function pickMime() {
  if (!window.MediaRecorder) return null;
  for (const m of MIMES) { try { if (MediaRecorder.isTypeSupported(m)) return m; } catch (e) {} }
  return null;
}

export function exportSupported() {
  return !!(window.MediaRecorder && canvasEl().captureStream && pickMime());
}

export async function exportVideo({ bitrate = 8_000_000, onProgress = () => {}, onState = () => {} } = {}) {
  const dur = duration();
  if (dur < 0.2) throw new Error('التايم لاين فاضي — ضيف مقطع الأول');
  const mime = pickMime();
  if (!mime) throw new Error('المتصفح ده مش بيدعم التسجيل — جرّب Chrome');
  const cv = canvasEl();
  ensureAudio();
  stop(true);
  S.time = 0;
  renderAt(0);

  const stream = cv.captureStream(S.proj.fps || 30);
  const dest = audioDestination();
  dest.stream.getAudioTracks().forEach((t) => stream.addTrack(t));

  const rec = new MediaRecorder(stream, { mimeType: mime, videoBitsPerSecond: bitrate, audioBitsPerSecond: 128_000 });
  const chunks = [];
  rec.ondataavailable = (e) => { if (e.data && e.data.size) chunks.push(e.data); };
  const stopped = new Promise((res) => { rec.onstop = res; });
  onState('recording');
  rec.start(250);

  const tickP = setInterval(() => onProgress(Math.min(0.99, S.time / dur)), 120);
  await new Promise((res) => {
    play(0, () => res());
  });
  clearInterval(tickP);
  onProgress(0.99);
  // small tail so the last frame lands
  await new Promise((r) => setTimeout(r, 320));
  try { rec.stop(); } catch (e) {}
  await stopped;
  stream.getTracks().forEach((t) => { if (t.kind === 'video') t.stop(); });
  onProgress(1);
  const type = mime.split(';')[0];
  const blob = new Blob(chunks, { type });
  const ext = type.includes('mp4') ? 'mp4' : 'webm';
  return { blob, ext, mime, size: blob.size };
}

export function saveBlob(blob, ext, name) {
  const safe = (name || 'مشهد').replace(/[\\/:*?"<>|]/g, '_').slice(0, 60);
  download(blob, `${safe}.${ext}`);
}
