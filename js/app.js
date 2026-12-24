// ===== مشهد — app shell + router =====
import {
  supabase, state, loadMe, applyTheme, icon, esc, avatarHtml, fmtNum, timeAgo, toast, hydrateIcons, openModal, dropdownMenu
} from './lib.js?v=28';
import { loadAds, mountAds, maybeInterstitial } from './ads.js?v=28';
import { renderHome, renderSearch, renderChannel, renderWatch, renderTop, renderShorts, videoCard, emptyState, loadOgIndex } from './views-feed.js?v=28';
import { mountAssistant } from './ai.js?v=28';
import {
  renderUpload, renderStudio, renderLibrary, renderPlaylist, renderSettings, renderAdmin,
  renderNotifications, renderAbout, openAuth, signOut, unreadCount, notifText
} from './views-account.js?v=28';

const view = document.getElementById('view');
let cleanup = null;

// ---------- sidebar ----------
function sideNavHtml() {
  const me = state.me;
  return `
    <a class="side-item" href="#/" data-nav="home">${icon('home')}<span>الرئيسية</span></a>
    <a class="side-item" href="#/shorts" data-nav="shorts">${icon('bolt')}<span>شورتس</span></a>
    <a class="side-item" href="#/subs" data-nav="subs">${icon('users')}<span>اشتراكاتي</span></a>
    <a class="side-item" href="studio/" data-nav="montage">${icon('film')}<span>استوديو المونتاج</span></a>
    <div class="side-sep"></div>
    <div class="side-title">مكتبتي</div>
    <a class="side-item" href="#/library?tab=history" data-nav="history">${icon('history')}<span>سجل المشاهدة</span></a>
    <a class="side-item" href="#/library?tab=watch_later" data-nav="later">${icon('clock')}<span>مشاهدة لاحقًا</span></a>
    <a class="side-item" href="#/library?tab=liked" data-nav="liked">${icon('like')}<span>فيديوهات أعجبتني</span></a>
    <a class="side-item" href="#/library?tab=playlists" data-nav="playlists">${icon('playlist')}<span>قوائم التشغيل</span></a>
    <div class="side-sep"></div>
    <div class="side-title">استكشف</div>
    <a class="side-item" href="#/top" data-nav="top">${icon('fire')}<span>الأكثر مشاهدة</span></a>
    <a class="side-item" href="#/search?q=" data-nav="explore">${icon('search')}<span>استكشف</span></a>
    <a class="side-item" href="#/search?sort=date" data-nav="new">${icon('sparkles')}<span>جديد</span></a>
    ${me ? `<div class="side-sep"></div>
      <a class="side-item" href="#/studio" data-nav="studio">${icon('chart')}<span>استوديو المنشئ</span></a>
      <a class="side-item" href="#/upload" data-nav="upload">${icon('upload')}<span>رفع فيديو</span></a>
      <a class="side-item" href="#/c/${esc(me.username)}" data-nav="mychannel">${icon('user')}<span>قناتي</span></a>` : ''}`;
}

function paintNav() {
  document.getElementById('sideNav').innerHTML = sideNavHtml();
  const route = (location.hash.replace('#/', '').split('?')[0] || 'home');
  const map = { '': 'home', 'shorts': 'shorts', 'subs': 'subs', 'studio': 'studio', 'upload': 'upload', 'settings': 'settings', 'library': 'library' };
  const active = map[route] || (route.startsWith('c/') ? 'mychannel' : '');
  document.querySelectorAll('.side-item').forEach(a => a.classList.toggle('active', a.dataset.nav === active));
  document.querySelectorAll('.bottom-nav a').forEach(a => {
    const r = a.dataset.route;
    a.classList.toggle('active', (r === 'home' && (route === '' || route === 'home')) || route.startsWith(r) || (r === 'library' && route === 'library') || (r === 'settings' && route === 'settings'));
  });
}

// ---------- header user + notifications ----------
function paintUser() {
  const wrap = document.getElementById('userWrap');
  const me = state.me;
  if (!me) {
    wrap.innerHTML = `<button class="btn-ghost" id="loginBtn">${icon('user')} دخول</button>`;
    wrap.querySelector('#loginBtn').onclick = () => openAuth('login');
    return;
  }
  wrap.innerHTML = `<button class="icon-btn" id="userBtn" style="width:auto;padding:3px">${avatarHtml(me, 34)}</button>`;
  wrap.querySelector('#userBtn').onclick = () => {
    const items = [
      { icon: 'user', label: 'قناتي', onClick: () => location.hash = '#/c/' + me.username },
      { icon: 'chart', label: 'استوديو المنشئ', onClick: () => location.hash = '#/studio' },
      { icon: 'library', label: 'مكتبتي', onClick: () => location.hash = '#/library' },
      { icon: 'bell', label: 'الإشعارات', onClick: () => location.hash = '#/notifications' },
      { icon: 'settings', label: 'الإعدادات', onClick: () => location.hash = '#/settings' },
      { sep: true },
      { icon: state.theme === 'dark' ? 'sun' : 'moon', label: state.theme === 'dark' ? 'المظهر الفاتح' : 'المظهر الداكن', onClick: toggleTheme },
      { icon: 'logout', label: 'تسجيل الخروج', onClick: signOut }
    ];
    dropdownMenu(document.getElementById('userBtn'), items);
  };
}

