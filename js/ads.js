// ===== مشهد — طبقة الإعلانات =====
// كل الأماكن بتتقرأ من إعداد واحد في جدول site_config (الصف id=1، عمود ads).
// لو المكان مش مفعّل أو الـzone فاضي → العنصر بيتشال من الصفحة خالص (مفيش فراغ ولا أخطاء).
//
// طرق التركيب:
//  • Monetag: السكربت الرسمي من لوحة Monetag (tag.min.js) وبياخد data-zone.
//      <script src="https://YOUR-MONETAG-HOST/tag.min.js" data-zone="ZONE_ID"></script>
//    حطّ الـzone في صفحة إعدادات المشرف، والكود تحت هو اللي بيركّبه.
//  • Adsterra: بانر iframe بسيط.
//      atOptions = { key: 'ZONE_KEY', format: 'iframe', height: 90, width: 728, params: {} };
//      <script src="//www.highperformanceformat.com/ZONE_KEY/invoke.js"></script>
//    نفس الفكرة: الـkey هو الـzone.
//
// سياسات متعمّدة في الكود:
//  • مفيش أي إعلان فوق زرار التشغيل أو جوه المشغل.
//  • مفيش popunder / onclick-popup خالص.
//  • Interstitial واحد بالكتير، وبيظهر عند التنقل، وله زرار إغلاق وبعد 5 ثواني بيتشال لوحده.
//  • صفحات التطبيقات التعليمية (أي مسار فيه /app) ممنوع فيها إعلانات.

import { supabase, esc } from './lib.js';

const CACHE_MS = 60_000;
let cache = { at: 0, cfg: null };

export const DEFAULT_CFG = {
  enabled: false,
  provider: 'monetag',            // monetag | adsterra
  placements: {
    home_top:      { on: true, zone: '' },
    home_infeed:   { on: true, zone: '' },
    watch_side:    { on: true, zone: '' },
    watch_comments:{ on: true, zone: '' }
  },
  interstitial: { on: false, zone: '', every: 5 }
};

export function mergeCfg(raw) {
  const c = JSON.parse(JSON.stringify(DEFAULT_CFG));
  if (raw && typeof raw === 'object') {
    c.enabled = !!raw.enabled;
    if (raw.provider === 'adsterra' || raw.provider === 'monetag') c.provider = raw.provider;
    for (const k of Object.keys(c.placements)) {
      const p = raw.placements?.[k];
      if (p) { c.placements[k].on = p.on !== false; c.placements[k].zone = String(p.zone || ''); }
    }
    if (raw.interstitial) {
      c.interstitial.on = !!raw.interstitial.on;
      c.interstitial.zone = String(raw.interstitial.zone || '');
      c.interstitial.every = Math.max(1, Number(raw.interstitial.every) || 5);
    }
  }
  return c;
}

export async function loadAds(force = false) {
  if (!force && cache.cfg && Date.now() - cache.at < CACHE_MS) return cache.cfg;
  try {
    const { data } = await supabase.from('site_config').select('ads').eq('id', 1).maybeSingle();
    cache = { at: Date.now(), cfg: mergeCfg(data?.ads) };
  } catch (e) {
    cache = { at: Date.now(), cfg: mergeCfg(null) };
  }
  return cache.cfg;
}

export function currentCfg() { return cache.cfg; }

export async function saveAds(cfg) {
  const clean = mergeCfg(cfg);
  const { error } = await supabase.from('site_config').update({ ads: clean }).eq('id', 1);
  cache = { at: Date.now(), cfg: clean };
  return error;
}

export function adEnabled(cfg, name) {
  if (!cfg?.enabled) return false;
  const p = cfg.placements?.[name];
  return !!(p && p.on && String(p.zone || '').trim());
}

function isEducationRoute() {
  return /^#\/app/.test(location.hash) || /(^|\/)app(\/|$)/.test(location.hash);
}

