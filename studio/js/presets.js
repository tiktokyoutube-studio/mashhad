// ===== مكتبة بريسيتات الصوت: 5000 بريسيت مبني على سلسلة المؤثرات الموجودة =====
import { normFx } from './audiofx.js?v=25';

export const PRESET_FAMILIES = [
  { id: 'clean', name: 'نظيف', tags: ['clean', 'نظافة'] },
  { id: 'podcast', name: 'بودكاست', tags: ['podcast', 'كلام'] },
  { id: 'vocal', name: 'غنا', tags: ['vocal', 'غناء'] },
  { id: 'story', name: 'حكاية', tags: ['story', 'سرد'] },
  { id: 'cinema', name: 'سينما', tags: ['cinema', 'film'] },
  { id: 'party', name: 'حفلة', tags: ['party', 'ديسكو'] },
  { id: 'rap', name: 'راب', tags: ['rap', 'هيب هوب'] },
  { id: 'mahragan', name: 'مهرجان', tags: ['مهرجان', 'شعبي'] },
  { id: 'vintage', name: 'قديم', tags: ['old', 'retro'] },
  { id: 'radio', name: 'راديو', tags: ['radio', 'AM'] },
  { id: 'phone', name: 'تليفون', tags: ['phone', 'مكالمة'] },
  { id: 'loud', name: 'مكبر', tags: ['loud', 'PA'] },
  { id: 'calm', name: 'هادي', tags: ['calm', 'relax'] },
  { id: 'deep', name: 'عميق', tags: ['bass', 'عمق'] },
  { id: 'hype', name: 'حماس', tags: ['hype', 'energy'] },
  { id: 'voiceover', name: 'تعليق صوتي', tags: ['VO', 'تعليق'] },
  { id: 'live', name: 'لايف', tags: ['live', 'حفلة'] },
  { id: 'lofi', name: 'لو فاي', tags: ['lofi', 'chill'] },
  { id: 'trailer', name: 'تريلر', tags: ['trailer', 'ملحمي'] },
  { id: 'duck', name: 'خلفية مع كلام', tags: ['duck', 'sidechain'] },
];

function rng(seed) {
  let s = seed >>> 0;
  return function () { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; };
}