async function toggleTheme() {
  const t = state.theme === 'dark' ? 'light' : 'dark';
  applyTheme(t);
  if (state.me) await supabase.from('profiles').update({ theme: t }).eq('id', state.me.id);
  paintUser();
}

async function refreshNotifBadge() {
  const badge = document.getElementById('notifBadge');
  if (!state.me) { badge.hidden = true; return; }
  const n = await unreadCount();
  badge.hidden = n === 0;
  badge.textContent = n > 9 ? '9+' : String(n);
}

const notifBtn = document.getElementById('notifBtn');
const notifPanel = document.getElementById('notifPanel');
notifBtn.onclick = async e => {
  e.stopPropagation();
  if (!notifPanel.hidden) { notifPanel.hidden = true; return; }
  if (!state.me) { openAuth('login'); return; }
  notifPanel.innerHTML = `<div style="padding:12px 14px;font-weight:800;border-bottom:1px solid var(--line)">الإشعارات</div><div class="muted small" style="padding:14px">جاري التحميل...</div>`;
  notifPanel.hidden = false;
  const { data } = await supabase.from('notifications')
    .select('*, actor:profiles!notifications_actor_fkey(id,username,display_name,avatar_url)')
    .eq('user_id', state.me.id).order('created_at', { ascending: false }).limit(8);
  notifPanel.innerHTML = `<div style="padding:12px 14px;font-weight:800;border-bottom:1px solid var(--line)">الإشعارات</div>` +
    ((data || []).length ? data.map(n => `<a class="notif-item ${n.read ? '' : 'unread'}" href="${n.video_id ? '#/watch/' + n.video_id : '#/'}" data-nclose>
      ${avatarHtml(n.actor, 34)}<div class="nt">${notifText(n)}<div class="tiny muted">${timeAgo(n.created_at)}</div></div></a>`).join('')
      : `<div class="muted small" style="padding:16px">مفيش إشعارات لسه.</div>`) +
    `<a href="#/notifications" class="notif-item" data-nclose style="justify-content:center;font-weight:800;color:var(--brand-2)">عرض الكل</a>`;
  notifPanel.querySelectorAll('[data-nclose]').forEach(a => a.onclick = () => notifPanel.hidden = true);
  if (state.me) supabase.from('notifications').update({ read: true }).eq('user_id', state.me.id).eq('read', false).then(() => refreshNotifBadge());
};
document.addEventListener('click', e => { if (!notifPanel.contains(e.target) && e.target !== notifBtn) notifPanel.hidden = true; });

// ---------- subscriptions page ----------
async function renderSubs(root) {
  if (!state.me) { root.innerHTML = emptyState('سجّل دخول', 'اشتراكاتك بتظهر هنا', 'تسجيل الدخول', '#/login', 'users'); return; }
  const { data: subs } = await supabase.from('subscriptions').select('channel_id, profiles!subscriptions_channel_id_fkey(id,username,display_name,avatar_url)').eq('subscriber_id', state.me.id);
  const chans = (subs || []).map(s => s.profiles).filter(Boolean);
  if (!chans.length) { root.innerHTML = emptyState('مفيش اشتراكات', 'اشترك في قنوات عشان تلاقي فيديوهاتها هنا', 'اكتشف قنوات', '#/', 'users'); return; }
  const ids = chans.map(c => c.id);
  const { data: vids } = await supabase.from('videos').select('*').in('owner', ids).eq('visibility', 'public').order('published_at', { ascending: false }).limit(36);
  const map = new Map(chans.map(c => [c.id, c]));
  const rows = (vids || []).map(v => ({ ...v, channel: map.get(v.owner) }));
  root.innerHTML = `<h1 class="h1">اشتراكاتي</h1>
    <div class="chip-row">${chans.map(c => `<a class="chip" href="#/c/${esc(c.username)}">${avatarHtml(c, 24)} ${esc(c.display_name)}</a>`).join('')}</div>
    <div class="grid">${rows.map(v => videoCard(v)).join('')}</div>`;
}