// بيرجّع HTML للمكان. لو المكان مش مفعّل → سلسلة فاضية (مفيش عنصر أصلًا).
export function adSlot(cfg, name, { className = '', label = 'إعلان' } = {}) {
  if (isEducationRoute()) return '';
  if (!adEnabled(cfg, name)) return '';
  return `<div class="ad-slot ${className}" data-ad="${name}" data-ad-label="${esc(label)}"></div>`;
}

function injectScript(container, cfg, zone, { width = 728, height = 90 } = {}) {
  const wrap = document.createElement('div');
  wrap.className = 'ad-inner';
  wrap.innerHTML = `<div class="ad-tag">إعلان</div>`;
  const holder = document.createElement('div');
  holder.className = 'ad-holder';
  wrap.appendChild(holder);
  container.appendChild(wrap);

  if (cfg.provider === 'adsterra') {
    // Adsterra banner — الـkey هو الـzone
    const conf = document.createElement('script');
    conf.type = 'text/javascript';
    conf.text = `atOptions = ${JSON.stringify({ key: zone, format: 'iframe', height, width, params: {} })};`;
    holder.appendChild(conf);
    const s = document.createElement('script');
    s.type = 'text/javascript';
    s.async = true;
    s.src = `//www.highperformanceformat.com/${encodeURIComponent(zone)}/invoke.js`;
    holder.appendChild(s);
  } else {
    // Monetag — سكربت الـtag مع data-zone
    const s = document.createElement('script');
    s.async = true;
    s.dataset.zone = zone;
    s.src = 'https://n6wxm.com/tag.min.js'; // ← استبدله بالهوست اللي في لوحة Monetag
    s.onerror = () => { wrap.remove(); };
    holder.appendChild(s);
  }
}

// بعد كل render: بيدور على [data-ad] ويحط الإعلان، أو بيشيل العنصر لو مش متاح.
export function mountAds(root = document) {
  const cfg = cache.cfg;
  if (!cfg) return;
  root.querySelectorAll('[data-ad]').forEach(el => {
    const name = el.dataset.ad;
    if (!adEnabled(cfg, name) || isEducationRoute()) { el.remove(); return; }
    if (el.dataset.adMounted) return;
    el.dataset.adMounted = '1';
    const zone = cfg.placements[name].zone.trim();
    const wide = name !== 'watch_side';
    injectScript(el, cfg, zone, wide ? { width: 728, height: 90 } : { width: 300, height: 250 });
    // لو الشبكة مرجّعتش إعلان في ٦ ثواني، المكان بيتشال خالص (مفيش فراغ)
    setTimeout(() => {
      const holder = el.querySelector('.ad-holder');
      const filled = holder && holder.querySelector('iframe, img, ins, video, div[id], canvas');
      if (!filled) el.remove();
    }, 6000);
  });
}

// Interstitial: مرة كل N تنقّلات، وبحد أقصى واحد معروض في نفس الوقت.
let navCount = 0;
let interstitialOpen = false;

export function maybeInterstitial() {
  const cfg = cache.cfg;
  if (!cfg?.enabled || !cfg.interstitial.on || !cfg.interstitial.zone) return;
  if (isEducationRoute() || interstitialOpen) return;
  navCount += 1;
  if (navCount % (cfg.interstitial.every || 5) !== 0) return;
  interstitialOpen = true;

  const overlay = document.createElement('div');
  overlay.className = 'ad-interstitial';
  overlay.innerHTML = `<div class="ad-inter-card">
      <button class="ad-inter-close" aria-label="إغلاق">✕</button>
      <div class="ad-tag">إعلان</div>
      <div class="ad-inter-body" data-ad-inter></div>
      <div class="tiny muted" style="margin-top:8px">هيتقفل لوحده بعد ٥ ثواني</div>
    </div>`;
  document.body.appendChild(overlay);
  const body = overlay.querySelector('[data-ad-inter]');
  injectScript(body, cfg, cfg.interstitial.zone.trim(), { width: 300, height: 250 });

  const close = () => { overlay.remove(); interstitialOpen = false; };
  overlay.querySelector('.ad-inter-close').onclick = close;
  overlay.onclick = e => { if (e.target === overlay) close(); };
  setTimeout(close, 5000);
}
