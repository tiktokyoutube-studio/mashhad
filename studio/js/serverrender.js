// ===== رندر على السيرفر (ffmpeg) مع رجوع تلقائي للتصدير المحلي =====
import { S, duration } from './state.js?v=33';
import { drawClip } from './render.js?v=33';
import { mediaUrl } from './media.js?v=33';
import { toast } from './util.js?v=33';
import { gradeToCube } from './filters.js?v=33';

const LS_KEY = 'mashhad_render_url';
export function serverURL() {
  return (localStorage.getItem(LS_KEY) || '').replace(/\/+$/, '');
}
export function setServerURL(u) {
  localStorage.setItem(LS_KEY, (u || '').trim());
}

async function wake(base, tries = 3) {
  // السيرفر المجاني بينام بعد 15 دقيقة، وأول طلب بياخد ~50 ثانية → مهلة المحاولة 60 ثانية.
  // لكن لو العنوان نفسه مش موجود/الشبكة مقطوعة، منستناش أكتر من ~20 ثانية وبعدها رجوع محلي فورًا.
  const t0 = Date.now();
  for (let i = 0; i < tries; i++) {
    try {
      const r = await fetch(base + '/health', { cache: 'no-store', signal: AbortSignal.timeout(60000) });
      if (r.ok) return true;
    } catch (e) {}
    if (Date.now() - t0 > 20000) return false;
    await new Promise((res) => setTimeout(res, 2500));
  }
  return false;
}

// نرسم طبقات النص/الستيكرز/الأشكال PNG في المتصفح (تشكيل عربي مضبوط 100% ومطابق للمعاينة)
async function rasterizeOverlay(clip) {
  const cv = document.createElement('canvas');
  cv.width = S.proj.w; cv.height = S.proj.h;
  const ctx = cv.getContext('2d');
  ctx.clearRect(0, 0, cv.width, cv.height);
  const t = clip.start + Math.max(0.05, Math.min(clip.dur - 0.01, Math.max(clip.fadeIn || 0, clip.text?.animDur || 0) + 0.15));
  drawClip(ctx, clip, t);
  return new Promise((res) => cv.toBlob((b) => res(b), 'image/png'));
}

// توكن ملكية المهمة: بيتولّد في المتصفح، والسيرفر بيطلبه لأي قراءة أو تنزيل
function newJobToken() {
  const b = new Uint8Array(16);
  (crypto.getRandomValues ? crypto : window.crypto).getRandomValues(b);
  return Array.from(b, (x) => x.toString(16).padStart(2, '0')).join('');
}

export function buildManifest() {
  const W = S.proj.w, H = S.proj.h;
  const manifest = { w: W, h: H, fps: S.proj.fps || 30, bg: S.proj.bg || '#000000', duration: +duration().toFixed(3), video: [], overlays: [], audio: [] };
  const assets = [];   // {name, blob}

  let vi = 0, oi = 0, ai = 0;
  for (const tr of S.proj.tracks) {
    if (tr.hidden) continue;
    const clips = [...tr.clips].sort((a, b) => a.start - b.start);
    for (const c of clips) {
      if (c.kind === 'video' || c.kind === 'image') {
        const rec = S.media[c.mediaId];
        if (!rec) continue;
        const name = `v${vi++}_${c.id}.${(rec.mime || '').includes('mp4') ? 'mp4' : (rec.mime || '').includes('webm') ? 'webm' : 'bin'}`;
        assets.push({ name, blob: rec.blob });
        const vrec = { file: name, type: c.kind === 'image' ? 'image' : 'video', dur: c.dur, in: c.in || 0 };
        // فلتر اللون: نفس بارامترات المعاينة بتتحول لملف .cube والتصدير بيستخدم lut3d
        if (c.look && c.look.g) {
          const lname = `lut${vi}_${c.id}.cube`;
          assets.push({ name: lname, blob: new Blob([gradeToCube(c.look.g, 17)], { type: 'text/plain' }) });
          vrec.lut = lname;
          if (c.look.g.vignette) vrec.vignette = c.look.g.vignette;
        }
        manifest.video.push(vrec);
        // صوت الفيديو نفسه
        if (c.kind === 'video' && (c.volume ?? 1) > 0) {
          manifest.audio.push({ file: name, start: c.start, dur: c.dur, in: c.in || 0, volume: c.volume ?? 1, fadeIn: c.fadeIn || 0, fadeOut: c.fadeOut || 0, fx: tr.fx || {} });
        }
      } else if (c.kind === 'audio') {
        const rec = S.media[c.mediaId];
        if (!rec) continue;
        const name = `a${ai++}_${c.id}.mp3`;
        assets.push({ name, blob: rec.blob });
        manifest.audio.push({ file: name, start: c.start, dur: c.dur, in: c.in || 0, volume: c.volume ?? 1, fadeIn: c.fadeIn || 0, fadeOut: c.fadeOut || 0, fx: tr.fx || {} });
      } else if (c.kind === 'text' || c.kind === 'sticker' || c.kind === 'shape') {
        manifest.overlays.push({ file: null, start: c.start, end: c.start + c.dur, _clip: c });
      }
    }
  }
  return { manifest, assets };
}

