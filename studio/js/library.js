// ===== مكتبات: فلاتر، مؤثرات، انتقالات، ستيكرز، أشكال =====

export const FILTERS = [
  { id: 'none', name: 'أصلي', f: {} },
  { id: 'cinema', name: 'سينمائي', f: { contrast: 1.14, saturate: 1.08, brightness: 0.97 }, fx: 'vignette' },
  { id: 'warm', name: 'دافئ', f: { sepia: 0.14, saturate: 1.2, brightness: 1.05 } },
  { id: 'cool', name: 'بارد', f: { hue: 10, saturate: 0.95, brightness: 1.03 } },
  { id: 'bw', name: 'أبيض وأسود', f: { grayscale: 1, contrast: 1.18 } },
  { id: 'vintage', name: 'فينتاج', f: { sepia: 0.36, contrast: 0.96, brightness: 1.06 }, fx: 'grain' },
  { id: 'hdr', name: 'HDR', f: { contrast: 1.26, saturate: 1.26, brightness: 1.02 } },
  { id: 'neon', name: 'نيون', f: { saturate: 1.7, hue: -12, contrast: 1.16 } },
  { id: 'dream', name: 'حالم', f: { blur: 0.7, brightness: 1.1, saturate: 1.12 } },
  { id: 'night', name: 'ليلي', f: { brightness: 0.82, contrast: 1.12, hue: 8 } },
  { id: 'sunset', name: 'غروب', f: { sepia: 0.22, hue: -10, saturate: 1.34 } },
  { id: 'faded', name: 'باهت', f: { saturate: 0.58, contrast: 0.9, brightness: 1.12 } },
  { id: 'punch', name: 'قوي', f: { contrast: 1.42, saturate: 0.94 } },
  { id: 'anime', name: 'أنمي', f: { saturate: 1.5, contrast: 1.22, brightness: 1.06 } },
  { id: 'old', name: 'قديم', f: { sepia: 0.5, contrast: 0.92, brightness: 0.96, grayscale: 0.22 }, fx: 'oldfilm' },
  { id: 'gold', name: 'ذهبي', f: { sepia: 0.3, hue: -12, saturate: 1.4, brightness: 1.03 } },
  { id: 'ice', name: 'ثلج', f: { hue: 178, saturate: 0.9, brightness: 1.06 } },
  { id: 'drama', name: 'درامي', f: { contrast: 1.34, brightness: 0.9, saturate: 0.96 }, fx: 'vignette' },
  { id: 'green', name: 'مصفّى أخضر', f: { hue: 58, saturate: 1.2 } },
  { id: 'violet', name: 'بنفسجي', f: { hue: 262, saturate: 1.35 } },
  { id: 'sepia', name: 'سيبيا', f: { sepia: 0.85 } },
  { id: 'invert', name: 'معكوس', f: { invert: 1 } },
];

export const EFFECTS = [
  { id: 'none', name: 'بدون' },
  { id: 'vignette', name: 'تظليل حواف' },
  { id: 'grain', name: 'حبيبات فيلم' },
  { id: 'scanlines', name: 'خطوط تلفزيون' },
  { id: 'glitch', name: 'جليتش' },
  { id: 'rgbsplit', name: 'انفصال ألوان' },
  { id: 'leak', name: 'تسريب ضوء' },
  { id: 'shake', name: 'اهتزاز' },
  { id: 'zoompulse', name: 'زوم نبضي' },
  { id: 'glow', name: 'توهج' },
  { id: 'blurpulse', name: 'بلور متحرك' },
  { id: 'snow', name: 'تلج' },
  { id: 'confetti', name: 'كونفيتي' },
  { id: 'sparkle', name: 'لمعان' },
  { id: 'oldfilm', name: 'فيلم قديم' },
  { id: 'vhs', name: 'VHS' },
  { id: 'heat', name: 'هزّة حرارية' },
  { id: 'neon', name: 'نيون' },
  { id: 'duotone', name: 'لونين' },
  { id: 'mirror', name: 'انعكاس' },
];

export const TRANSITIONS = [
  { id: 'none', name: 'قطع' },
  { id: 'fade', name: 'تلاشي' },
  { id: 'slide', name: 'انزلاق' },
  { id: 'slideUp', name: 'انزلاق فوق' },
  { id: 'zoom', name: 'زوم' },
  { id: 'zoomOut', name: 'زوم للخارج' },
  { id: 'wipe', name: 'مسح' },
  { id: 'blur', name: 'بلور' },
  { id: 'spin', name: 'دوران' },
  { id: 'glitch', name: 'جليتش' },
];

