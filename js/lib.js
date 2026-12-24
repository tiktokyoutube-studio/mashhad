// ===== مشهد — core lib =====
import { createClient } from 'https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.45.4/+esm';

export const SUPABASE_URL = 'https://nltldaaqokckithcxecp.supabase.co';
export const SUPABASE_ANON = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6Im5sdGxkYWFxb2tja2l0aGN4ZWNwIiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTgwNDk0NTksImV4cCI6MjExMzYyNTQ1OX0.TOWiQxpjR5KbRsB3oZD9GHguOyN5oXLHA0_DDrNQ77U';

export const supabase = createClient(SUPABASE_URL, SUPABASE_ANON, {
  auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: false, storageKey: 'mashhad-auth' },
  global: { headers: { 'x-application-name': 'mashhad' } }
});

export const MAX_UPLOAD_BYTES = 50 * 1024 * 1024; // Supabase free plan per-file limit

// ---------- session state ----------
// مصدر الزيارة (referral) — بنحفظه مرة في الجلسة
function captureReferrer() {
  try {
    const q = new URLSearchParams(location.search);
    const utm = q.get('utm_source') || q.get('ref');
    let src = utm || '';
    if (!src && document.referrer) {
      try { src = new URL(document.referrer).hostname.replace(/^www\./, ''); } catch (e) { src = document.referrer.slice(0, 60); }
    }
    if (src && src !== location.hostname) sessionStorage.setItem('mashhad-ref', src.slice(0, 60));
  } catch (e) {}
}
captureReferrer();
export function referralSource() { try { return sessionStorage.getItem('mashhad-ref') || ''; } catch (e) { return ''; } }

export const state = {
  session: null,
  me: null,           // profile row
  theme: localStorage.getItem('mashhad-theme') || 'dark',
  sessionId: getSessionId(),
  chips: null
};

function getSessionId() {
  let s = sessionStorage.getItem('mashhad-sid');
  if (!s) { s = 's_' + Math.random().toString(36).slice(2) + Date.now().toString(36); sessionStorage.setItem('mashhad-sid', s); }
  return s;
}

export async function loadMe() {
  const { data } = await supabase.auth.getSession();
  state.session = data?.session || null;
  if (!state.session) { state.me = null; return null; }
  const { data: prof, error } = await supabase.from('profiles').select('*').eq('id', state.session.user.id).maybeSingle();
  if (error) console.warn('profile load', error.message);
  state.me = prof || null;
  return state.me;
}

// ---------- auth providers ----------
let authSettingsCache = null;
export async function getAuthProviders() {
  if (authSettingsCache) return authSettingsCache;
  try {
    const r = await fetch(`${SUPABASE_URL}/auth/v1/settings`, { headers: { apikey: SUPABASE_ANON } });
    authSettingsCache = await r.json();
  } catch { authSettingsCache = { external: {} }; }
  return authSettingsCache;
}

// ---------- formatting ----------
export function fmtNum(n) {
  n = Number(n || 0);
  if (n >= 1e9) return (n / 1e9).toFixed(n % 1e9 === 0 ? 0 : 1).replace('.0', '') + ' مليار';
  if (n >= 1e6) return (n / 1e6).toFixed(n % 1e6 === 0 ? 0 : 1).replace('.0', '') + ' مليون';
  if (n >= 1000) return (n / 1000).toFixed(n % 1000 === 0 ? 0 : 1).replace('.0', '') + ' ألف';
  return String(n);
}
export function fmtViews(n) { return fmtNum(n) + ' مشاهدة'; }

export function fmtDur(sec) {
  sec = Math.max(0, Math.round(Number(sec) || 0));
  const h = Math.floor(sec / 3600), m = Math.floor((sec % 3600) / 60), s = sec % 60;
  return h > 0 ? `${h}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}` : `${m}:${String(s).padStart(2, '0')}`;
}