export async function renderOnServer({ onProgress = () => {}, onStage = () => {} } = {}) {
  const base = serverURL();
  if (!base) throw new Error('مفيش سيرفر متسجل');
  onStage('waking');
  const ok = await wake(base);
  if (!ok) throw new Error('السيرفر مش راضي يصحى');

  const { manifest, assets } = buildManifest();
  // نرسم الطبقات
  onStage('layers');
  let li = 0;
  for (const ov of manifest.overlays) {
    const blob = await rasterizeOverlay(ov._clip);
    const name = `o${li++}_${ov._clip.id}.png`;
    assets.push({ name, blob });
    ov.file = name;
    delete ov._clip;
  }

  onStage('creating');
  const token = newJobToken();
  const jr = await fetch(base + '/api/jobs', {
    method: 'POST', headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ manifest, token }),
  });
  if (jr.status === 429) {
    const e = await jr.json().catch(() => ({}));
    throw new Error(e.message || 'وصلت للحد الأقصى من مهام الرندر. جرّب بعد شوية.');
  }
  if (!jr.ok) throw new Error('فشل إنشاء المهمة');
  const { id } = await jr.json();
  const H = { 'x-job-token': token };

  let done = 0;
  for (const a of assets) {
    const r = await fetch(`${base}/api/jobs/${id}/asset/${encodeURIComponent(a.name)}`, {
      method: 'PUT', headers: { 'content-type': 'application/octet-stream', 'x-job-token': token }, body: a.blob,
    });
    if (!r.ok) throw new Error('فشل رفع الأصول');
    done += a.blob.size;
    onProgress(Math.min(0.35, 0.35 * done / Math.max(1, assets.reduce((s, x) => s + x.blob.size, 0))));
  }

  onStage('rendering');
  await fetch(`${base}/api/jobs/${id}/start`, { method: 'POST', headers: H });

  const t0 = Date.now();
  while (Date.now() - t0 < 20 * 60 * 1000) {
    await new Promise((r) => setTimeout(r, 2000));
    const st = await fetch(`${base}/api/jobs/${id}`, { cache: 'no-store', headers: H }).then((r) => r.json()).catch(() => null);
    if (!st) continue;
    if (st.status === 'error') throw new Error(st.error || 'فشل الرندر');
    if (st.status === 'done') {
      onProgress(0.99);
      const blob = await fetch(`${base}/api/jobs/${id}/out`, { headers: H }).then((r) => r.blob());
      if (!blob || !blob.size) throw new Error('الملف رجع فاضي');
      onProgress(1);
      return { blob, ext: 'mp4', size: blob.size };
    }
    onProgress(0.35 + 0.64 * Math.min(0.98, st.progress || 0));
  }
  throw new Error('السيرفر خد وقت أطول من المتوقع');
}

export async function exportWithFallback({ onProgress, onStage, localExport }) {
  try {
    return await renderOnServer({ onProgress, onStage });
  } catch (e) {
    console.warn('server render failed, falling back', e);
    toast('رندر السيرفر مش متاح — بنصدّر في المتصفح');
    onStage('local');
    return await localExport();
  }
}
