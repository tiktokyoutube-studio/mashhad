// ===== الخطوط: قائمة جوجل فونتس + تحميل عند الطلب =====
import { S, bus } from './state.js?v=29';

const loaded = new Set();
const pending = new Map();

export async function loadFontsList() {
  if (S.fonts.length) return S.fonts;
  try {
    const r = await fetch('data/fonts.json', { cache: 'force-cache' });
    S.fonts = await r.json();
  } catch (e) {
    S.fonts = [['Cairo', 'Sans Serif', 1, [400, 700], 1], ['Tajawal', 'Sans Serif', 1, [400, 700], 0]];
  }
  return S.fonts;
}

export function fontKey(family, weight) { return family + '|' + weight; }

export function fontURL(family, weights = [400]) {
  const fam = family.trim().replace(/ /g, '+');
  const ws = [...new Set(weights)].sort((a, b) => a - b).join(';');
  return `https://fonts.googleapis.com/css2?family=${fam}:wght@${ws}&display=swap`;
}

export function ensureFont(family, weight = 400) {
  const k = fontKey(family, weight);
  if (loaded.has(k)) return true;
  if (pending.has(k)) return false;
  const link = document.createElement('link');
  link.rel = 'stylesheet';
  link.href = fontURL(family, [weight]);
  pending.set(k, link);
  link.onload = () => {
    loaded.add(k);
    pending.delete(k);
    bus.emit('fontloaded', { family, weight });
  };
  link.onerror = () => { pending.delete(k); };
  document.head.appendChild(link);
  // quick check (already cached by the browser)
  try {
    if (document.fonts && document.fonts.check(`${weight} 16px "${family}"`)) {
      loaded.add(k); pending.delete(k);
    }
  } catch (e) {}
  return loaded.has(k);
}

export function isLoaded(family, weight = 400) { return loaded.has(fontKey(family, weight)); }

// تحميل معاينة اسم الخط نفسه في القائمة
const previewQueue = [];
let previewBusy = 0;
export function previewFont(family) {
  if (previewQueue.includes(family) || loaded.has(fontKey(family, 400))) return;
  previewQueue.push(family);
  pump();
}
function pump() {
  while (previewBusy < 3 && previewQueue.length) {
    const fam = previewQueue.shift();
    previewBusy++;
    const link = document.createElement('link');
    link.rel = 'stylesheet';
    link.href = fontURL(fam, [400]);
    link.onload = () => { loaded.add(fontKey(fam, 400)); previewBusy--; pump(); };
    link.onerror = () => { previewBusy--; pump(); };
    document.head.appendChild(link);
  }
}
