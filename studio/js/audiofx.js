// ===== مؤثرات صوت حقيقية (Web Audio API) لكل مسار =====
// السلسلة: مدخل → جيت → EQ ثلاثي → كومبريسور → ديستورشن → ديلاي → ريفيرب/كونفولوشن → مخرج
// كل المؤثرات بتشتغل لايف وأثناء التصدير لأنها جوه نفس الجراف اللي بيغذي المسجّل.

export const DEFAULT_FX = {
  gate: { on: false, threshold: 0.06 },
  eq: { on: false, low: 0, mid: 0, high: 0 },
  comp: { on: false, threshold: -24, ratio: 4, attack: 0.01, release: 0.25, makeup: 0 },
  dist: { on: false, drive: 0.35, tone: 0.5, mix: 0.5 },
  delay: { on: false, time: 0.28, feedback: 0.3, mix: 0.25 },
  reverb: { on: false, decay: 1.6, mix: 0.25 },
  conv: { on: false, mix: 0.3, irName: '' },
  duck: { on: false, amount: 0.6, threshold: 0.04 },
};

export function normFx(fx) {
  const out = {};
  for (const k of Object.keys(DEFAULT_FX)) out[k] = { ...DEFAULT_FX[k], ...(fx?.[k] || {}) };
  return out;
}

// ---------- curves ----------
export function gateCurve(threshold = 0.06, depth = 0.15) {
  const n = 2048, c = new Float32Array(n);
  const t = Math.max(0.001, threshold);
  for (let i = 0; i < n; i++) {
    const x = (i / (n - 1)) * 2 - 1;
    const a = Math.abs(x);
    // expander: تحت العتبة بنخفّض الإشارة، فوقها بتعدي زي ما هي
    const g = a < t ? Math.pow(a / t, 3) * depth : 1;
    c[i] = x * g;
  }
  return c;
}

export function distCurve(drive = 0.35, tone = 0.5) {
  const n = 2048, c = new Float32Array(n);
  const k = 1 + drive * 40;
  for (let i = 0; i < n; i++) {
    const x = (i / (n - 1)) * 2 - 1;
    let y = Math.tanh(k * x) / Math.tanh(k);
    // tone: ناعم = بيسطّح التوب
    y = y * (0.6 + tone * 0.6);
    c[i] = Math.max(-1, Math.min(1, y));
  }
  return c;
}

// impulse response قصير (توليد رياضي — مفيش ملفات خارجية)
export function makeIR(ctx, decay = 1.6) {
  const rate = ctx.sampleRate;
  const len = Math.max(rate * 0.25, Math.min(rate * 4, rate * decay));
  const buf = ctx.createBuffer(2, len, rate);
  for (let ch = 0; ch < 2; ch++) {
    const d = buf.getChannelData(ch);
    let lp = 0;
    for (let i = 0; i < len; i++) {
      const t = i / len;
      const env = Math.pow(1 - t, 2.4);
      const noise = (Math.random() * 2 - 1);
      lp = lp * 0.62 + noise * 0.38;          // تلوين: صوت أنعم كل ما الوقت يعدي
      d[i] = lp * env * (1 - t * 0.2);
    }
  }
  return buf;
}

// ---------- build ----------
export function buildChain(ctx, fxIn, dest) {
  const fx = normFx(fxIn);
  const input = ctx.createGain();

  const gate = ctx.createWaveShaper();
  gate.curve = gateCurve(fx.gate.threshold);

  const eqL = ctx.createBiquadFilter(); eqL.type = 'lowshelf'; eqL.frequency.value = 220;
  const eqM = ctx.createBiquadFilter(); eqM.type = 'peaking'; eqM.frequency.value = 1200; eqM.Q.value = 1;
  const eqH = ctx.createBiquadFilter(); eqH.type = 'highshelf'; eqH.frequency.value = 4200;

  const comp = ctx.createDynamicsCompressor();
  const makeup = ctx.createGain();

  // dist (dry/wet)
  const dIn = ctx.createGain();
  const dDry = ctx.createGain(); const dWet = ctx.createGain();
  const shaper = ctx.createWaveShaper();
  const preGain = ctx.createGain();

  // delay
  const dlIn = ctx.createGain();
  const dlDry = ctx.createGain(); const dlWet = ctx.createGain();
  const delay = ctx.createDelay(2);
  const fb = ctx.createGain();
  const dlTone = ctx.createBiquadFilter(); dlTone.type = 'lowpass'; dlTone.frequency.value = 3200;

  // reverb/convolution
  const rvIn = ctx.createGain();
  const rvDry = ctx.createGain(); const rvWet = ctx.createGain();
  const conv = ctx.createConvolver();
  conv.buffer = makeIR(ctx, fx.reverb.decay);

  const limiter = ctx.createDynamicsCompressor();
  limiter.threshold.value = -1.5;
  limiter.knee.value = 0;
  limiter.ratio.value = 20;
  limiter.attack.value = 0.002;
  limiter.release.value = 0.12;

  const out = ctx.createGain();
  const analyser = ctx.createAnalyser();
  analyser.fftSize = 1024;
  const analyserBuf = new Float32Array(analyser.fftSize);

  // wiring
  input.connect(gate);
  gate.connect(eqL); eqL.connect(eqM); eqM.connect(eqH); eqH.connect(comp);
  comp.connect(makeup); makeup.connect(dIn);
  dIn.connect(dDry); dDry.connect(dlIn);
  dIn.connect(preGain); preGain.connect(shaper); shaper.connect(dWet); dWet.connect(dlIn);

  dlIn.connect(dlDry); dlDry.connect(rvIn);
  dlIn.connect(delay); delay.connect(dlTone); dlTone.connect(fb); fb.connect(delay);
  dlTone.connect(dlWet); dlWet.connect(rvIn);

  rvIn.connect(rvDry); rvDry.connect(limiter);
  rvIn.connect(conv); conv.connect(rvWet); rvWet.connect(limiter);

  limiter.connect(out);
  out.connect(analyser);
  analyser.connect(dest);

  const chain = { input, out, analyser, analyserBuf, limiter, nodes: { limiter, gate, eqL, eqM, eqH, comp, makeup, dDry, dWet, shaper, preGain, dlDry, dlWet, delay, fb, dlTone, rvDry, rvWet, conv }, fx };

  chain.update = (nextFx) => {
    const f = normFx(nextFx);
    Object.assign(chain.fx, f);
    // gate
    gate.curve = gateCurve(f.gate.on ? f.gate.threshold : 0.0001);
    // eq
    const eqOn = f.eq.on;
    eqL.gain.value = eqOn ? f.eq.low : 0;
    eqM.gain.value = eqOn ? f.eq.mid : 0;
    eqH.gain.value = eqOn ? f.eq.high : 0;
    // comp
    comp.threshold.value = f.comp.on ? f.comp.threshold : 0;
    comp.ratio.value = f.comp.on ? Math.max(1, f.comp.ratio) : 1;
    comp.attack.value = f.comp.attack;
    comp.release.value = f.comp.release;
    comp.knee.value = f.comp.on ? 6 : 0;
    makeup.gain.value = f.comp.on ? Math.pow(10, (f.comp.makeup || 0) / 20) : 1;
    // dist
    shaper.curve = distCurve(f.dist.drive, f.dist.tone);
    preGain.gain.value = f.dist.on ? 1 + f.dist.drive * 3 : 1;
    dWet.gain.value = f.dist.on ? f.dist.mix : 0;
    dDry.gain.value = f.dist.on ? 1 - f.dist.mix : 1;
    // delay
    delay.delayTime.value = Math.max(0.02, Math.min(2, f.delay.time));
    fb.gain.value = f.delay.on ? Math.min(0.9, f.delay.feedback) : 0;
    dlWet.gain.value = f.delay.on ? f.delay.mix : 0;
    dlDry.gain.value = 1;
    // reverb
    rvWet.gain.value = f.reverb.on ? f.reverb.mix : 0;
    rvDry.gain.value = 1;
    // conv (لو فيه IR مرفوع) — بيشارك مسار الريفيرب
    if (f.conv.on) { rvWet.gain.value = Math.max(rvWet.gain.value, f.conv.mix); }
  };

  chain.update(fx);
  return chain;
}

