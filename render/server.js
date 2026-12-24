// ===== مشهد — سيرفر الرندر (Node + ffmpeg) =====
// بلا أي مكتبات خارجية: http خام + ffmpeg.
const http = require('http');
const fs = require('fs');
const path = require('path');
const os = require('os');
const crypto = require('crypto');
const { spawn } = require('child_process');

const PORT = process.env.PORT || 7860;
const ROOT = path.join(os.tmpdir(), 'mashhad-jobs');
const MAX_BYTES = 200 * 1024 * 1024;   // 200MB للمشروع
const TTL_MS = 60 * 60 * 1000;         // تنضيف بعد ساعة
const MAX_JOBS = 40;

fs.mkdirSync(ROOT, { recursive: true });

const jobs = new Map();   // id -> job
let queue = [];
let running = false;

function newId() { return crypto.randomBytes(9).toString('hex'); }

// صمام أمان عام: حد مهام في اليوم للسيرفر كله + مفتاح إيقاف فوري
const DAILY_MAX = parseInt(process.env.DAILY_MAX_JOBS || '100', 10);
const ADMIN_TOKEN = process.env.ADMIN_TOKEN || '';
let paused = false;
let daily = { day: new Date().toISOString().slice(0, 10), count: 0 };

function todayKey() { return new Date().toISOString().slice(0, 10); }
function dailyCount() {
  const k = todayKey();
  if (daily.day !== k) daily = { day: k, count: 0 };
  return daily.count;
}

// حد لعدد المهام لكل IP في الساعة
const RL_WINDOW = 60 * 60 * 1000;
const RL_MAX = 10;
const ipHits = new Map();   // ip -> [timestamps]

function rateLimited(req) {
  const xff = String(req.headers['x-forwarded-for'] || '').split(',').map((x) => x.trim()).filter(Boolean);
  const ip = (xff.length ? xff[xff.length - 1] : '') || req.socket.remoteAddress || 'x';   // آخر عنوان = اللي ضافه البروكسي (مش قابل للتزوير من العميل)
  const now = Date.now();
  const arr = (ipHits.get(ip) || []).filter((t) => now - t < RL_WINDOW);
  if (arr.length >= RL_MAX) { ipHits.set(ip, arr); return { limited: true, retryIn: Math.ceil((RL_WINDOW - (now - arr[0])) / 60000) }; }
  arr.push(now);
  ipHits.set(ip, arr);
  return { limited: false };
}

// ملكية المهمة: توكن بيولّده العميل، ومفيش حد يقرأ النتيجة من غيره
function owns(req, job) {
  if (!job.token) return true;              // مهمة قديمة/عميل قديم: توافق للخلف
  const h = req.headers['x-job-token'] || '';
  return typeof h === 'string' && h.length > 0 && h === job.token;
}

function send(res, code, obj, extra = {}) {
  const body = typeof obj === 'string' ? obj : JSON.stringify(obj);
  res.writeHead(code, {
    'content-type': typeof obj === 'string' ? 'text/plain; charset=utf-8' : 'application/json; charset=utf-8',
    'access-control-allow-origin': '*',
    'access-control-allow-headers': '*',
    'access-control-allow-methods': 'GET,POST,PUT,OPTIONS',
    'cache-control': 'no-store',
    ...extra,
  });
  res.end(body);
}

function readBody(req, limit = 8 * 1024 * 1024) {
  return new Promise((resolve, reject) => {
    let size = 0;
    const chunks = [];
    req.on('data', (c) => {
      size += c.length;
      if (size > limit) { reject(new Error('too large')); req.destroy(); return; }
      chunks.push(c);
    });
    req.on('end', () => resolve(Buffer.concat(chunks)));
    req.on('error', reject);
  });
}

function saveStream(req, file, job) {
  return new Promise((resolve, reject) => {
    const out = fs.createWriteStream(file);
    let size = 0;
    req.on('data', (c) => {
      size += c.length;
      job.bytes += c.length;
      if (job.bytes > MAX_BYTES) { reject(new Error('project too large')); req.destroy(); return; }
    });
    req.pipe(out);
    out.on('finish', () => resolve(size));
    out.on('error', reject);
    req.on('error', reject);
  });
}

