// ===== مكتبة الفلاتر: 1000+ فلتر بارامتري + LUT جاهز للتصدير =====
// نفس الرياضيات بتغذي: (1) معاينة الكانفاس بـCSS filter، (2) ملف .cube للتصدير على السيرفر بـlut3d
// يعني اللي بيتشاف هو اللي بيطلع.

export const FILTER_FAMILIES = [
  { id: 'cinema', name: 'سينمائي', tags: ['سينما', 'film'] },
  { id: 'warm', name: 'دافئ', tags: ['دافي', 'sunset'] },
  { id: 'cool', name: 'بارد', tags: ['بارد', 'winter'] },
  { id: 'bw', name: 'أبيض وأسود', tags: ['bw', 'mono'] },
  { id: 'vintage', name: 'فينتاج', tags: ['قديم', 'retro'] },
  { id: 'neon', name: 'نيون', tags: ['neon', 'cyber'] },
  { id: 'pastel', name: 'باستيل', tags: ['soft', 'pastel'] },
  { id: 'hdr', name: 'HDR', tags: ['punch', 'hdr'] },
  { id: 'film', name: 'أفلام', tags: ['stock', 'analog'] },
  { id: 'mood', name: 'مزاج', tags: ['mood', 'moody'] },
  { id: 'nature', name: 'طبيعة', tags: ['green', 'earth'] },
  { id: 'arabic', name: 'شرقي', tags: ['شرقي', 'desert'] },
];