export function timeAgo(iso) {
  if (!iso) return '';
  const d = new Date(iso).getTime(), diff = Date.now() - d;
  const min = Math.floor(diff / 60000);
  if (min < 1) return 'الآن';
  if (min < 60) return `قبل ${min} دقيقة`;
  const h = Math.floor(min / 60);
  if (h < 24) return `قبل ${h} ساعة`;
  const days = Math.floor(h / 24);
  if (days === 1) return 'أمس';
  if (days < 30) return `قبل ${days} يوم`;
  const mo = Math.floor(days / 30);
  if (mo < 12) return `قبل ${mo} شهر`;
  return `قبل ${Math.floor(mo / 12)} سنة`;
}

export function fmtDate(iso) {
  if (!iso) return '';
  try { return new Intl.DateTimeFormat('ar-EG', { dateStyle: 'medium' }).format(new Date(iso)); } catch { return ''; }
}

export function esc(s) {
  return String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

export function publicUrl(bucket, path) {
  if (!path) return '';
  if (/^https?:/.test(path)) return path;
  return `${SUPABASE_URL}/storage/v1/object/public/${bucket}/${path}`;
}

export function initials(name) {
  const s = String(name || '؟').trim();
  return s.slice(0, 1).toUpperCase();
}

export function avatarHtml(profile, size = 36, cls = '') {
  const p = profile || {};
  const name = p.display_name || p.username || '؟';
  if (p.avatar_url) return `<img class="avatar ${cls}" width="${size}" height="${size}" style="width:${size}px;height:${size}px" src="${esc(p.avatar_url)}" alt="${esc(name)}" loading="lazy">`;
  return `<span class="avatar avatar-fallback ${cls}" style="width:${size}px;height:${size}px;font-size:${Math.round(size * 0.42)}px">${esc(initials(name))}</span>`;
}

export function thumbUrl(v) {
  if (v?.thumbnail_path) return publicUrl('media', v.thumbnail_path);
  if (v?.youtube_id) return `https://i.ytimg.com/vi/${v.youtube_id}/hqdefault.jpg`;
  return '';
}

export function isYoutube(v) { return v?.source === 'youtube' && !!v?.youtube_id; }
export function isArchive(v) { return v?.source === 'archive' && !!v?.archive_id; }
export function archiveStreamUrl(v) {
  const f = (v?.embed_file || '').trim();
  if (!v?.archive_id || !/\.(mp4|mp3|ogg|m4a)$/i.test(f)) return null;
  return `https://archive.org/download/${encodeURIComponent(v.archive_id)}/${encodeURIComponent(f)}`;
}

export function isAudio(v) {
  if (!v) return false;
  const f = (v.embed_file || '').toLowerCase();
  return (v.mime_type || '').startsWith('audio') || /\.(mp3|ogg|m4a)$/.test(f);
}

export function archiveEmbedUrl(v) {
  const id = v.archive_id;
  return v.embed_file
    ? `https://archive.org/embed/${id}/${encodeURIComponent(v.embed_file)}`
    : `https://archive.org/embed/${id}`;
}
export function ytEmbedUrl(v, { autoplay = false, mute = false } = {}) {
  const q = new URLSearchParams({ rel: '0', modestbranding: '1', playsinline: '1' });
  if (autoplay) q.set('autoplay', '1');
  if (mute) q.set('mute', '1');
  return `https://www.youtube-nocookie.com/embed/${v.youtube_id}?${q.toString()}`;
}
export function parseYoutubeId(input) {
  const s = String(input || '').trim();
  const m = s.match(/(?:youtu\.be\/|youtube\.com\/(?:watch\?v=|embed\/|shorts\/|live\/))([A-Za-z0-9_-]{11})/);
  if (m) return m[1];
  if (/^[A-Za-z0-9_-]{11}$/.test(s)) return s;
  return null;
}

export function videoUrl(v) { return publicUrl('videos', v.storage_path); }

// ---------- icons ----------
const P = {
  flag: '<path d="M5 21V4"/><path d="M5 5h11l-1.6 3.2L16 12H5"/>',
  link: '<path d="M9.5 14.5 14.5 9.5"/><path d="M7 17a3.5 3.5 0 0 1 0-5l2-2"/><path d="M17 7a3.5 3.5 0 0 1 0 5l-2 2"/>',
  menu: '<path d="M4 6h16M4 12h16M4 18h16"/>',
  search: '<circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/>',
  sliders: '<path d="M4 6h10M18 6h2M4 12h4M12 12h8M4 18h10M18 18h2"/><circle cx="16" cy="6" r="2"/><circle cx="10" cy="12" r="2"/><circle cx="16" cy="18" r="2"/>',
  upload: '<path d="M12 16V4m0 0L7 9m5-5 5 5"/><path d="M4 15v3a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-3"/>',
  bolt: '<path d="M13 2 4.5 13.5H11l-1 8.5 9-12h-6.5L13 2z"/>',
  bell: '<path d="M18 8a6 6 0 1 0-12 0c0 5-2 6-2 6h16s-2-1-2-6"/><path d="M13.7 20a2 2 0 0 1-3.4 0"/>',
  home: '<path d="m3 10 9-7 9 7v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-9z"/><path d="M9 21v-7h6v7"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  library: '<path d="M4 4h6v16H4zM14 4h6v16h-6z"/>',
  user: '<circle cx="12" cy="8" r="4"/><path d="M4 21a8 8 0 0 1 16 0"/>',
  play: '<path d="M7 4.5v15l13-7.5-13-7.5z" fill="currentColor" stroke="none"/>',
  pause: '<path d="M8 4h3v16H8zM13 4h3v16h-3z" fill="currentColor" stroke="none"/>',
  volume: '<path d="M4 9v6h4l5 4V5L8 9H4z"/><path d="M17 8a5 5 0 0 1 0 8"/>',
  mute: '<path d="M4 9v6h4l5 4V5L8 9H4z"/><path d="m17 9 4 6M21 9l-4 6"/>',
  settings: '<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.6 1.6 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.6 1.6 0 0 0-1.8-.3 1.6 1.6 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.6 1.6 0 0 0-1-1.5 1.6 1.6 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.6 1.6 0 0 0 .3-1.8 1.6 1.6 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.6 1.6 0 0 0 1.5-1 1.6 1.6 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.6 1.6 0 0 0 1.8.3H9a1.6 1.6 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.6 1.6 0 0 0 1 1.5 1.6 1.6 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.6 1.6 0 0 0-.3 1.8V9a1.6 1.6 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.6 1.6 0 0 0-1.5 1z"/>',
  fullscreen: '<path d="M8 3H5a2 2 0 0 0-2 2v3M16 3h3a2 2 0 0 1 2 2v3M8 21H5a2 2 0 0 1-2-2v-3M16 21h3a2 2 0 0 0 2-2v-3"/>',
  exitfs: '<path d="M8 3v3a2 2 0 0 1-2 2H3M16 3v3a2 2 0 0 0 2 2h3M8 21v-3a2 2 0 0 0-2-2H3M16 21v-3a2 2 0 0 1 2-2h3"/>',
  pip: '<rect x="3" y="5" width="18" height="14" rx="2"/><rect x="12" y="12" width="7" height="6" rx="1" fill="currentColor"/>',
  fwd: '<path d="M12 5v14l9-7-9-7z" fill="currentColor" stroke="none"/><path d="M4 5v14" stroke-linecap="round"/>',
  back: '<path d="M12 5v14L3 12l9-7z" fill="currentColor" stroke="none"/><path d="M20 5v14" stroke-linecap="round"/>',
  like: '<path d="M7 21V10l5-7 1.2 1.2a3 3 0 0 1 .8 2.6L13.5 10H20a2 2 0 0 1 2 2.3l-1.4 7A2 2 0 0 1 18.6 21H7z"/><path d="M7 10H3v11h4"/>',
  dislike: '<path d="M17 3v11l-5 7-1.2-1.2a3 3 0 0 1-.8-2.6L10.5 14H4a2 2 0 0 1-2-2.3l1.4-7A2 2 0 0 1 5.4 3H17z"/><path d="M17 14h4V3h-4"/>',
  share: '<path d="M4 12v7a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-7"/><path d="M16 6l-4-4-4 4M12 2v13"/>',
  save: '<path d="M6 3h12a1 1 0 0 1 1 1v17l-7-4-7 4V4a1 1 0 0 1 1-1z"/>',
  download: '<path d="M12 4v12m0 0 5-5m-5 5-5-5"/><path d="M4 19h16"/>',
  more: '<circle cx="12" cy="5" r="1.6" fill="currentColor"/><circle cx="12" cy="12" r="1.6" fill="currentColor"/><circle cx="12" cy="19" r="1.6" fill="currentColor"/>',
  comment: '<path d="M21 12a8 8 0 0 1-8 8H7l-4 3V12a8 8 0 0 1 8-8h2a8 8 0 0 1 8 8z"/>',
  clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3.5 2"/>',
  trash: '<path d="M4 7h16M9 7V4h6v3M6 7l1 14h10l1-14"/>',
  edit: '<path d="M4 20h4L20 8l-4-4L4 16v4z"/>',
  eye: '<path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7-10-7-10-7z"/><circle cx="12" cy="12" r="3"/>',
  check: '<path d="m4 12 5 5L20 6"/>',
  x: '<path d="M6 6l12 12M18 6L6 18"/>',
  down: '<path d="m6 9 6 6 6-6"/>',
  up: '<path d="m6 15 6-6 6 6"/>',
  film: '<rect x="3" y="4" width="18" height="16" rx="2"/><path d="M7 4v16M17 4v16M3 12h18"/>',
  fire: '<path d="M12 22c4 0 7-2.6 7-6.5 0-4.5-4-6-4-10.5-3 1-4.5 3.5-4.5 6 0-1-1-2.5-2-3-1.5 2-3.5 4-3.5 7.5C5 19.4 8 22 12 22z"/>',
  music: '<circle cx="7" cy="18" r="3"/><circle cx="18" cy="16" r="3"/><path d="M10 18V6l11-2v12"/>',
  gamepad: '<rect x="2" y="7" width="20" height="11" rx="4"/><path d="M7 12h3M8.5 10.5v3M16 11h.01M18.5 13.5h.01"/>',
  book: '<path d="M4 5a2 2 0 0 1 2-2h13v18H6a2 2 0 0 1-2-2V5z"/><path d="M8 3v18"/>',
  news: '<rect x="3" y="4" width="18" height="16" rx="2"/><path d="M7 8h7M7 12h10M7 16h10"/>',
  laugh: '<circle cx="12" cy="12" r="9"/><path d="M8 14s1.5 2.5 4 2.5 4-2.5 4-2.5M9 9h.01M15 9h.01"/>',
  sparkles: '<path d="M12 3l1.8 4.7L18.5 9.5l-4.7 1.8L12 16l-1.8-4.7L5.5 9.5l4.7-1.8L12 3z"/><path d="M18 15l.9 2.1L21 18l-2.1.9L18 21l-.9-2.1L15 18l2.1-.9L18 15z"/>',
  lock: '<rect x="4" y="10" width="16" height="11" rx="2"/><path d="M8 10V7a4 4 0 0 1 8 0v3"/>',
  globe: '<circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3a15 15 0 0 1 0 18 15 15 0 0 1 0-18z"/>',
  link: '<path d="M10 13a5 5 0 0 0 7 0l2-2a5 5 0 0 0-7-7l-1 1"/><path d="M14 11a5 5 0 0 0-7 0l-2 2a5 5 0 0 0 7 7l1-1"/>',
  logout: '<path d="M15 17l5-5-5-5M20 12H9"/><path d="M12 3H5a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h7"/>',
  moon: '<path d="M20 14.5A8.5 8.5 0 0 1 9.5 4 8.5 8.5 0 1 0 20 14.5z"/>',
  sun: '<circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M2 12h2M20 12h2M5 5l1.5 1.5M17.5 17.5 19 19M19 5l-1.5 1.5M6.5 17.5 5 19"/>',
  chart: '<path d="M4 20V10M10 20V4M16 20v-7M22 20H2"/>',
  users: '<circle cx="9" cy="8" r="3.5"/><path d="M2 21a7 7 0 0 1 14 0"/><path d="M17 5.5a3.5 3.5 0 0 1 0 6.5M18 21a7 7 0 0 0-3-5.7"/>',
  wallet: '<rect x="3" y="6" width="18" height="13" rx="3"/><path d="M3 10h18M16 14.5h2"/>',
  history: '<path d="M3 12a9 9 0 1 0 3-6.7"/><path d="M3 4v5h5"/><path d="M12 8v4.5l3 1.8"/>',
  playlist: '<path d="M3 6h13M3 11h13M3 16h8"/><path d="m17 12 5 3-5 3v-6z" fill="currentColor" stroke="none"/>',
  stop: '<rect x="6" y="6" width="12" height="12" rx="2" fill="currentColor" stroke="none"/>',
  cam: '<path d="M15 10.5 21 7v10l-6-3.5"/><rect x="3" y="6" width="12" height="12" rx="3"/>',
  cap: '<rect x="3" y="5" width="18" height="14" rx="3"/><path d="M7 14h4M14 14h3"/>'
};
export function icon(name, cls = '') {
  const body = P[name] || P.film;
  return `<svg class="${cls}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${body}</svg>`;
}
export function hydrateIcons(root = document) {
  root.querySelectorAll('[data-icon]').forEach(el => {
    if (el.dataset.iconDone) return;
    el.insertAdjacentHTML('afterbegin', icon(el.dataset.icon));
    el.dataset.iconDone = '1';
  });
}

// ---------- UI bits ----------
export function toast(msg, kind = '') {
  const root = document.getElementById('toastRoot');
  const el = document.createElement('div');
  el.className = 'toast ' + kind;
  el.innerHTML = `${icon(kind === 'err' ? 'x' : kind === 'ok' ? 'check' : 'sparkles')}<span>${esc(msg)}</span>`;
  root.appendChild(el);
  setTimeout(() => { el.style.opacity = '0'; el.style.transform = 'translateY(10px)'; el.style.transition = '.3s'; }, 2600);
  setTimeout(() => el.remove(), 3000);
}

export function openModal(html, { wide = false, onMount } = {}) {
  const root = document.getElementById('modalRoot');
  root.hidden = false;
  root.innerHTML = `<div class="modal ${wide ? 'wide' : ''}" style="position:relative">
      <button class="icon-btn modal-close" data-close aria-label="إغلاق">${icon('x')}</button>
      ${html}
    </div>`;
  document.body.classList.add('no-scroll');
  const close = () => { root.hidden = true; root.innerHTML = ''; document.body.classList.remove('no-scroll'); };
  root.querySelectorAll('[data-close]').forEach(b => b.onclick = close);
  root.onclick = e => { if (e.target === root) close(); };
  onMount?.(root.querySelector('.modal'), close);
  return close;
}

export function confirmDialog(title, text, confirmLabel = 'تأكيد', danger = false) {
  return new Promise(resolve => {
    const close = openModal(`<h2>${esc(title)}</h2><p class="sub">${esc(text)}</p>
      <div class="modal-actions">
        <button class="btn ${danger ? 'btn-danger' : 'btn-primary'}" data-ok>${esc(confirmLabel)}</button>
        <button class="btn" data-close>إلغاء</button>
      </div>`, {
      onMount(m, c) {
        m.querySelector('[data-ok]').onclick = () => { c(); resolve(true); };
        m.querySelectorAll('[data-close]').forEach(b => b.addEventListener('click', () => resolve(false)));
      }
    });
  });
}

export function dropdownMenu(anchor, items) {
  document.querySelectorAll('.menu').forEach(m => m.remove());
  const rect = anchor.getBoundingClientRect();
  const menu = document.createElement('div');
  menu.className = 'menu';
  menu.innerHTML = items.map((it, i) => it.sep ? '<div class="sep"></div>'
    : `<button data-i="${i}">${icon(it.icon || 'more')}<span>${esc(it.label)}</span></button>`).join('');
  document.body.appendChild(menu);
  const w = menu.offsetWidth, h = menu.offsetHeight;
  let left = rect.right - w;
  if (left < 8) left = 8;
  let top = rect.bottom + 6;
  if (top + h > innerHeight - 8) top = Math.max(8, rect.top - h - 6);
  menu.style.left = left + 'px'; menu.style.top = top + 'px'; menu.style.position = 'fixed';
  menu.addEventListener('click', e => {
    const b = e.target.closest('button[data-i]');
    if (!b) return;
    const it = items[Number(b.dataset.i)];
    menu.remove();
    it.onClick?.();
  });
  setTimeout(() => document.addEventListener('click', function off(ev) {
    if (!menu.contains(ev.target)) { menu.remove(); document.removeEventListener('click', off); }
  }), 0);
}

// ---------- theme ----------
export function applyTheme(t) {
  state.theme = t;
  document.documentElement.dataset.theme = t;
  localStorage.setItem('mashhad-theme', t);
  document.querySelector('meta[name=theme-color]')?.setAttribute('content', t === 'dark' ? '#0a0a0f' : '#f6f7fb');
}

// ---------- video helpers ----------
export function isShortVideo(v) { return !!v?.is_short; }

export async function hydrateChannels(rows, key = 'owner') {
  const ids = [...new Set(rows.map(r => r[key]).filter(Boolean))];
  if (!ids.length) return rows;
  const { data } = await supabase.from('profiles').select('id,username,display_name,avatar_url').in('id', ids);
  const map = new Map((data || []).map(p => [p.id, p]));
  return rows.map(r => ({ ...r, channel: map.get(r[key]) || null }));
}

export async function hydrateVideoChannels(video) {
  if (!video?.owner) return video;
  const { data } = await supabase.from('profiles').select('id,username,display_name,avatar_url').eq('id', video.owner).maybeSingle();
  return { ...video, channel: data || null };
}

export function videoHref(v) { return `#/watch/${v.id}`; }
export function channelHref(c) { return `#/c/${c?.username || ''}`; }

export function copyText(text) {
  if (navigator.clipboard?.writeText) return navigator.clipboard.writeText(text).then(() => true).catch(() => false);
  const ta = document.createElement('textarea');
  ta.value = text; document.body.appendChild(ta); ta.select();
  const ok = document.execCommand('copy'); ta.remove(); return Promise.resolve(ok);
}


// ---------- share sheet ----------
export function shareLinks(url, title) {
  const u = encodeURIComponent(url), t = encodeURIComponent(title || 'مشهد');
  return [
    { id: 'whatsapp', label: 'واتساب', href: `https://wa.me/?text=${t}%20${u}`, color: '#25d366' },
    { id: 'telegram', label: 'تليجرام', href: `https://t.me/share/url?url=${u}&text=${t}`, color: '#2aabee' },
    { id: 'facebook', label: 'فيسبوك', href: `https://www.facebook.com/sharer/sharer.php?u=${u}`, color: '#1877f2' },
    { id: 'x', label: 'إكس', href: `https://twitter.com/intent/tweet?url=${u}&text=${t}`, color: '#111' }
  ];
}

export function openShareSheet({ url, title, videoId }) {
  const links = shareLinks(url, title);
  const html = `<h2 style="margin-bottom:4px">مشاركة</h2>
    <p class="sub" style="margin-bottom:14px">${esc(title || '')}</p>
    <div class="share-grid">
      ${links.map(l => `<a class="share-item" href="${l.href}" target="_blank" rel="noopener" data-share-net="${l.id}">
        <span class="share-ico" style="background:${l.color}">${l.label[0]}</span><span>${l.label}</span></a>`).join('')}
      <button class="share-item" id="shareCopy"><span class="share-ico" style="background:#7c5cff">${icon('link')}</span><span>نسخ اللينك</span></button>
    </div>
    <div class="share-url">${esc(url)}</div>`;
  openModal(html, {
    onMount(m, close) {
      m.querySelectorAll('[data-share-net]').forEach(a => a.onclick = () => {
        try { supabase.from('watch_events').insert({ user_id: state.me?.id || null, anon_session: state.sessionId, video_id: videoId || null, event: 'share', source: 'sheet' }).then(() => {}); } catch (e) {}
        setTimeout(close, 300);
      });
      m.querySelector('#shareCopy').onclick = async () => {
        const ok = await copyText(url);
        toast(ok ? 'تم نسخ الرابط' : 'مش قادر أنسخ', ok ? 'ok' : 'err');
        if (ok) close();
      };
    }
  });
}