function presetFor(fam, r, i) {
  const f = normFx({});
  const a = r(), b = r(), c = r();
  switch (fam) {
    case 'clean':
      f.gate = { on: true, threshold: 0.02 + a * 0.03 };
      f.eq = { on: true, low: -1 + a * 3, mid: 0.5 + b * 2, high: 1 + c * 3 };
      break;
    case 'podcast':
      f.gate = { on: true, threshold: 0.03 + a * 0.04 };
      f.eq = { on: true, low: -4 + a * 3, mid: 2 + b * 4, high: 1 + c * 2 };
      f.comp = { on: true, threshold: -26 - a * 10, ratio: 2.5 + b * 3, attack: 0.005, release: 0.2, makeup: 3 + c * 4 };
      break;
    case 'vocal':
      f.eq = { on: true, low: -2 + a * 2, mid: 3 + b * 4, high: 2 + c * 3 };
      f.comp = { on: true, threshold: -22 - a * 8, ratio: 3 + b * 2, attack: 0.004, release: 0.18, makeup: 3 };
      f.reverb = { on: true, decay: 0.8 + a * 1.2, mix: 0.12 + b * 0.18 };
      break;
    case 'story':
      f.eq = { on: true, low: 1 + a * 3, mid: 1 + b * 2, high: -3 + c * 2 };
      f.comp = { on: true, threshold: -28, ratio: 3, attack: 0.01, release: 0.3, makeup: 2 };
      f.reverb = { on: true, decay: 1.2 + a, mix: 0.15 + b * 0.15 };
      break;
    case 'cinema':
      f.eq = { on: true, low: 4 + a * 5, mid: -2 + b * 2, high: 3 + c * 4 };
      f.comp = { on: true, threshold: -30 - a * 6, ratio: 4 + b * 3, attack: 0.008, release: 0.25, makeup: 5 };
      f.reverb = { on: true, decay: 1.8 + a * 1.5, mix: 0.2 + b * 0.25 };
      break;
    case 'party':
      f.eq = { on: true, low: 5 + a * 5, mid: -3 + b * 2, high: 4 + c * 5 };
      f.comp = { on: true, threshold: -24, ratio: 4, attack: 0.005, release: 0.15, makeup: 4 };
      f.delay = { on: true, time: 0.18 + a * 0.2, feedback: 0.2 + b * 0.3, mix: 0.1 + c * 0.2 };
      break;
    case 'rap':
      f.eq = { on: true, low: 6 + a * 4, mid: -2, high: 2 + b * 3 };
      f.comp = { on: true, threshold: -22, ratio: 6, attack: 0.003, release: 0.12, makeup: 3 };
      f.dist = { on: true, drive: 0.15 + a * 0.35, tone: 0.5, mix: 0.15 + b * 0.2 };
      break;
    case 'mahragan':
      f.eq = { on: true, low: 8 + a * 5, mid: -4, high: 3 + b * 4 };
      f.comp = { on: true, threshold: -20, ratio: 8, attack: 0.003, release: 0.1, makeup: 3 };
      f.dist = { on: true, drive: 0.25 + a * 0.4, tone: 0.35, mix: 0.2 + b * 0.25 };
      break;
    case 'vintage':
      f.eq = { on: true, low: 2, mid: -2, high: -8 + a * 4 };
      f.dist = { on: true, drive: 0.1 + a * 0.25, tone: 0.3, mix: 0.2 };
      f.reverb = { on: true, decay: 0.7 + a, mix: 0.1 + b * 0.15 };
      break;
    case 'radio':
      f.eq = { on: true, low: -14, mid: 4 + a * 3, high: -10 };
      f.comp = { on: true, threshold: -30, ratio: 8, attack: 0.004, release: 0.12, makeup: 6 };
      f.dist = { on: true, drive: 0.3 + a * 0.3, tone: 0.4, mix: 0.35 };
      break;
    case 'phone':
      f.eq = { on: true, low: -18, mid: 6, high: -14 };
      f.comp = { on: true, threshold: -26, ratio: 6, attack: 0.004, release: 0.1, makeup: 5 };
      f.dist = { on: true, drive: 0.4 + a * 0.3, tone: 0.3, mix: 0.4 };
      break;
    case 'loud':
      f.comp = { on: true, threshold: -34 - a * 8, ratio: 8 + b * 6, attack: 0.002, release: 0.1, makeup: 8 + c * 6 };
      f.eq = { on: true, low: 2, mid: 1, high: 2 };
      break;
    case 'calm':
      f.eq = { on: true, low: 1, mid: -1, high: -4 + a * 3 };
      f.comp = { on: true, threshold: -20, ratio: 2, attack: 0.02, release: 0.4, makeup: 2 };
      f.reverb = { on: true, decay: 2 + a * 1.4, mix: 0.2 + b * 0.2 };
      break;
    case 'deep':
      f.eq = { on: true, low: 8 + a * 6, mid: -4, high: -2 + b * 3 };
      f.comp = { on: true, threshold: -24, ratio: 5, attack: 0.006, release: 0.2, makeup: 4 };
      break;
    case 'hype':
      f.eq = { on: true, low: 4, mid: 2 + a * 3, high: 5 + b * 4 };
      f.comp = { on: true, threshold: -22, ratio: 7, attack: 0.003, release: 0.1, makeup: 5 };
      f.dist = { on: true, drive: 0.2 + a * 0.3, tone: 0.6, mix: 0.2 };
      break;
    case 'voiceover':
      f.gate = { on: true, threshold: 0.04 + a * 0.04 };
      f.eq = { on: true, low: -6 + a * 3, mid: 3 + b * 3, high: 2 };
      f.comp = { on: true, threshold: -28, ratio: 4, attack: 0.004, release: 0.18, makeup: 5 };
      f.reverb = { on: true, decay: 0.6 + a * 0.6, mix: 0.08 + b * 0.1 };
      break;
    case 'live':
      f.reverb = { on: true, decay: 2.2 + a * 1.2, mix: 0.3 + b * 0.25 };
      f.delay = { on: true, time: 0.24 + a * 0.2, feedback: 0.25, mix: 0.12 + c * 0.15 };
      f.eq = { on: true, low: 2, mid: 0, high: 1 };
      break;
    case 'lofi':
      f.eq = { on: true, low: 3, mid: -2, high: -12 + a * 5 };
      f.dist = { on: true, drive: 0.12 + a * 0.2, tone: 0.25, mix: 0.25 };
      f.reverb = { on: true, decay: 1.2 + a, mix: 0.2 };
      break;
    case 'trailer':
      f.eq = { on: true, low: 6 + a * 6, mid: -2, high: 2 + b * 4 };
      f.comp = { on: true, threshold: -32, ratio: 10, attack: 0.002, release: 0.14, makeup: 7 };
      f.reverb = { on: true, decay: 2.6 + a, mix: 0.3 };
      break;
    case 'duck':
      f.duck = { on: true, amount: 0.4 + a * 0.45, threshold: 0.03 + b * 0.04 };
      f.eq = { on: true, low: 1, mid: -1, high: -2 };
      break;
  }
  return f;
}

let cache = null;
export function buildPresets() {
  if (cache) return cache;
  const out = [];
  let seed = 31;
  for (const fam of PRESET_FAMILIES) {
    const r = rng(seed++ * 7919);
    for (let i = 0; i < 250; i++) {
      const num = String(i + 1).padStart(3, '0');
      out.push({
        id: fam.id + '-' + num,
        name: fam.name + ' ' + num,
        fam: fam.id,
        tags: [fam.name].concat(fam.tags),
        fx: presetFor(fam.id, r, i),
      });
    }
  }
  cache = out;
  return out;
}

export function presetCount() { return buildPresets().length; }