export const STICKER_CATS = [
  { id: 'faces', name: 'وجوه', list: ['😀', '😃', '😄', '😁', '😆', '😅', '😂', '🤣', '😊', '😇', '🙂', '😉', '😍', '🥰', '😘', '😗', '😚', '😋', '😛', '😜', '🤪', '😝', '🤑', '🤗', '🤭', '🤫', '🤔', '🤐', '🤨', '😐', '😑', '😶', '😏', '😒', '🙄', '😬', '😌', '😔', '😪', '🤤', '😴', '😷', '🤒', '🤕', '🤢', '🤮', '🤧', '🥵', '🥶', '🥴', '😵', '🤯', '🤠', '🥳', '😎', '🤓', '🧐', '😕', '😟', '🙁', '😮', '😯', '😲', '😳', '🥺', '😦', '😧', '😨', '😰', '😥', '😢', '😭', '😱', '😖', '😣', '😞', '😓', '😩', '😫', '🥱', '😤', '😡', '😠', '🤬', '😈', '👿', '💀', '💩', '🤡', '👻', '👽', '🤖', '🎃'] },
  { id: 'hearts', name: 'قلوب', list: ['❤️', '🧡', '💛', '💚', '💙', '💜', '🖤', '🤍', '🤎', '💔', '💕', '💞', '💓', '💗', '💖', '💘', '💝', '💟', '♥️', '💋', '🌹'] },
  { id: 'hands', name: 'إيدين', list: ['👉', '👈', '👆', '👇', '✌️', '🤞', '🤟', '🤘', '🤙', '👌', '👍', '👎', '✊', '👊', '🤛', '🤜', '👏', '🙌', '🙏', '💪', '🫶', '👋', '🤚', '🖐️', '✋', '🤝'] },
  { id: 'sym', name: 'رموز', list: ['✨', '⭐', '🌟', '💫', '⚡', '🔥', '💥', '💦', '🌈', '☀️', '🌙', '⛅', '❄️', '🎉', '🎊', '🎈', '🎁', '🏆', '🥇', '🎯', '✅', '❌', '❓', '❗', '💯', '🔔', '📌', '📍', '🎵', '🎶', '💡', '💰', '💎', '👑', '🚀', '🎬', '📷', '🎤', '🎧', '📱', '💻', '🖥️', '⌛', '⏰', '🔑', '🛡️', '⚔️', '🗡️', '🎮', '🕹️'] },
  { id: 'food', name: 'أكل', list: ['🍕', '🍔', '🍟', '🌮', '🍣', '🍩', '🍪', '🎂', '🍰', '🧁', '☕', '🧃', '🥤', '🍎', '🍉', '🍌', '🍇', '🍓', '🥑', '🍿', '🧆', '🥙', '🍗', '🍖'] },
  { id: 'animals', name: 'حيوانات', list: ['🐱', '🐶', '🦊', '🐻', '🐼', '🐨', '🐯', '🦁', '🐮', '🐷', '🐸', '🐵', '🐔', '🐧', '🦄', '🐝', '🦋', '🐢', '🐬', '🦈', '🐙', '🦅', '🐺', '🐴'] },
];

export const SHAPES = [
  { id: 'rect', name: 'مستطيل' },
  { id: 'round', name: 'مستطيل دائري' },
  { id: 'circle', name: 'دائرة' },
  { id: 'triangle', name: 'مثلث' },
  { id: 'star', name: 'نجمة' },
  { id: 'heart', name: 'قلب' },
  { id: 'arrow', name: 'سهم' },
  { id: 'bubble', name: 'فقاعة كلام' },
  { id: 'burst', name: 'نجمة انفجار' },
  { id: 'line', name: 'خط' },
  { id: 'ring', name: 'إطار' },
  { id: 'hex', name: 'سداسي' },
  { id: 'banner', name: 'شريط' },
  { id: 'play', name: 'مثلث تشغيل' },
  { id: 'cross', name: 'علامة X' },
  { id: 'check', name: 'علامة صح' },
];

export const COLORS = ['#ffffff', '#000000', '#7c5cff', '#ff4d8d', '#ffd166', '#2ee6a8', '#4da3ff', '#ff6b35', '#e63946', '#f1faee', '#a8dadc', '#b5179e', '#7209b7', '#06d6a0', '#118ab2', '#ef476f'];

export const TEXT_ANIMS = [
  { id: 'none', name: 'بدون' },
  { id: 'fade', name: 'ظهور' },
  { id: 'up', name: 'من تحت' },
  { id: 'down', name: 'من فوق' },
  { id: 'pop', name: 'نبضة' },
  { id: 'type', name: 'كتابة' },
  { id: 'zoom', name: 'زوم' },
  { id: 'bounce', name: 'تنطيط' },
  { id: 'slide', name: 'انزلاق' },
  { id: 'shake', name: 'اهتزاز' },
  { id: 'rotate', name: 'دوران' },
  { id: 'blur', name: 'بلور' },
];

// ---- music library ----
let musicCache = null;
export async function loadMusic() {
  if (musicCache) return musicCache;
  try {
    const r = await fetch('data/music.json', { cache: 'force-cache' });
    musicCache = await r.json();
  } catch (e) {
    musicCache = { tracks: [], sfx: [] };
  }
  return musicCache;
}

export function filterCSS(f) {
  if (!f) return 'none';
  const p = [];
  if (f.brightness != null && f.brightness !== 1) p.push(`brightness(${f.brightness})`);
  if (f.contrast != null && f.contrast !== 1) p.push(`contrast(${f.contrast})`);
  if (f.saturate != null && f.saturate !== 1) p.push(`saturate(${f.saturate})`);
  if (f.hue) p.push(`hue-rotate(${f.hue}deg)`);
  if (f.blur) p.push(`blur(${f.blur}px)`);
  if (f.grayscale) p.push(`grayscale(${f.grayscale})`);
  if (f.sepia) p.push(`sepia(${f.sepia})`);
  if (f.invert) p.push(`invert(${f.invert})`);
  return p.length ? p.join(' ') : 'none';
}