// ---------- router ----------
function parseHash() {
  const raw = location.hash.replace(/^#/, '') || '/';
  const [path, query] = raw.split('?');
  return { path, params: new URLSearchParams(query || '') };
}

async function route() {
  if (typeof cleanup === 'function') { try { cleanup(); } catch {} cleanup = null; }
  document.body.classList.remove('wide');
  document.body.classList.remove('shorts-mode');
  notifPanel.hidden = true;

  const { path, params } = parseHash();
  await loadAds().catch(() => null);
  loadOgIndex().catch(() => null);
  const seg = path.split('/').filter(Boolean);
  const head = seg[0] || 'home';
  view.scrollTop = 0;
  window.scrollTo({ top: 0, behavior: 'instant' in window ? 'instant' : 'auto' });

  try {
    if (head === 'home' || path === '/') {
      cleanup = await renderHome(view);
    } else if (head === 'watch') {
      document.body.classList.add('wide');
      cleanup = await renderWatch(view, new URLSearchParams(`id=${seg[1] || ''}`));
    } else if (head === 'top') {
      cleanup = await renderTop(view);
    } else if (head === 'shorts') {
      document.body.classList.add('wide');
      cleanup = await renderShorts(view, new URLSearchParams(`id=${seg[1] || ''}`));
    } else if (head === 'c') {
      await renderChannel(view, new URLSearchParams(`handle=${encodeURIComponent(seg.slice(1).join('/'))}&${params.toString()}`));
    } else if (head === 'search') {
      await renderSearch(view, params);
    } else if (head === 'upload') {
      await renderUpload(view);
    } else if (head === 'studio') {
      await renderStudio(view);
    } else if (head === 'library') {
      await renderLibrary(view, params);
    } else if (head === 'playlist') {
      await renderPlaylist(view, new URLSearchParams(`id=${seg[1] || ''}`));
    } else if (head === 'settings') {
      await renderSettings(view, params);
    } else if (head === 'admin') {
      await renderAdmin(view);
    } else if (head === 'notifications') {
      await renderNotifications(view);
    } else if (head === 'subs') {
      await renderSubs(view);
    } else if (head === 'about') {
      renderAbout(view);
    } else if (head === 'login') {
      location.hash = '#/'; openAuth('login');
    } else {
      view.innerHTML = emptyState('الصفحة مش موجودة', 'الرابط غلط أو الصفحة اتحذفت', 'الرئيسية', '#/');
    }
  } catch (err) {
    console.error(err);
    view.innerHTML = `<div class="empty">${icon('x')}<h3>حصل خطأ</h3><p>${esc(err.message || '')}</p><a class="btn btn-primary" href="#/" style="margin-top:12px">الرئيسية</a></div>`;
  }
  paintNav();
  paintUser();
  refreshNotifBadge();
  mountAds(view);
  maybeInterstitial();
}

// ---------- global handlers ----------
document.getElementById('searchForm').onsubmit = e => {
  e.preventDefault();
  const q = document.getElementById('searchInput').value.trim();
  location.hash = '#/search?q=' + encodeURIComponent(q);
};
document.getElementById('uploadBtn').onclick = () => location.hash = '#/upload';
document.getElementById('shortsBtn').onclick = () => location.hash = '#/shorts';
document.getElementById('menuBtn').onclick = () => {
  if (innerWidth <= 900) {
    document.body.classList.toggle('side-collapsed');
    document.getElementById('sidebar').style.display = document.body.classList.contains('side-collapsed') ? 'none' : 'block';
    document.getElementById('sidebar').style.position = 'fixed';
    document.getElementById('sidebar').style.insetInlineStart = '0';
    document.getElementById('sidebar').style.top = 'var(--header-h)';
    document.getElementById('sidebar').style.background = 'var(--bg)';
    document.getElementById('sidebar').style.zIndex = '55';
    document.getElementById('sidebar').style.width = '80%';
  } else {
    document.body.classList.toggle('side-collapsed');
  }
};
document.getElementById('scrollTop').onclick = () => window.scrollTo({ top: 0, behavior: 'smooth' });
window.addEventListener('scroll', () => {
  document.getElementById('scrollTop').hidden = window.scrollY < 700;
}, { passive: true });

window.addEventListener('hashchange', route);
window.addEventListener('mashhad:auth', async () => { await loadMe(); paintUser(); paintNav(); route(); });
supabase.auth.onAuthStateChange(async (event) => {
  if (event === 'SIGNED_OUT') { state.me = null; state.session = null; paintUser(); refreshNotifBadge(); }
});

// ---------- boot ----------
async function handleOAuthRedirect() {
  const h = location.hash || '';
  if (!h.includes('access_token') && !h.includes('error_description')) return;
  const params = new URLSearchParams(h.replace(/^#/, ''));
  const at = params.get('access_token'), rt = params.get('refresh_token');
  const err = params.get('error_description');
  history.replaceState(null, '', location.pathname + location.search + '#/');
  if (err) { toast(decodeURIComponent(err.replace(/\+/g, ' ')), 'err'); return; }
  if (at && rt) {
    const { error } = await supabase.auth.setSession({ access_token: at, refresh_token: rt });
    if (!error) { await loadMe(); toast('تم الدخول ✅', 'ok'); }
  }
}

(async function boot() {
  applyTheme(state.theme);
  await handleOAuthRedirect();
  await loadMe();
  if (state.me?.theme && state.me.theme !== state.theme) applyTheme(state.me.theme);
  hydrateIcons();
  paintNav();
  paintUser();
  await route();
  refreshNotifBadge();
  mountAssistant();
  const loader = document.getElementById('app-loading');
  loader.classList.add('hide');
  setTimeout(() => loader.remove(), 400);
})();

// keep-alive session refresh
setInterval(() => { supabase.auth.getSession(); }, 1000 * 60 * 10);