// قياس RMS من التحليل
export function chainRMS(chain) {
  if (!chain) return 0;
  chain.analyser.getFloatTimeDomainData(chain.analyserBuf);
  let s = 0;
  for (let i = 0; i < chain.analyserBuf.length; i++) s += chain.analyserBuf[i] ** 2;
  return Math.sqrt(s / chain.analyserBuf.length);
}

// ---------- قياس: إشارة اختبار → السلسلة → أرقام ----------
function bandEnergy(data, sr) {
  // مرشّحات بسيطة من الرتبة الأولى لحساب طاقة ثلاث نطاقات
  let lp = 0, hpPrev = 0, hp = 0;
  let eLow = 0, eMid = 0, eHigh = 0;
  const a = Math.exp(-2 * Math.PI * 300 / sr);
  const b = Math.exp(-2 * Math.PI * 3000 / sr);
  for (let i = 0; i < data.length; i++) {
    lp = a * lp + (1 - a) * data[i];
    const hpOut = b * (hpPrev + data[i] - (i ? data[i - 1] : 0));
    hpPrev = hpOut;
    const low = lp, high = hpOut, mid = data[i] - low - high;
    eLow += low * low; eMid += mid * mid; eHigh += high * high;
  }
  const n = data.length || 1;
  return { low: Math.sqrt(eLow / n), mid: Math.sqrt(eMid / n), high: Math.sqrt(eHigh / n) };
}

function stats(buf) {
  const d = buf.getChannelData(0);
  let peak = 0, sum = 0, zc = 0;
  for (let i = 0; i < d.length; i++) {
    const v = d[i];
    if (Math.abs(v) > peak) peak = Math.abs(v);
    sum += v * v;
    if (i && (d[i - 1] < 0) !== (v < 0)) zc++;
  }
  const be = bandEnergy(d, buf.sampleRate);
  return {
    rms: +Math.sqrt(sum / d.length).toFixed(4),
    peak: +peak.toFixed(4),
    zcr: +(zc / (d.length / buf.sampleRate)).toFixed(1),
    low: +be.low.toFixed(4), mid: +be.mid.toFixed(4), high: +be.high.toFixed(4),
  };
}

export async function measureFx(fx, seconds = 1.4) {
  const OAC = window.OfflineAudioContext || window.webkitOfflineAudioContext;
  const sr = 44100;
  const ctx = new OAC(2, Math.floor(sr * seconds), sr);
  const chain = buildChain(ctx, fx, ctx.destination);

  // إشارة اختبار: نغمة + ضوضاء + نبضة
  const osc = ctx.createOscillator(); osc.type = 'sawtooth'; osc.frequency.value = 180;
  const og = ctx.createGain(); og.gain.value = 0.22;
  osc.connect(og); og.connect(chain.input); osc.start(0); osc.stop(seconds);

  const nb = ctx.createBuffer(1, Math.floor(sr * 0.25), sr);
  const nd = nb.getChannelData(0);
  for (let i = 0; i < nd.length; i++) nd[i] = (Math.random() * 2 - 1) * 0.5;
  const ns = ctx.createBufferSource(); ns.buffer = nb;
  ns.connect(chain.input); ns.start(0.15);

  const out = await ctx.startRendering();
  return stats(out);
}