// فلتر اللون المرفوع كـ.cube من المتصفح (نفس اللي في المعاينة)
function lookChain(job, s) {
  let out = '';
  if (s.lut) {
    const f = path.join(job.dir, s.lut).replace(/'/g, "");
    if (fs.existsSync(f)) out += `,lut3d=file='${f}':interp=tetrahedral`;
  }
  if (s.vignette) out += `,vignette=angle=PI/${Math.max(3, Math.round(3 + (1 - s.vignette) * 6))}`;
  return out;
}

// ---------- ffmpeg ----------
function fmt(n, d = 3) { return Number(n).toFixed(d); }

function audioFxChain(fx) {
  const f = fx || {};
  const out = [];
  if (f.gate?.on) out.push(`agate=threshold=${(f.gate.threshold || 0.06).toFixed(3)}:ratio=2:attack=5:release=120`);
  if (f.eq?.on) {
    out.push(`equalizer=f=220:width_type=o:width=1:g=${(f.eq.low || 0).toFixed(1)}`);
    out.push(`equalizer=f=1200:width_type=o:width=1:g=${(f.eq.mid || 0).toFixed(1)}`);
    out.push(`equalizer=f=4200:width_type=o:width=1:g=${(f.eq.high || 0).toFixed(1)}`);
  }
  if (f.comp?.on) {
    const th = Math.pow(10, (f.comp.threshold ?? -24) / 20).toFixed(4);
    out.push(`acompressor=threshold=${th}:ratio=${Math.max(1, f.comp.ratio || 4)}:attack=${Math.round((f.comp.attack || 0.01) * 1000)}:release=${Math.round((f.comp.release || 0.25) * 1000)}:makeup=${Math.max(1, Math.pow(10, (f.comp.makeup || 0) / 20)).toFixed(2)}`);
  }
  if (f.dist?.on) {
    out.push(`asoftclip=type=tanh:threshold=${(0.9 - (f.dist.drive || 0.4) * 0.6).toFixed(2)}`);
    out.push(`volume=${(1 + (f.dist.drive || 0.4) * 1.5).toFixed(2)}`);
  }
  if (f.delay?.on) {
    const d = Math.round((f.delay.time || 0.28) * 1000);
    out.push(`aecho=0.8:${(f.delay.mix || 0.25).toFixed(2)}:${d}:${(f.delay.feedback || 0.3).toFixed(2)}`);
  }
  if (f.reverb?.on) {
    const d = Math.round((f.reverb.decay || 1.6) * 1000);
    out.push(`aecho=0.9:${(f.reverb.mix || 0.25).toFixed(2)}:${Math.round(d * 0.35)}|${Math.round(d * 0.7)}:0.35|0.2`);
  }
  out.push('alimiter=limit=0.97');
  return out;
}

function buildArgs(job) {
  const m = job.manifest;
  const W = m.w || 1920, H = m.h || 1080, FPS = m.fps || 30;
  const args = [];
  const inputs = [];   // {file, kind}
  const filter = [];

  // 1) مقاطع الفيديو/الصور بالتسلسل
  const segs = (m.video || []).filter((s) => s.file);
  segs.forEach((s) => { args.push('-i', path.join(job.dir, s.file)); inputs.push({ kind: 'video', seg: s }); });
  const segLabels = [];
  segs.forEach((s, i) => {
    const idx = i;
    const dur = Math.max(0.05, s.dur || 3);
    const fit = `scale=${W}:${H}:force_original_aspect_ratio=decrease,pad=${W}:${H}:(ow-iw)/2:(oh-ih)/2:color=${(m.bg || '#000000').replace('#', '0x')},setsar=1,fps=${FPS}`;
    if (s.type === 'image') {
      filter.push(`[${idx}:v]${fit},trim=duration=${fmt(dur)},setpts=PTS-STARTPTS${lookChain(job, s)}[v${idx}]`);
    } else {
      filter.push(`[${idx}:v]trim=start=${fmt(s.in || 0)}:duration=${fmt(dur)},setpts=PTS-STARTPTS,${fit}${lookChain(job, s)}[v${idx}]`);
    }
    segLabels.push(`[v${idx}]`);
  });

  // نمدّد صورة آخر مقطع لحد طول التايم لاين بالظبط (مش بالمدد الاسمية — ممكن المصدر أقصر)
  const target = Math.max(0.1, m.duration || 5);
  if (segLabels.length === 0) {
    filter.push(`color=c=${(m.bg || '#000000').replace('#', '0x')}:s=${W}x${H}:d=${fmt(m.duration || 5)}:r=${FPS}[base]`);
  } else if (segLabels.length === 1) {
    filter.push(`${segLabels[0]}null[rawbase]`);
  } else {
    filter.push(`${segLabels.join('')}concat=n=${segLabels.length}:v=1:a=0[rawbase]`);
  }
  if (segLabels.length > 0) {
    filter.push(`[rawbase]tpad=stop_mode=clone:stop_duration=${fmt(target)}[base]`);
  }

  // 2) طبقات PNG (نص/ستيكرز/أشكال مرسومة في المتصفح)
  let vIdx = segs.length;
  let cur = 'base';
  (m.overlays || []).forEach((ov, k) => {
    if (!ov.file) return;
    args.push('-i', path.join(job.dir, ov.file));
    filter.push(`[${vIdx}:v]scale=${W}:${H},format=rgba[ov${k}]`);
    const en = `enable='between(t,${fmt(ov.start || 0)},${fmt(ov.end || 1)})'`;
    filter.push(`[${cur}][ov${k}]overlay=0:0:${en}[o${k}]`);
    cur = `o${k}`;
    vIdx++;
  });

  // 3) الصوت
  const auds = (m.audio || []).filter((a) => a.file);
  const aLabels = [];
  auds.forEach((a, i) => {
    args.push('-i', path.join(job.dir, a.file));
    const idx = vIdx + i;
    const start = Math.max(0, a.start || 0);
    const dur = Math.max(0.05, a.dur || 5);
    const vol = (a.volume ?? 1);
    const chain = [
      `atrim=start=${fmt(a.in || 0)}:duration=${fmt(dur)}`,
      'asetpts=PTS-STARTPTS',
      `volume=${fmt(vol)}`,
    ];
    if (a.fadeIn) chain.push(`afade=t=in:st=0:d=${fmt(a.fadeIn)}`);
    if (a.fadeOut) chain.push(`afade=t=out:st=${fmt(Math.max(0, dur - a.fadeOut))}:d=${fmt(a.fadeOut)}`);
    chain.push(...audioFxChain(a.fx));
    if (start > 0) chain.push(`adelay=${Math.round(start * 1000)}|${Math.round(start * 1000)}`);
    chain.push('apad');   // نكمّل صمت لحد نهاية التايم لاين (الصوت ما يخلصش قبل الصورة)
    filter.push(`[${idx}:a]${chain.join(',')}[a${i}]`);
    aLabels.push(`[a${i}]`);
  });

  let aMap = null;
  if (aLabels.length === 1) {
    filter.push(`${aLabels[0]}anull[aout]`);
    aMap = 'aout';
  } else if (aLabels.length > 1) {
    filter.push(`${aLabels.join('')}amix=inputs=${aLabels.length}:normalize=0:dropout_transition=0[aout]`);
    aMap = 'aout';
  }

  args.push('-filter_complex', filter.join(';'));
  args.push('-map', `[${cur}]`);
  if (aMap) args.push('-map', `[${aMap}]`);
  args.push('-t', fmt(m.duration || 5));
  args.push('-c:v', 'libx264', '-preset', 'veryfast', '-crf', '22', '-pix_fmt', 'yuv420p');
  if (aMap) args.push('-c:a', 'aac', '-b:a', '160k');
  args.push('-movflags', '+faststart', '-y', path.join(job.dir, 'out.mp4'));
  return args;
}

function runJob(job) {
  job.status = 'rendering';
  job.progress = 0;
  const total = Math.max(0.1, job.manifest.duration || 5);
  let args;
  try { args = buildArgs(job); } catch (e) { job.status = 'error'; job.error = String(e.message || e); drain(); return; }

  fs.writeFileSync(path.join(job.dir, 'cmd.txt'), 'ffmpeg ' + args.join(' '));
  const p = spawn('ffmpeg', args, { cwd: job.dir });
  let errBuf = '';
  p.stderr.on('data', (d) => {
    errBuf += d.toString();
    if (errBuf.length > 40000) errBuf = errBuf.slice(-20000);
    const m = /time=(\d+):(\d+):(\d+\.\d+)/.exec(errBuf.slice(-400));
    if (m) {
      const t = (+m[1]) * 3600 + (+m[2]) * 60 + (+m[3]);
      job.progress = Math.min(0.99, t / total);
    }
  });
  p.on('close', (code) => {
    if (code === 0 && fs.existsSync(path.join(job.dir, 'out.mp4'))) {
      job.status = 'done';
      job.progress = 1;
      job.size = fs.statSync(path.join(job.dir, 'out.mp4')).size;
    } else {
      job.status = 'error';
      job.error = 'ffmpeg exit ' + code + ': ' + errBuf.slice(-500);
    }
    drain();
  });
}

function drain() {
  if (running) return;
  const next = queue.shift();
  if (!next) return;
  const job = jobs.get(next);
  if (!job || job.status !== 'queued') { drain(); return; }
  running = true;
  runJob(job);
  const iv = setInterval(() => {
    if (job.status === 'done' || job.status === 'error') { clearInterval(iv); running = false; }
  }, 500);
}

// ---------- cleanup ----------
setInterval(() => {
  const now = Date.now();
  for (const [id, job] of jobs) {
    if (now - job.created > TTL_MS) {
      try { fs.rmSync(job.dir, { recursive: true, force: true }); } catch (e) {}
      jobs.delete(id);
    }
  }
  if (jobs.size > MAX_JOBS) {
    const sorted = [...jobs.entries()].sort((a, b) => a[1].created - b[1].created);
    for (const [id, job] of sorted.slice(0, jobs.size - MAX_JOBS)) {
      try { fs.rmSync(job.dir, { recursive: true, force: true }); } catch (e) {}
      jobs.delete(id);
    }
  }
}, 60 * 1000);

// ---------- http ----------
const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, 'http://x');
  const p = url.pathname;

  if (req.method === 'OPTIONS') return send(res, 204, '');

  if (p === '/health' || p === '/') return send(res, 200, { ok: true, jobs: jobs.size, queue: queue.length, paused: paused, today: dailyCount(), dailyMax: DAILY_MAX });

  // إدارة: إيقاف/تشغيل استقبال المهام بتوكن
  if (p.startsWith('/api/admin/')) {
    if (!ADMIN_TOKEN || req.headers['x-admin-token'] !== ADMIN_TOKEN) return send(res, 403, { error: 'forbidden' });
    if (p === '/api/admin/status') return send(res, 200, { paused: paused, today: dailyCount(), dailyMax: DAILY_MAX, jobs: jobs.size, queue: queue.length, uptimeSec: Math.round(process.uptime()) });
    if (p === '/api/admin/stop' && req.method === 'POST') { paused = true; return send(res, 200, { paused: true }); }
    if (p === '/api/admin/start' && req.method === 'POST') { paused = false; return send(res, 200, { paused: false }); }
    return send(res, 404, { error: 'unknown admin route' });
  }

  // POST /api/jobs
  if (p === '/api/jobs' && req.method === 'POST') {
    if (paused) return send(res, 503, { error: 'paused', message: 'السيرفر متوقف مؤقتًا عن استقبال مهام جديدة. جرّب بعدين أو صدّر في المتصفح.' });
    if (dailyCount() >= DAILY_MAX) return send(res, 429, { error: 'daily limit', message: `السيرفر وصل للحد اليومي (${DAILY_MAX} مهمة). جرّب بكرة أو صدّر في المتصفح.`, dailyMax: DAILY_MAX });
    const rl = rateLimited(req);
    if (rl.limited) return send(res, 429, { error: 'rate limited', message: `وصلت للحد الأقصى (${RL_MAX} مهمة في الساعة). جرّب تاني بعد ${rl.retryIn} دقيقة.`, retryInMinutes: rl.retryIn });
    try {
      const body = JSON.parse((await readBody(req)).toString('utf8'));
      const id = newId();
      const dir = path.join(ROOT, id);
      fs.mkdirSync(dir, { recursive: true });
      const tok = typeof body.token === 'string' && /^[\w-]{8,64}$/.test(body.token) ? body.token : null;
      const job = { id, dir, manifest: body.manifest || body, status: 'uploading', progress: 0, bytes: 0, created: Date.now(), error: null, token: tok };
      jobs.set(id, job);
      daily.count = dailyCount() + 1;
      return send(res, 200, { id, maxBytes: MAX_BYTES });
    } catch (e) { return send(res, 400, { error: String(e.message || e) }); }
  }

  // PUT /api/jobs/:id/asset/:name
  let m = /^\/api\/jobs\/([a-f0-9]+)\/asset\/([\w.\-]+)$/.exec(p);
  if (m && (req.method === 'PUT' || req.method === 'POST')) {
    const job = jobs.get(m[1]);
    if (!job) return send(res, 404, { error: 'no job' });
    if (!owns(req, job)) return send(res, 403, { error: 'forbidden' });
    const name = m[2].replace(/[^\w.\-]/g, '_');
    try {
      const n = await saveStream(req, path.join(job.dir, name), job);
      return send(res, 200, { ok: true, name, bytes: n });
    } catch (e) { return send(res, 413, { error: String(e.message || e) }); }
  }

  m = /^\/api\/jobs\/([a-f0-9]+)\/start$/.exec(p);
  if (m && req.method === 'POST') {
    const job = jobs.get(m[1]);
    if (!job) return send(res, 404, { error: 'no job' });
    if (!owns(req, job)) return send(res, 403, { error: 'forbidden' });
    job.status = 'queued';
    queue.push(job.id);
    drain();
    return send(res, 200, { ok: true, status: 'queued', position: queue.length });
  }

  m = /^\/api\/jobs\/([a-f0-9]+)$/.exec(p);
  if (m && req.method === 'GET') {
    const job = jobs.get(m[1]);
    if (!job) return send(res, 404, { error: 'no job' });
    if (!owns(req, job)) return send(res, 403, { error: 'forbidden' });
    return send(res, 200, {
      id: job.id, status: job.status, progress: +job.progress.toFixed(3),
      error: job.error, size: job.size || 0, queue: queue.indexOf(job.id),
    });
  }

  m = /^\/api\/jobs\/([a-f0-9]+)\/out$/.exec(p);
  if (m && req.method === 'GET') {
    const job = jobs.get(m[1]);
    if (!job) return send(res, 404, { error: 'no job' });
    if (!owns(req, job)) return send(res, 403, { error: 'forbidden' });
    const f = path.join(job.dir, 'out.mp4');
    if (!fs.existsSync(f)) return send(res, 404, { error: 'not ready' });
    const st = fs.statSync(f);
    res.writeHead(200, {
      'content-type': 'video/mp4',
      'content-length': st.size,
      'content-disposition': 'attachment; filename="mashhad.mp4"',
      'access-control-allow-origin': '*',
    });
    fs.createReadStream(f).pipe(res);
    return;
  }

  send(res, 404, { error: 'not found' });
});

server.listen(PORT, () => console.log('mashhad render on ' + PORT));