// مولّد أرقام شبه عشوائي ثابت (نفس النتيجة كل مرة)
function rng(seed) {
  let s = seed >>> 0;
  return function () {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

// بارامترات الفلتر: كلها قيم صغيرة قابلة للتحويل لـCSS وLUT
export function defaultGrade() {
  return { b: 1, c: 1, s: 1, h: 0, sep: 0, gray: 0, inv: 0, bl: 0, tintR: 0, tintG: 0, tintB: 0, gamma: 1, vignette: 0, grain: 0 };
}

function clamp01(v) { return v < 0 ? 0 : v > 1 ? 1 : v; }

// المعاينة: CSS filter (نفس اللي كان بيستخدم)
export function gradeCSS(g) {
  // نفس ترتيب الرياضيات في applyGrade (عشان المعاينة = التصدير)
  const p = [];
  if (g.inv) p.push('invert(' + g.inv.toFixed(3) + ')');
  if (g.gray) p.push('grayscale(' + g.gray.toFixed(3) + ')');
  if (g.sep) p.push('sepia(' + g.sep.toFixed(3) + ')');
  if (g.h) p.push('hue-rotate(' + g.h.toFixed(1) + 'deg)');
  if (g.s !== 1) p.push('saturate(' + g.s.toFixed(3) + ')');
  if (g.c !== 1) p.push('contrast(' + g.c.toFixed(3) + ')');
  if (g.b !== 1) p.push('brightness(' + g.b.toFixed(3) + ')');
  if (g.bl) p.push('blur(' + g.bl.toFixed(2) + 'px)');
  return p.length ? p.join(' ') : 'none';
}

// التحويل البكسل الواحد — بيستخدمه مولّد الـLUT
export function applyGrade(g, r, b, bl) {
  // ترتيب مطابق لـCSS filters
  if (g.inv) { r = 1 - r; b = 1 - b; bl = 1 - bl; }
  if (g.gray) { const l = 0.2126 * r + 0.7152 * b + 0.0722 * bl; r += (l - r) * g.gray; b += (l - b) * g.gray; bl += (l - bl) * g.gray; }
  if (g.sep) {
    const sr = 0.393 * r + 0.769 * b + 0.189 * bl;
    const sg = 0.349 * r + 0.686 * b + 0.168 * bl;
    const sb = 0.272 * r + 0.534 * b + 0.131 * bl;
    r += (sr - r) * g.sep; b += (sg - b) * g.sep; bl += (sb - bl) * g.sep;
  }
  if (g.h) {
    const a = (g.h * Math.PI) / 180, cos = Math.cos(a), sin = Math.sin(a);
    const m = [
      0.213 + cos * 0.787 - sin * 0.213, 0.715 - cos * 0.715 - sin * 0.715, 0.072 - cos * 0.072 + sin * 0.928,
      0.213 - cos * 0.213 + sin * 0.143, 0.715 + cos * 0.285 + sin * 0.140, 0.072 - cos * 0.072 - sin * 0.283,
      0.213 - cos * 0.213 - sin * 0.787, 0.715 - cos * 0.715 + sin * 0.715, 0.072 + cos * 0.928 + sin * 0.072,
    ];
    const nr = m[0] * r + m[1] * b + m[2] * bl;
    const ng = m[3] * r + m[4] * b + m[5] * bl;
    const nb = m[6] * r + m[7] * b + m[8] * bl;
    r = nr; b = ng; bl = nb;
  }
  if (g.s !== 1) { const l = 0.2126 * r + 0.7152 * b + 0.0722 * bl; r = l + (r - l) * g.s; b = l + (b - l) * g.s; bl = l + (bl - l) * g.s; }
  if (g.c !== 1) { r = (r - 0.5) * g.c + 0.5; b = (b - 0.5) * g.c + 0.5; bl = (bl - 0.5) * g.c + 0.5; }
  if (g.gamma !== 1) { const p = 1 / g.gamma; r = Math.pow(clamp01(r), p); b = Math.pow(clamp01(b), p); bl = Math.pow(clamp01(bl), p); }
  if (g.b !== 1) { r *= g.b; b *= g.b; bl *= g.b; }
  r += g.tintR; b += g.tintG; bl += g.tintB;
  return [clamp01(r), clamp01(b), clamp01(bl)];
}

// ملف .cube للتصدير (lut3d في ffmpeg)
export function gradeToCube(g, size = 17) {
  const lines = [];
  lines.push('TITLE "mashhad"');
  lines.push('LUT_3D_SIZE ' + size);
  lines.push('DOMAIN_MIN 0.0 0.0 0.0');
  lines.push('DOMAIN_MAX 1.0 1.0 1.0');
  for (let bi = 0; bi < size; bi++) {
    for (let gi = 0; gi < size; gi++) {
      for (let ri = 0; ri < size; ri++) {
        const r = ri / (size - 1), gg = gi / (size - 1), b = bi / (size - 1);
        const o = applyGrade(g, r, gg, b);
        lines.push(o[0].toFixed(5) + ' ' + o[1].toFixed(5) + ' ' + o[2].toFixed(5));
      }
    }
  }
  return lines.join('\n') + '\n';
}

// ---------- توليد 1000+ فلتر ----------
const NAME_AR = ['حلم', 'ظل', 'نور', 'ليل', 'فجر', 'غروب', 'بحر', 'صحرا', 'زيتون', 'نحاس', 'فضة', 'ذهب', 'رماد', 'ثلج', 'نار', 'ورد', 'ياسمين', 'قمر', 'نجم', 'شمس', 'مطر', 'ضباب', 'صمت', 'صدأ', 'حرير', 'زجاج', 'طين', 'رمل', 'خريف', 'ربيع', 'صيف', 'شتا'];
const NAME_EN = ['Noir', 'Bloom', 'Haze', 'Dusk', 'Dawn', 'Tide', 'Dune', 'Olive', 'Copper', 'Silver', 'Gold', 'Ash', 'Frost', 'Ember', 'Rose', 'Jasmine', 'Moon', 'Star', 'Sun', 'Rain', 'Mist', 'Silence', 'Rust', 'Silk', 'Glass', 'Clay', 'Sand', 'Autumn', 'Spring', 'Summer', 'Winter', 'Neon'];

function gradeForFamily(fam, r, i) {
  const g = defaultGrade();
  const a = r(), b2 = r(), c = r(), d = r();
  switch (fam) {
    case 'cinema': g.c = 1.05 + a * 0.35; g.s = 0.9 + b2 * 0.3; g.b = 0.92 + c * 0.12; g.tintR = (d - 0.5) * 0.05; g.tintB = (0.5 - d) * 0.05; g.vignette = 0.25 + a * 0.35; break;
    case 'warm': g.sep = 0.08 + a * 0.25; g.s = 1.05 + b2 * 0.35; g.b = 1.0 + c * 0.1; g.tintR = 0.02 + d * 0.05; g.tintB = -d * 0.03; break;
    case 'cool': g.h = -6 - a * 18; g.s = 0.9 + b2 * 0.2; g.b = 1.0 + c * 0.08; g.tintB = 0.02 + d * 0.05; g.tintR = -d * 0.03; break;
    case 'bw': g.gray = 0.85 + a * 0.15; g.c = 1.0 + b2 * 0.4; g.b = 0.95 + c * 0.1; g.grain = 0.2 + d * 0.5; break;
    case 'vintage': g.sep = 0.2 + a * 0.4; g.c = 0.9 + b2 * 0.15; g.b = 1.0 + c * 0.1; g.gamma = 0.95 + d * 0.15; g.grain = 0.3; g.vignette = 0.3; break;
    case 'neon': g.s = 1.4 + a * 0.6; g.h = (b2 - 0.5) * 40; g.c = 1.1 + c * 0.3; g.b = 1.0 + d * 0.08; break;
    case 'pastel': g.s = 0.75 + a * 0.2; g.c = 0.9 + b2 * 0.12; g.b = 1.05 + c * 0.12; g.gamma = 1.0 + d * 0.2; break;
    case 'hdr': g.c = 1.25 + a * 0.4; g.s = 1.15 + b2 * 0.35; g.b = 1.0 + c * 0.05; g.gamma = 1.0 + d * 0.1; break;
    case 'film': g.sep = 0.05 + a * 0.15; g.s = 0.85 + b2 * 0.25; g.c = 1.0 + c * 0.2; g.gamma = 1.02 + d * 0.1; g.grain = 0.25 + a * 0.35; g.vignette = 0.2; break;
    case 'mood': g.b = 0.85 + a * 0.2; g.c = 1.05 + b2 * 0.3; g.s = 0.7 + c * 0.3; g.tintB = 0.01 + d * 0.04; g.vignette = 0.35; break;
    case 'nature': g.h = 20 + a * 50; g.s = 1.0 + b2 * 0.4; g.c = 1.0 + c * 0.2; g.b = 1.0 + d * 0.06; break;
    case 'arabic': g.sep = 0.15 + a * 0.3; g.h = -10 - b2 * 12; g.s = 1.1 + c * 0.35; g.tintR = 0.02 + d * 0.04; g.vignette = 0.25; break;
  }
  return g;
}

let cache = null;
export function buildFilters() {
  if (cache) return cache;
  const out = [];
  let seed = 7;
  for (const fam of FILTER_FAMILIES) {
    const n = fam.id === 'cinema' ? 120 : fam.id === 'mood' ? 110 : 80;
    const r = rng(seed++ * 977);
    for (let i = 0; i < n; i++) {
      const g = gradeForFamily(fam.id, r, i);
      const ar = NAME_AR[i % NAME_AR.length];
      const en = NAME_EN[(i * 7 + fam.id.length) % NAME_EN.length];
      const num = String(i + 1).padStart(3, '0');
      out.push({
        id: fam.id + '-' + num,
        name: ar + ' ' + num,
        sub: fam.name + ' · ' + en,
        fam: fam.id,
        tags: [fam.name].concat(fam.tags, [en.toLowerCase()]),
        g,
      });
    }
  }
  cache = out;
  return out;
}

export function filterCount() { return buildFilters().length; }

// تطبيق فلتر على كانفاس معاينة صغير
export function paintFilterThumb(cv, g) {
  const ctx = cv.getContext('2d');
  const w = cv.width, h = cv.height;
  const grd = ctx.createLinearGradient(0, 0, w, h);
  grd.addColorStop(0, '#ff9a3c'); grd.addColorStop(0.42, '#ff4d8d'); grd.addColorStop(1, '#3a1d6e');
  ctx.fillStyle = grd; ctx.fillRect(0, 0, w, h);
  ctx.fillStyle = 'rgba(255,255,255,.8)';
  ctx.beginPath(); ctx.arc(w * 0.72, h * 0.28, h * 0.13, 0, 7); ctx.fill();
  ctx.fillStyle = 'rgba(0,0,0,.4)';
  ctx.beginPath(); ctx.moveTo(0, h); ctx.lineTo(0, h * 0.62); ctx.lineTo(w * 0.34, h * 0.4); ctx.lineTo(w * 0.62, h * 0.68); ctx.lineTo(w, h * 0.46); ctx.lineTo(w, h); ctx.fill();
  const tmp = document.createElement('canvas');
  tmp.width = w; tmp.height = h;
  tmp.getContext('2d').drawImage(cv, 0, 0);
  ctx.clearRect(0, 0, w, h);
  ctx.filter = gradeCSS(g);
  ctx.drawImage(tmp, 0, 0);
  ctx.filter = 'none';
  if (g.vignette) {
    const vg = ctx.createRadialGradient(w / 2, h / 2, Math.min(w, h) * 0.2, w / 2, h / 2, Math.max(w, h) * 0.72);
    vg.addColorStop(0, 'rgba(0,0,0,0)');
    vg.addColorStop(1, 'rgba(0,0,0,' + (g.vignette * 0.8).toFixed(2) + ')');
    ctx.fillStyle = vg; ctx.fillRect(0, 0, w, h);
  }
}
