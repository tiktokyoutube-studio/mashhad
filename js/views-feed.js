// ===== مشهد — feed / watch / shorts / channel / search views =====
import {
  supabase, state, esc, icon, fmtDur, fmtNum, fmtViews, timeAgo, fmtDate, avatarHtml, thumbUrl,
  publicUrl, videoUrl, hydrateChannels, toast, openModal, confirmDialog, dropdownMenu, copyText, MAX_UPLOAD_BYTES,
  isYoutube, ytEmbedUrl, isArchive, archiveEmbedUrl, archiveStreamUrl, isAudio
} from './lib.js?v=38';
import { loadPool, rankDocs, moderateComment, invalidatePool } from './ai.js?v=38';
import { offlineDownload, offlineUrlFor, offlineGet, offlineSource, offlineBlockedReason, fmtBytes as offFmtBytes } from './offline.js?v=38';
import { adSlot } from './ads.js?v=38';
import { openShareSheet, referralSource } from './lib.js?v=38';
import { createPlayer } from './player.js?v=38';

export const CATEGORIES = [
  { id: 'all', label: 'الكل', icon: 'sparkles' },
  { id: 'music', label: 'موسيقى', icon: 'music' },
  { id: 'gaming', label: 'ألعاب', icon: 'gamepad' },
  { id: 'education', label: 'تعليم', icon: 'book' },
  { id: 'tech', label: 'تقنية', icon: 'chart' },
  { id: 'comedy', label: 'كوميديا', icon: 'laugh' },
  { id: 'news', label: 'أخبار', icon: 'news' },
  { id: 'sports', label: 'رياضة', icon: 'fire' },
  { id: 'vlog', label: 'فلوق', icon: 'cam' },
  { id: 'film', label: 'أفلام', icon: 'film' },
  { id: 'music_lib', label: 'موسيقى', icon: 'music' },
  { id: 'fresh', label: 'جديد', icon: 'bolt' },
  { id: 'egyptian', label: 'مصري', icon: 'flag' },
  { id: 'opensource', label: 'مختارات', icon: 'globe' },
  { id: 'redsea', label: 'أرشيف البحر الأحمر', icon: 'globe' }
];

// ---------- share url ----------
// بنشارك صفحة ثابتة (بتفتح على الموقع وبتحتوي OG tags) لو الفيديو من الأوائل، وإلا الرابط العميق.
const SITE_BASE = 'https://tiktokyoutube-studio.github.io/mashhad/';
let ogIndex = null;
export async function loadOgIndex() {
  if (ogIndex) return ogIndex;
  try {
    const res = await fetch(SITE_BASE + 'og-index.json', { cache: 'force-cache' });
    const j = await res.json();
    ogIndex = new Set(j.videos || []);
  } catch (e) { ogIndex = new Set(); }
  return ogIndex;
}

export function videoShareUrl(v) {
  if (!v || !v.id) return SITE_BASE;
  return ogIndex && ogIndex.has(v.id) ? `${SITE_BASE}v/${v.id}.html` : `${SITE_BASE}#/watch/${v.id}`;
}

// ---------- ads ----------
import { currentCfg as adsCfg } from './ads.js?v=38';

// ---------- cards ----------
function licShort(lic) {
  const l = (lic || '').toLowerCase();
  if (!l) return 'رخصة';
  if (l.includes('public domain mark')) return 'PD';
  if (l.includes('zero')) return 'CC0';
  const sa = l.includes('by-sa') ? 'BY-SA' : l.includes('by-nc') ? 'BY-NC' : l.includes('by-nd') ? 'BY-ND' : 'BY';
  const ver = (l.match(/(\d\.\d)/) || [])[1] || '';
  return ver ? `${sa} ${ver}` : sa;
}

export function videoCard(v, { compact = false, showPrivacy = false } = {}) {
  if (v.hidden) return '';
  const ch = v.channel || {};
  const thumb = thumbUrl(v);
  return `<article class="vcard" data-vid="${v.id}">
    <a class="vthumb" href="#/watch/${v.id}" aria-label="${esc(v.title)}">
      ${thumb ? `<img src="${esc(thumb)}" alt="" loading="lazy">` : `<div class="skel" style="height:100%;border-radius:0"></div>`}
      ${v.source === 'commons' && (v.tags || []).includes('مصري') ? `<span class="short-badge" style="background:linear-gradient(135deg,#0f8f6f,#7c5cff)">${icon('flag')}مصري</span>`
        : v.source === 'commons' ? `<span class="short-badge lic" style="background:rgba(10,10,14,.72)">${icon('globe')}${esc(licShort(v.license))}</span>`
        : isAudio(v) ? `<span class="short-badge" style="background:linear-gradient(135deg,#7c5cff,#0f8f6f)">${icon('music')}موسيقى</span>`
        : v.source === 'youtube' ? `<span class="short-badge" style="background:linear-gradient(135deg,#ff2d55,#ff7a45)">${icon('play')}يوتيوب</span>`
        : v.open_source ? `<span class="short-badge lic" style="background:rgba(10,10,14,.72)">${icon('globe')}${esc(licShort(v.license))}</span>`
        : v.is_short ? `<span class="short-badge">${icon('bolt')}شورت</span>` : ''}
      ${Number(v.duration_seconds) > 0 ? `<span class="dur">${fmtDur(v.duration_seconds)}</span>` : ''}
      ${showPrivacy && v.visibility !== 'public' ? `<span class="privacy">${v.visibility === 'unlisted' ? 'غير مدرج' : 'خاص'}</span>` : ''}
    </a>
    <div class="vbody">
      <a href="#/c/${esc(ch.username || '')}" tabindex="-1">${avatarHtml(ch, compact ? 30 : 36)}</a>
      <div class="vmeta">
        <a class="vtitle" href="#/watch/${v.id}">${esc(v.title_ar || v.title)}${v.title_ar ? `<span class="vtitle-orig" style="display:block;font-size:11.5px;font-weight:500;opacity:.6;margin-top:2px;direction:ltr;text-align:right">${esc(v.title)}</span>` : ''}</a>
        <div class="vsub">
          <a href="#/c/${esc(ch.username || '')}">${esc(ch.display_name || 'قناة')}</a>
          <span class="dot"></span><span>${fmtViews(v.views)}</span>
          <span class="dot"></span><span>${timeAgo(v.published_at)}</span>
        </div>
      </div>
      <button class="icon-btn menu-dot" data-vmenu="${v.id}" aria-label="خيارات">${icon('more')}</button>
    </div>
  </article>`;
}

export function sideCard(v) {
  if (v.hidden) return '';
  const ch = v.channel || {};
  const thumb = thumbUrl(v);
  return `<a class="side-card" href="#/watch/${v.id}">
    <div class="st">${thumb ? `<img src="${esc(thumb)}" alt="" loading="lazy">` : ''}${Number(v.duration_seconds) > 0 ? `<span class="dur">${fmtDur(v.duration_seconds)}</span>` : ''}</div>
    <div class="sinfo">
      <div class="stitle">${esc(v.title)}</div>
      <div class="ssub">${esc(ch.display_name || '')}</div>
      <div class="ssub">${fmtViews(v.views)} • ${timeAgo(v.published_at)}</div>
    </div>
  </a>`;
}

function skeletonGrid(n = 8) {
  return Array.from({ length: n }).map(() => `<div class="vcard">
    <div class="skel" style="aspect-ratio:16/9;border-radius:14px"></div>
    <div class="vbody"><div class="skel" style="width:36px;height:36px;border-radius:50%"></div>
      <div class="vmeta"><div class="skel" style="height:14px;width:85%;margin-bottom:8px"></div><div class="skel" style="height:12px;width:55%"></div></div>
    </div></div>`).join('');
}

function attachVideoMenus(root, rowsById) {
  root.querySelectorAll('[data-vmenu]').forEach(btn => {
    btn.onclick = e => {
      e.preventDefault(); e.stopPropagation();
      const v = rowsById.get(btn.dataset.vmenu);
      const items = [
        { icon: 'save', label: 'حفظ في قائمة', onClick: () => openSaveToPlaylist(v) },
        { icon: 'share', label: 'مشاركة', onClick: () => openShareSheet({ url: videoShareUrl(v), title: v.title, videoId: v.id }) },
        { icon: 'clock', label: 'مشاهدة لاحقًا', onClick: () => addToPlaylistKind('watch_later', v.id) }
      ];
      if (state.me?.is_admin) {
        items.push({ sep: true });
        items.push({ icon: 'lock', label: v.hidden ? 'إظهار الفيديو' : 'إخفاء الفيديو', onClick: () => toggleHidden(v) });
      }
      if (state.me && v.owner === state.me.id) {
        items.push({ sep: true });
        items.push({ icon: 'edit', label: 'تعديل الفيديو', onClick: () => location.hash = '#/studio?edit=' + v.id });
        items.push({ icon: 'trash', label: 'حذف', onClick: () => deleteVideoFlow(v) });
      }
      dropdownMenu(btn, items);
    };
  });
}

export async function toggleHidden(v) {
  if (!state.me?.is_admin) return;
  const next = !v.hidden;
  const { error } = await supabase.from('videos').update({ hidden: next }).eq('id', v.id);
  if (error) return toast('مش قادر أغيّر الحالة', 'err');
  v.hidden = next;
  toast(next ? 'اتخفى الفيديو من كل القوايم والبحث' : 'الفيديو رجع يظهر تاني', 'ok');
  if (next) document.querySelectorAll(`[data-vid="${v.id}"], .side-card[href="#/watch/${v.id}"]`).forEach(el => el.remove());
}

export async function getPlaylistByKind(kind) {
  const { data } = await supabase.from('playlists').select('*').eq('owner', state.me.id).eq('kind', kind).maybeSingle();
  return data;
}

export async function addToPlaylistKind(kind, videoId) {
  if (!state.me) return toast('سجّل دخول الأول', 'err');
  const pl = await getPlaylistByKind(kind);
  if (!pl) return toast('القائمة مش موجودة', 'err');
  const { error } = await supabase.from('playlist_items').upsert({ playlist_id: pl.id, video_id: videoId }, { onConflict: 'playlist_id,video_id' });
  toast(error ? 'حصل خطأ' : 'تم الحفظ في ' + pl.title, error ? 'err' : 'ok');
}

export async function openSaveToPlaylist(v) {
  if (!state.me) return toast('سجّل دخول الأول', 'err');
  const { data: lists } = await supabase.from('playlists').select('*').eq('owner', state.me.id).order('created_at');
  const close = openModal(`<h2>حفظ في قائمة</h2><p class="sub">اختار قائمة أو اعمل واحدة جديدة</p>
    <div id="plList" style="display:flex;flex-direction:column;gap:8px">
      ${(lists || []).map(p => `<label class="row" style="justify-content:space-between;background:var(--surface-2);padding:11px 14px;border-radius:12px">
        <span class="row" style="gap:9px">${icon(p.kind === 'watch_later' ? 'clock' : p.kind === 'liked' ? 'like' : p.kind === 'saved' ? 'save' : 'playlist')} ${esc(p.title)}</span>
        <input type="checkbox" data-pl="${p.id}" style="width:18px;height:18px;accent-color:#7c5cff">
      </label>`).join('')}
    </div>
    <div class="field" style="margin-top:14px"><label>قائمة جديدة</label>
      <div class="row"><input class="input" id="newPl" placeholder="اسم القائمة"><button class="btn btn-sm" id="addPl">إضافة</button></div>
    </div>
    <div class="modal-actions"><button class="btn btn-primary" id="savePl">حفظ</button><button class="btn" data-close>إلغاء</button></div>`, {
    onMount(m, c) {
      m.querySelector('#addPl').onclick = async () => {
        const t = m.querySelector('#newPl').value.trim();
        if (!t) return;
        const { data } = await supabase.from('playlists').insert({ owner: state.me.id, title: t }).select().single();
        if (data) { m.querySelector('#newPl').value = ''; toast('تم إنشاء القائمة', 'ok'); c(); openSaveToPlaylist(v); }
      };
      m.querySelector('#savePl').onclick = async () => {
        const ids = [...m.querySelectorAll('[data-pl]:checked')].map(i => i.dataset.pl);
        if (!ids.length) return c();
        await supabase.from('playlist_items').upsert(ids.map(id => ({ playlist_id: id, video_id: v.id })), { onConflict: 'playlist_id,video_id' });
        toast('تم الحفظ', 'ok'); c();
      };
    }
  });
}

export async function deleteVideoFlow(v) {
  const ok = await confirmDialog('حذف الفيديو', `هيتحذف "${v.title}" نهائيًا مع التعليقات والإعجابات.`, 'حذف', true);
  if (!ok) return;
  const paths = [v.storage_path, v.thumbnail_path].filter(Boolean);
  await supabase.from('videos').delete().eq('id', v.id);
  if (paths.length) {
    await supabase.storage.from('videos').remove(paths.filter(p => v.storage_path === p));
    await supabase.storage.from('media').remove(paths.filter(p => v.thumbnail_path === p));
  }
  toast('تم حذف الفيديو', 'ok');
  if (location.hash.includes(v.id)) location.hash = '#/studio'; else location.reload();
}

// ---------- home ----------
export async function renderHome(root) {
  const chip0 = state.chips || 'egyptian';
  root.innerHTML = `
    <div class="chip-row">${CATEGORIES.map(c => `<button class="chip ${chip0 === c.id ? 'active' : ''}" data-cat="${c.id}">${icon(c.icon)} ${c.label}</button>`).join('')}</div>
    ${adSlot(adsCfg(), 'home_top', { className: 'ad-wide' })}
    <div class="grid" id="feedGrid">${skeletonGrid(8)}</div>
    <div id="feedEnd" style="height:40px"></div>`;

  const grid = root.querySelector('#feedGrid');
  const rowsById = new Map();
  let offset = 0, loading = false, done = false;

  root.querySelectorAll('[data-cat]').forEach(b => b.onclick = () => {
    state.chips = b.dataset.cat;
    root.querySelectorAll('[data-cat]').forEach(x => x.classList.toggle('active', x === b));
    grid.innerHTML = skeletonGrid(6); offset = 0; done = false; load();
  });

  async function load() {
    if (loading || done) return;
    loading = true;
    let rows = [];
    const chip = state.chips || 'all';
    if (chip === 'opensource') {
      const { data, error } = await supabase.from('videos')
        .select('*, profiles!videos_owner_fkey(id,username,display_name,avatar_url)')
        .eq('visibility', 'public').eq('is_short', false).contains('tags', ['مختارات'])
        .order('views', { ascending: false }).order('published_at', { ascending: false })
        .range(offset, offset + 11);
      if (error) toast('مشكلة في تحميل المختارات', 'err');
      rows = (data || []).map(r => ({ ...r, channel: r.profiles }));
    } else if (chip === 'all' || chip === 'fresh') {
      // الرئيسية = المحتوى الجديد والأصلي فقط (بدون أرشيف)
      const { data, error } = await supabase.from('videos')
        .select('*, profiles!videos_owner_fkey(id,username,display_name,avatar_url)')
        .eq('visibility', 'public').eq('is_short', false).neq('source', 'archive')
        .order('published_at', { ascending: false })
        .range(offset, offset + 11);
      if (error) { console.warn(error.message); toast('مشكلة في تحميل الفيديوهات', 'err'); }
      rows = (data || []).map(r => ({ ...r, channel: r.profiles }));
      if (chip === 'all' && offset === 0 && rows.length < 6) {
        // لو المحتوى الجديد لسه قليل، نكمّل من الأرشيف بعد أول صف
        const { data: arch } = await supabase.from('videos')
          .select('*, profiles!videos_owner_fkey(id,username,display_name,avatar_url)')
          .eq('visibility', 'public').eq('source', 'archive').eq('is_short', false)
          .order('views', { ascending: false }).limit(6);
        rows = rows.concat((arch || []).map(r => ({ ...r, channel: r.profiles })));
      }
    } else if (chip === 'redsea') {
      const { data } = await supabase.from('videos')
        .select('*, profiles!videos_owner_fkey(id,username,display_name,avatar_url)')
        .eq('visibility', 'public').eq('is_short', false).contains('tags', ['أرشيف البحر الأحمر'])
        .order('published_at', { ascending: false }).range(offset, offset + 11);
      rows = (data || []).map(r => ({ ...r, channel: r.profiles }));
    } else if (chip === 'music_lib') {
      const { data } = await supabase.from('videos')
        .select('*, profiles!videos_owner_fkey(id,username,display_name,avatar_url)')
        .eq('visibility', 'public').contains('tags', ['موسيقى'])
        .order('published_at', { ascending: false }).range(offset, offset + 11);
      rows = (data || []).map(r => ({ ...r, channel: r.profiles }));
    } else if (chip === 'egyptian') {
      const { data } = await supabase.from('videos')
        .select('*, profiles!videos_owner_fkey(id,username,display_name,avatar_url)')
        .eq('visibility', 'public').eq('is_short', false).contains('tags', ['مصري'])
        .order('published_at', { ascending: false }).range(offset, offset + 11);
      rows = (data || []).map(r => ({ ...r, channel: r.profiles }));
    } else {
      const { data } = await supabase.from('videos')
        .select('*').eq('visibility', 'public').eq('category', chip).eq('is_short', false)
        .order('published_at', { ascending: false }).range(offset, offset + 11);
      rows = data || [];
    }
    rows = await hydrateChannels(rows);
    rows.forEach(r => rowsById.set(r.id, r));
    if (!rows.length) {
      if (offset === 0) grid.innerHTML = emptyState('مفيش فيديوهات لسه', 'ابدأ برفع أول فيديو على مشهد', 'رفع فيديو', '#/upload');
      done = true; loading = false; return;
    }
    if (offset === 0) grid.innerHTML = '';
    grid.insertAdjacentHTML('beforeend', rows.map(v => videoCard(v)).join(''));
    if (offset === 0) {
      const adCell = adSlot(adsCfg(), 'home_infeed', { className: 'ad-cell' });
      if (adCell) {
        const cards = grid.querySelectorAll('.vcard');
        const anchor = cards[Math.min(7, cards.length - 1)];
        if (anchor) anchor.insertAdjacentHTML('afterend', adCell);
      }
    }
    attachVideoMenus(grid, rowsById);
    offset += rows.length;
    if (rows.length < 12) done = true;
    loading = false;
  }

  const onScroll = () => {
    if (window.innerHeight + window.scrollY > document.body.offsetHeight - 900) load();
  };
  window.addEventListener('scroll', onScroll, { passive: true });
  await load();
  return () => window.removeEventListener('scroll', onScroll);
}

export function emptyState(title, text, btn, href, iconName = 'film') {
  return `<div class="empty" style="grid-column:1/-1">
    ${icon(iconName)}
    <h3>${esc(title)}</h3>
    <p>${esc(text || '')}</p>
    ${btn ? `<a class="btn btn-primary" href="${href}" style="margin-top:12px">${esc(btn)}</a>` : ''}
  </div>`;
}

// ---------- search ----------
export async function renderSearch(root, params) {
  const q = params.get('q') || '';
  const sort = params.get('sort') || 'relevance';
  const dur = params.get('dur') || 'any';
  const period = params.get('period') || 'any';
  root.innerHTML = `
    <div class="row spread row-wrap" style="margin-bottom:14px">
      <h1 class="h1" style="margin:0">${q ? 'نتايج البحث عن: ' + esc(q) : 'استكشف'}</h1>
      <button class="btn btn-sm" id="filtersBtn">${icon('sliders')} فلاتر</button>
    </div>
    <div class="row row-wrap" style="gap:8px;margin-bottom:16px">
      ${[['relevance', 'الأكثر صلة'], ['date', 'الأحدث'], ['views', 'الأكثر مشاهدة']].map(([k, l]) =>
        `<a class="chip ${sort === k ? 'active' : ''}" href="#/search?q=${encodeURIComponent(q)}&sort=${k}&dur=${dur}&period=${period}">${l}</a>`).join('')}
      ${dur !== 'any' || period !== 'any' ? `<span class="chip active">فلاتر مفعّلة</span>` : ''}
    </div>
    <div class="grid" id="searchGrid">${skeletonGrid(6)}</div>`;

  root.querySelector('#filtersBtn').onclick = () => {
    openModal(`<h2>فلاتر البحث</h2><p class="sub">ضيّق النتايج بالمدة وتاريخ النشر</p>
      <div class="field"><label>المدة</label>
        <select class="input" id="fdur">${[['any', 'أي مدة'], ['short', 'أقل من 4 دقايق'], ['medium', '4 – 20 دقيقة'], ['long', 'أكثر من 20 دقيقة']].map(([k, l]) => `<option value="${k}" ${dur === k ? 'selected' : ''}>${l}</option>`).join('')}</select>
      </div>
      <div class="field"><label>تاريخ النشر</label>
        <select class="input" id="fperiod">${[['any', 'أي وقت'], ['day', 'آخر 24 ساعة'], ['week', 'آخر أسبوع'], ['month', 'آخر شهر'], ['year', 'آخر سنة']].map(([k, l]) => `<option value="${k}" ${period === k ? 'selected' : ''}>${l}</option>`).join('')}</select>
      </div>
      <div class="modal-actions"><button class="btn btn-primary" id="apply">تطبيق</button><button class="btn" data-close>إلغاء</button></div>`, {
      onMount(m, c) {
        m.querySelector('#apply').onclick = () => {
          const d = m.querySelector('#fdur').value, p = m.querySelector('#fperiod').value;
          c(); location.hash = `#/search?q=${encodeURIComponent(q)}&sort=${sort}&dur=${d}&period=${p}`;
        };
      }
    });
  };

  const grid = root.querySelector('#searchGrid');
  const docs = await loadPool();
  let text = q || '';
  if (sort === 'date') text += ' الأحدث';
  if (sort === 'views') text += ' الأكثر مشاهدة';
  if (dur === 'short') text += ' أقل من دقيقة';
  if (dur === 'long') text += ' فيديو طويل';
  let ranked = rankDocs(docs, text).results;
  if (period !== 'any') {
    const days = { day: 1, week: 7, month: 30, year: 365 }[period] || 3650;
    ranked = ranked.filter(r => (Date.now() - new Date(r.published_at).getTime()) < days * 86400000);
  }
  let rows = ranked.map(r => ({ ...r, channel: { display_name: r.channel_name, username: r.channel_username, id: r.owner } }));
  if (!rows.length) { grid.innerHTML = emptyState('مفيش نتايج', 'جرّب كلمات تانية أو فلتر مختلف — البحث بيفهم العربي والمرادفات', null, null, 'search'); return; }
  const map = new Map(rows.map(r => [r.id, r]));
  grid.innerHTML = rows.map(v => videoCard(v)).join('');
  attachVideoMenus(grid, map);
}

// ---------- channel ----------
export async function renderChannel(root, params) {
  const handle = decodeURIComponent(params.get('handle') || '');
  const tab = params.get('tab') || 'videos';
  const { data: ch, error } = await supabase.from('profiles').select('*').eq('username', handle).maybeSingle();
  if (!ch) { root.innerHTML = emptyState('القناة مش موجودة', 'يمكن الرابط قديم أو القناة اتحذفت'); return; }

  const { data: stats } = await supabase.rpc('channel_stats', { p_channel: ch.id });
  const st = (stats && stats[0]) || { videos: 0, views: 0, subscribers: 0, joined: ch.created_at };
  let isSub = false;
  if (state.me) {
    const { data: s } = await supabase.from('subscriptions').select('*').eq('channel_id', ch.id).eq('subscriber_id', state.me.id).maybeSingle();
    isSub = !!s;
  }
  const mine = state.me?.id === ch.id;
  const banner = ch.banner_url ? `<img src="${esc(ch.banner_url)}" alt="">` : '';

  root.innerHTML = `
    <div class="channel-banner">${banner}</div>
    <div class="channel-head">
      ${avatarHtml(ch, 112)}
      <div class="channel-info">
        <h1 class="channel-name">${esc(ch.display_name)}</h1>
        <div class="channel-handle">@${esc(ch.username)}</div>
        <div class="channel-stats">
          <span>${fmtNum(st.subscribers)} مشترك</span>
          <span>${fmtNum(st.videos)} فيديو</span>
          <span>${fmtNum(st.views)} مشاهدة</span>
          <span>انضم ${fmtDate(st.joined)}</span>
        </div>
        ${ch.bio ? `<div class="channel-bio">${esc(ch.bio)}</div>` : ''}
        ${(ch.links || []).length ? `<div class="row row-wrap" style="margin-top:10px;gap:8px">${ch.links.map(l => `<a class="chip" href="${esc(l.url)}" target="_blank" rel="noopener">${icon('link')} ${esc(l.label || l.url)}</a>`).join('')}</div>` : ''}
      </div>
      <div class="row" style="gap:8px;padding-bottom:8px">
        ${mine ? `<a class="btn" href="#/studio">${icon('chart')} استوديو</a><a class="btn" href="#/settings">${icon('settings')} تعديل</a>`
        : `<button class="btn-sub ${isSub ? 'subscribed' : ''}" id="subBtn">${isSub ? 'مشترك ✓' : 'اشترك'}</button>
           <button class="icon-btn" id="shareCh" aria-label="مشاركة">${icon('share')}</button>`}
      </div>
    </div>
    <div class="tabs">
      ${[['videos', 'فيديوهات'], ['shorts', 'شورتس'], ['playlists', 'قوائم'], ['about', 'حول']].map(([k, l]) =>
        `<a class="tab ${tab === k ? 'active' : ''}" href="#/c/${encodeURIComponent(ch.username)}?tab=${k}">${l}</a>`).join('')}
    </div>
    <div id="chanBody"></div>`;

  root.querySelector('#subBtn')?.addEventListener('click', async () => {
    if (!state.me) return toast('سجّل دخول الأول', 'err');
    if (isSub) {
      await supabase.from('subscriptions').delete().eq('channel_id', ch.id).eq('subscriber_id', state.me.id);
      isSub = false;
    } else {
      await supabase.from('subscriptions').insert({ channel_id: ch.id, subscriber_id: state.me.id });
      isSub = true;
    }
    const b = root.querySelector('#subBtn');
    b.classList.toggle('subscribed', isSub);
    b.textContent = isSub ? 'مشترك ✓' : 'اشترك';
    toast(isSub ? 'تم الاشتراك' : 'تم إلغاء الاشتراك', 'ok');
  });
  root.querySelector('#shareCh')?.addEventListener('click', () => copyText(location.origin + location.pathname + '#/c/' + ch.username).then(ok => toast(ok ? 'تم نسخ رابط القناة' : 'مش قادر أنسخ', ok ? 'ok' : 'err')));

  const body = root.querySelector('#chanBody');
  if (tab === 'about') {
    body.innerHTML = `<div class="card" style="max-width:720px">
      <h3 style="margin-top:0">عن القناة</h3>
      <p class="muted" style="white-space:pre-wrap">${esc(ch.bio || 'مفيش وصف لسه.')}</p>
      <div class="divider"></div>
      <div class="row row-wrap" style="gap:22px" class="muted">
        <div><div class="muted small">المشتركون</div><b>${fmtNum(st.subscribers)}</b></div>
        <div><div class="muted small">الفيديوهات</div><b>${fmtNum(st.videos)}</b></div>
        <div><div class="muted small">المشاهدات</div><b>${fmtNum(st.views)}</b></div>
        <div><div class="muted small">تاريخ الانضمام</div><b>${fmtDate(st.joined)}</b></div>
      </div>
    </div>`;
    return;
  }
  if (tab === 'playlists') {
    const { data: pls } = await supabase.from('playlists').select('*, playlist_items(count)').eq('owner', ch.id).eq('visibility', 'public');
    body.innerHTML = (pls && pls.length)
      ? `<div class="grid compact">${pls.map(p => `<a class="vcard" href="#/playlist/${p.id}">
          <div class="vthumb" style="display:grid;place-items:center;background:var(--surface-2)">${icon('playlist')}</div>
          <div class="vtitle">${esc(p.title)}</div><div class="vsub">${p.playlist_items?.[0]?.count || 0} فيديو</div></a>`).join('')}</div>`
      : emptyState('مفيش قوائم عامة', 'القوائم الخاصة مش بتظهر للناس');
    return;
  }

  const isShorts = tab === 'shorts';
  const { data: vids } = await supabase.from('videos').select('*')
    .eq('owner', ch.id).eq('visibility', 'public').eq('is_short', isShorts).eq('hidden', false)
    .order('published_at', { ascending: false }).limit(60);
  let rows = await hydrateChannels(vids || []);
  rows.forEach(r => { r.channel = ch; });
  body.innerHTML = rows.length
    ? `<div class="grid ${isShorts ? 'compact' : ''}">${rows.map(v => videoCard(v, { showPrivacy: mine })).join('')}</div>`
    : emptyState(isShorts ? 'مفيش شورتس' : 'مفيش فيديوهات', mine ? 'ارفع أول فيديو على القناة' : 'القناة لسه ما نزلتش حاجة', mine ? 'رفع فيديو' : null, '#/upload');
  attachVideoMenus(body, new Map(rows.map(r => [r.id, r])));
}

// ---------- downloads ----------
export function downloadFileName(v) {
  const base = String(v.title || 'video').replace(/[\\/:*?"<>|]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 90) || 'video';
  const ext = (String(v.storage_path || '').split('.').pop() || 'mp4').toLowerCase();
  return `${base}.${ext}`;
}

export function qualityLabel(v) {
  const h = Number(v.height || 0);
  if (!h) return 'الأصلية';
  return `الأصلية (${h}p)`;
}

export async function downloadVideo(v) {
  if (v.allow_downloads === false) return toast('التحميل مقفول على الفيديو ده', 'err');
  const url = videoUrl(v);
  const name = downloadFileName(v);
  supabase.rpc('record_download', { p_video: v.id, p_session: state.sessionId }).then(() => {});
  toast('بدأ التحميل...', 'ok');
  try {
    const res = await fetch(url);
    if (!res.ok) throw new Error('fetch failed');
    const blob = await res.blob();
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = name;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 30000);
  } catch {
    window.open(url, '_blank');
  }
}

export function openDownloadSheet(v) {
  const h = Number(v.height || 0);
  const size = v.size_bytes ? (v.size_bytes / 1048576).toFixed(1) + ' ميجا' : '';
  openModal(`<h2>تحميل الفيديو</h2><p class="sub">${esc(v.title)}</p>
    <div style="display:flex;flex-direction:column;gap:9px">
      <button class="btn btn-primary" data-q="orig" style="justify-content:space-between">
        <span>${icon('download')} ${esc(qualityLabel(v))}</span><span class="tiny" style="opacity:.85">${esc(size)}</span>
      </button>
      ${h > 720 ? `<div class="card" style="padding:12px 14px"><div class="small" style="font-weight:700">نسخة 720p أخف</div>
        <div class="tiny muted" style="margin-top:4px">ضغط الفيديو محتاج سيرفر معالجة (مش متاح على الخطة المجانية). لو الفيديو كبير، اضغطه من الموبايل قبل الرفع أو ارفع نسخة 720p لوحده.</div></div>` : ''}
      <button class="btn" data-copy>${icon('link')} نسخ رابط الملف</button>
    </div>
    <p class="tiny muted" style="margin-top:14px">التحميل بيستهلك من حد نقل البيانات الشهري (5 جيجا على الخطة المجانية).</p>`, {
    onMount(m, close) {
      m.querySelector('[data-q="orig"]').onclick = () => { close(); downloadVideo(v); };
      m.querySelector('[data-copy]').onclick = async () => {
        const ok = await copyText(videoUrl(v));
        toast(ok ? 'تم نسخ الرابط' : 'مش قادر أنسخ', ok ? 'ok' : 'err');
      };
    }
  });
}

// ---------- watch ----------
export async function renderWatch(root, params) {
  const id = params.get('id');
  root.innerHTML = `<div class="watch"><div class="watch-main"><div class="skel" style="aspect-ratio:16/9;border-radius:18px"></div></div><div class="watch-side"></div></div>`;
  let { data: video } = await supabase.from('videos').select('*, profiles!videos_owner_fkey(id,username,display_name,avatar_url)').eq('id', id).maybeSingle();
  if (video && video.hidden && !state.me?.is_admin) video = null;
  if (!video) {
    root.innerHTML = `<div class="empty">${icon('lock')}<h3>الفيديو مش متاح</h3><p>يمكن اتحذف أو خاص بصاحبه.</p><a class="btn btn-primary" href="#/" style="margin-top:12px">الرئيسية</a></div>`;
    return;
  }
  const ch = video.profiles || {};
  const mine = state.me?.id === video.owner;

  // subscription + like state
  let isSub = false, myLike = 0, inWatchLater = false;
  if (state.me) {
    const [{ data: s }, { data: l }] = await Promise.all([
      supabase.from('subscriptions').select('channel_id').eq('channel_id', video.owner).eq('subscriber_id', state.me.id).maybeSingle(),
      supabase.from('video_likes').select('value').eq('video_id', video.id).eq('user_id', state.me.id).maybeSingle()
    ]);
    isSub = !!s; myLike = l?.value || 0;
    const wl = await getPlaylistByKind('watch_later');
    if (wl) {
      const { data: it } = await supabase.from('playlist_items').select('video_id').eq('playlist_id', wl.id).eq('video_id', video.id).maybeSingle();
      inWatchLater = !!it;
    }
  }
  const { data: cstats } = await supabase.rpc('channel_stats', { p_channel: video.owner });
  const cst = (cstats && cstats[0]) || { subscribers: 0 };

  root.innerHTML = `
  <div class="watch">
    <div class="watch-main">
      <div id="playerMount"></div>
      <h1 class="watch-title">${esc(video.title_ar || video.title)}</h1>
      ${video.title_ar ? `<div class="tiny muted" style="direction:ltr;text-align:right;margin:-4px 0 10px">${esc(video.title)}</div>` : ''}
      <div class="watch-meta">
        <div class="row" style="gap:8px">
          <a href="#/c/${esc(ch.username || '')}">${avatarHtml(ch, 42)}</a>
          <div>
            <a class="cname" href="#/c/${esc(ch.username || '')}">${esc(ch.display_name || 'قناة')}</a>
            <div class="csubs">${fmtNum(cst.subscribers)} مشترك</div>
          </div>
          ${mine ? `<a class="btn btn-sm" href="#/studio?edit=${video.id}" style="margin-inline-start:8px">${icon('edit')} تعديل</a>`
        : `<button class="btn-sub ${isSub ? 'subscribed' : ''}" id="subBtn" style="margin-inline-start:10px">${isSub ? 'مشترك ✓' : 'اشترك'}</button>`}
        </div>
        <div class="watch-actions">
          <div class="like-split">
            <button class="pill ${myLike === 1 ? 'like-on' : ''}" id="likeBtn">${icon('like')} <span id="likeCount">${fmtNum(video.likes)}</span></button>
            <div class="sep"></div>
            <button class="pill ${myLike === -1 ? 'on' : ''}" id="dislikeBtn">${icon('dislike')}</button>
          </div>
          <button class="pill" id="shareBtn">${icon('share')} مشاركة</button>
          <button class="pill ${inWatchLater ? 'on' : ''}" id="saveBtn">${icon('save')} حفظ</button>
          ${!isYoutube(video) && offlineSource(video) ? `<button class="pill" id="offDlBtn">${icon('download')} <span>تنزيل للمشاهدة أوفلاين</span></button>`
            : isYoutube(video) ? `<button class="pill" id="offDlBtn" disabled title="الفيديوهات المتضمنة من يوتيوب مش بتتقدر تتنزّل أوفلاين">${icon('download')} <span>تنزيل مش متاح</span></button>` : ''}
          ${state.me?.is_admin ? `<button class="pill" id="hideBtn">${icon('lock')} ${video.hidden ? 'إظهار' : 'إخفاء'}</button>` : ''}
          <button class="pill" id="moreBtn">${icon('more')}</button>
        </div>
      </div>

      <div class="desc-box collapsed" id="descBox">
        <div style="font-weight:800;margin-bottom:6px">${fmtViews(video.views)} • ${timeAgo(video.published_at)}${video.visibility !== 'public' ? ` • ${video.visibility === 'unlisted' ? 'غير مدرج' : 'خاص'}` : ''}</div>
        <div style="white-space:pre-wrap">${esc(video.description || 'مفيش وصف.')}</div>
        ${video.open_source ? `<div class="card" style="margin-top:12px;padding:12px 14px;background:var(--surface)">
          <div class="small" style="font-weight:800">${icon('globe')} رخصة مفتوحة — راجع المصدر</div>
          <div class="tiny muted" style="margin-top:6px;line-height:1.9">
            الرخصة المعلنة: ${esc(video.license || 'غير مذكورة')}${video.license_url ? ` (<a href="${esc(video.license_url)}" target="_blank" rel="noopener" style="color:var(--brand-2)">نص الرخصة</a>)` : ''}<br>
            المؤلف/الرافع: ${esc(video.author || 'غير مذكور')}<br>
            ${video.source_url ? `<a href="${esc(video.source_url)}" target="_blank" rel="noopener" style="color:var(--brand-2)">${video.source === 'commons' ? 'صفحة الملف على ويكيميديا كومنز' : 'صفحة العنصر على أرشيف الإنترنت'}</a>` : ''}
          </div>
          <div class="tiny muted" style="margin-top:8px;opacity:.8">${video.source === 'commons' ? 'الرخصة والمؤلف مأخوذين من صفحة الملف على ويكيميديا كومنز. راجع صفحة المصدر قبل أي استخدام تجاري.' : 'الحقوق معلنة من الرافع على أرشيف الإنترنت، وأرشيف الإنترنت نفسه مش بيضمن حالة الحقوق لكل عنصر. راجع صفحة المصدر قبل أي استخدام تجاري.'}</div>
        </div>` : ''}
        ${(video.tags || []).length ? `<div class="desc-tags">${video.tags.map(t => `<a href="#/search?q=${encodeURIComponent(t)}">#${esc(t)}</a>`).join('')}</div>` : ''}
        <div class="more">عرض المزيد</div>
      </div>

      ${adSlot(adsCfg(), 'watch_comments', { className: 'ad-wide' })}
      <div id="commentsSection"></div>
    </div>
    <div class="watch-side" id="relatedBox">${adSlot(adsCfg(), 'watch_side', { className: 'ad-side' })}</div>
  </div>`;

  // تتبع مصدر الزيارة (واتساب/جوجل/…) — منفصل عن عدّاد المشاهدات
  supabase.from('watch_events').insert({
    user_id: state.me?.id || null, anon_session: state.sessionId, video_id: video.id,
    event: 'view', source: 'watch', referrer: referralSource() || null
  }).then(() => {}).catch(() => {});

  loadOgIndex().then(() => {}).catch(() => {});
  const desc = root.querySelector('#descBox');
  desc.onclick = () => { desc.classList.toggle('collapsed'); desc.querySelector('.more').textContent = desc.classList.contains('collapsed') ? 'عرض المزيد' : 'عرض أقل'; };

  // player (offline copy → uploaded file, official YouTube embed, or archive.org player)
  let player = null;
  const offUrl = await offlineUrlFor(video.id).catch(() => null);
  if (offUrl) {
    root.querySelector('#playerMount').innerHTML = `<div class="player-wrap" style="aspect-ratio:16/9">
      <video id="arcVideo" src="${esc(offUrl)}" controls playsinline preload="metadata" style="width:100%;height:100%;background:#000"></video>
      <span class="off-chip">منزّل • بيشتغل أوفلاين</span>
    </div>`;
    const v = root.querySelector('#arcVideo');
    v.addEventListener('playing', () => { supabase.rpc('record_view', { p_video: video.id, p_session: state.sessionId, p_source: 'watch' }).then(() => {}); }, { once: true });
  } else if (video.source === 'commons' && video.embed_file) {
    root.querySelector('#playerMount').innerHTML = `<div class="player-wrap" style="aspect-ratio:16/9">
      <video id="arcVideo" src="${esc(video.embed_file)}" poster="${esc(video.thumbnail_path || '')}" controls playsinline preload="metadata" style="width:100%;height:100%;background:#000"></video>
    </div>`;
    const v = root.querySelector('#arcVideo');
    if (v) v.addEventListener('playing', () => { supabase.rpc('record_view', { p_video: video.id, p_session: state.sessionId, p_source: 'watch' }).then(() => {}); }, { once: true });
  } else if (isAudio(video)) {
    const poster = thumbUrl(video);
    const src = archiveStreamUrl(video);
    root.querySelector('#playerMount').innerHTML = `<div class="player-wrap audio-wrap" style="aspect-ratio:16/9">
      ${poster ? `<img class="audio-art" src="${esc(poster)}" alt="">` : ''}
      <div class="audio-meta">
        <div class="audio-title">${esc(video.title)}</div>
        <div class="audio-sub">${esc(video.author || '')}</div>
      </div>
      <audio id="arcVideo" src="${esc(src || '')}" controls preload="metadata" style="width:100%"></audio>
    </div>`;
    const au = root.querySelector('#arcVideo');
    if (au) au.addEventListener('playing', () => { supabase.rpc('record_view', { p_video: video.id, p_session: state.sessionId, p_source: 'watch' }).then(() => {}); }, { once: true });
  } else if (isArchive(video)) {
    const poster = thumbUrl(video);
    const src = archiveStreamUrl(video);
    const details = esc(video.source_url || ('https://archive.org/details/' + video.archive_id));
    if (src) {
      root.querySelector('#playerMount').innerHTML = `<div class="player-wrap" style="aspect-ratio:16/9">
        <video id="arcVideo" src="${esc(src)}" poster="${esc(poster || '')}" controls playsinline preload="metadata"
          style="width:100%;height:100%;background:#000"></video>
        <div class="emb-loading" id="embLoad"><div class="spinner"></div></div>
        <div class="emb-fallback" id="embFail" hidden>
          <p>الفيديو مش راضي يشتغل هنا.</p>
          <a href="${details}" target="_blank" rel="noopener">افتح الفيديو على أرشيف الإنترنت</a>
        </div>
      </div>`;
      const v = root.querySelector('#arcVideo');
      const load = root.querySelector('#embLoad');
      const fail = root.querySelector('#embFail');
      const ok = () => { if (load) load.style.display = 'none'; };
      v.addEventListener('loadeddata', ok);
      v.addEventListener('canplay', ok);
      v.addEventListener('playing', () => { ok(); supabase.rpc('record_view', { p_video: video.id, p_session: state.sessionId, p_source: 'watch' }).then(() => {}); });
      v.addEventListener('error', () => { if (load) load.style.display = 'none'; if (fail) fail.hidden = false; });
      setTimeout(() => { if (v.readyState >= 1) ok(); }, 8000);
    } else {
      const base = archiveEmbedUrl(video);
      root.querySelector('#playerMount').innerHTML = `<div class="player-wrap" style="aspect-ratio:16/9">
        <div class="emb-loading" id="embLoad"><div class="spinner"></div></div>
        <iframe id="embFrame" src="${base}" title="${esc(video.title)}" style="width:100%;height:100%;border:0"
          allow="autoplay; fullscreen" allowfullscreen></iframe>
        <div class="emb-poster" id="embPoster">
          ${poster ? `<img src="${esc(poster)}" alt="">` : ''}
          <button class="emb-play" aria-label="تشغيل">${icon('play')}</button>
          <div class="emb-note">لو المشغل مش اشتغل، <a href="${details}" target="_blank" rel="noopener">افتح الفيديو على أرشيف الإنترنت</a></div>
        </div>
      </div>`;
      const frame = root.querySelector('#embFrame');
      const load = root.querySelector('#embLoad');
      const posterEl = root.querySelector('#embPoster');
      const hideLoad = () => { if (load) load.style.display = 'none'; };
      frame.addEventListener('load', hideLoad);
      setTimeout(hideLoad, 6000);
      posterEl.onclick = () => {
        posterEl.remove();
        if (load) load.style.display = 'grid';
        frame.src = base + (base.includes('?') ? '&' : '?') + 'autoplay=1';
        setTimeout(hideLoad, 6000);
        supabase.rpc('record_view', { p_video: video.id, p_session: state.sessionId, p_source: 'watch' }).then(() => {});
      };
    }
  }
  if (isYoutube(video)) {
    root.querySelector('#playerMount').innerHTML = `<div class="player-wrap" style="aspect-ratio:16/9">
      <iframe src="${ytEmbedUrl(video)}" title="${esc(video.title)}" style="width:100%;height:100%;border:0"
        allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share" allowfullscreen loading="lazy"></iframe>
    </div>`;
    supabase.rpc('record_view', { p_video: video.id, p_session: state.sessionId, p_source: 'watch' }).then(() => {});
  }
  if (!offUrl && !isYoutube(video) && !isArchive(video) && video.source !== 'commons' && !isAudio(video)) player = createPlayer(root.querySelector('#playerMount'), {
    video, autoplay: state.me ? (state.me.playback?.autoplay !== false) : true, source: 'watch',
    startAt: 0, showTitle: true,
    onEnded: () => { if (state.me?.playback?.autoplay !== false) { const next = root.querySelector('#relatedBox a.side-card'); if (next) location.hash = next.getAttribute('href'); } }
  });

  // like / dislike
  async function setLike(val) {
    if (!state.me) return toast('سجّل دخول الأول', 'err');
    if (myLike === val) {
      await supabase.from('video_likes').delete().eq('video_id', video.id).eq('user_id', state.me.id);
      myLike = 0;
    } else {
      await supabase.from('video_likes').upsert({ video_id: video.id, user_id: state.me.id, value: val }, { onConflict: 'video_id,user_id' });
      myLike = val;
    }
    const { data: fresh } = await supabase.from('videos').select('likes').eq('id', video.id).maybeSingle();
    root.querySelector('#likeCount').textContent = fmtNum(fresh?.likes ?? video.likes);
    root.querySelector('#likeBtn').classList.toggle('like-on', myLike === 1);
    root.querySelector('#dislikeBtn').classList.toggle('on', myLike === -1);
  }
  root.querySelector('#likeBtn').onclick = () => setLike(1);
  root.querySelector('#dislikeBtn').onclick = () => setLike(-1);

  root.querySelector('#subBtn')?.addEventListener('click', async () => {
    if (!state.me) return toast('سجّل دخول الأول', 'err');
    if (isSub) await supabase.from('subscriptions').delete().eq('channel_id', video.owner).eq('subscriber_id', state.me.id);
    else await supabase.from('subscriptions').insert({ channel_id: video.owner, subscriber_id: state.me.id });
    isSub = !isSub;
    const b = root.querySelector('#subBtn');
    b.classList.toggle('subscribed', isSub); b.textContent = isSub ? 'مشترك ✓' : 'اشترك';
    toast(isSub ? 'تم الاشتراك في ' + (ch.display_name || 'القناة') : 'تم إلغاء الاشتراك', 'ok');
  });

  root.querySelector('#shareBtn').onclick = () => {
    const url = videoShareUrl(video);
    openShareSheet({ url, title: video.title, videoId: video.id });
  };
  root.querySelector('#saveBtn').onclick = async () => {
    if (!state.me) return toast('سجّل دخول الأول', 'err');
    await addToPlaylistKind('watch_later', video.id);
    root.querySelector('#saveBtn').classList.add('on');
  };
  root.querySelector('#dlBtn')?.addEventListener('click', () => openDownloadSheet(video));
  const offBtn = root.querySelector('#offDlBtn');
  if (offBtn && !offBtn.disabled) {
    const label = offBtn.querySelector('span');
    offBtn.onclick = async () => {
      if (offBtn.dataset.busy) return;
      offBtn.dataset.busy = '1'; offBtn.disabled = true;
      const original = label.textContent;
      try {
        const { size } = await offlineDownload(video, (got, total) => {
          label.textContent = total
            ? `بيتنزّل ${Math.min(100, Math.round(got / total * 100))}% • ${offFmtBytes(got)}`
            : `بيتنزّل ${offFmtBytes(got)}`;
        });
        label.textContent = `اتنزّل • ${offFmtBytes(size)}`;
        toast('الفيديو بقى متاح أوفلاين — تلاقيه في مكتبتك ← المنزّل', 'ok');
        const pv = root.querySelector('#playerMount video');
        if (pv) {
          const bUrl = await offlineUrlFor(video.id);
          if (bUrl) { pv.src = bUrl; pv.load(); }
          if (!root.querySelector('.off-chip')) {
            const chip = document.createElement('span');
            chip.className = 'off-chip'; chip.textContent = 'منزّل • بيشتغل أوفلاين';
            root.querySelector('#playerMount .player-wrap')?.appendChild(chip);
          }
        }
      } catch (e) {
        label.textContent = 'التنزيل أوفلاين مش متاح';
        offBtn.disabled = true;
        offBtn.title = 'المصدر مش بيسمح بالتنزيل من المتصفح — المشاهدة أونلاين شغالة عادي';
        toast('المصدر مش بيسمح بالتنزيل أوفلاين للفيديو ده — المشاهدة أونلاين شغالة عادي', 'err');
      } finally { delete offBtn.dataset.busy; }
    };
  }

  const hideBtn = root.querySelector('#hideBtn');
  if (hideBtn) hideBtn.onclick = async () => {
    await toggleHidden(video);
    hideBtn.innerHTML = `${icon('lock')} ${video.hidden ? 'إظهار' : 'إخفاء'}`;
    if (video.hidden) location.hash = '#/';
  };
  root.querySelector('#moreBtn').onclick = e => dropdownMenu(e.currentTarget, [
    { icon: 'clock', label: 'مشاهدة لاحقًا', onClick: () => addToPlaylistKind('watch_later', video.id) },
    { icon: 'save', label: 'حفظ في قائمة', onClick: () => openSaveToPlaylist(video) },
    ...(video.allow_downloads !== false && !isYoutube(video) && !isArchive(video) ? [{ icon: 'download', label: 'تحميل الفيديو', onClick: () => openDownloadSheet(video) }] : []),
    ...(mine ? [{ sep: true }, { icon: 'edit', label: 'تعديل', onClick: () => location.hash = '#/studio?edit=' + video.id }, { icon: 'trash', label: 'حذف', onClick: () => deleteVideoFlow(video) }] : [])
  ]);

  // related
  let relRows = [];
  if ((video.tags || []).includes('مصري')) {
    // لفيديو مصري: الاقتراحات مصرية بس
    const { data: eg } = await supabase.from('videos')
      .select('*, profiles!videos_owner_fkey(id,username,display_name,avatar_url)')
      .eq('visibility', 'public').eq('hidden', false).contains('tags', ['مصري'])
      .neq('id', video.id).order('views', { ascending: false }).limit(14);
    relRows = (eg || []).map(r => ({ ...r, channel: r.profiles }));
  }
  if (!relRows.length) {
    const { data: rel } = await supabase.rpc('related_for', { p_video: video.id, p_limit: 14 });
    relRows = await hydrateChannels(rel || []);
  }
  relRows.forEach(r => { if (r.owner === ch.id) r.channel = ch; });
  const relBox = root.querySelector('#relatedBox');
  relBox.innerHTML = relRows.length ? relRows.map(sideCard).join('') : '<div class="muted small">مفيش اقتراحات لسه.</div>';

  // comments
  renderComments(root.querySelector('#commentsSection'), video, mine);
  return () => player?.destroy();
}

async function renderComments(mount, video, isOwner) {
  mount.innerHTML = `<div class="comments-head"><h3 style="margin:0;font-size:17px;font-weight:800">التعليقات <span id="cCount">${video.comments_count || 0}</span></h3></div>
    <div id="cForm"></div><div id="cList"><div class="skel" style="height:60px;border-radius:12px"></div></div>`;

  const formBox = mount.querySelector('#cForm');
  if (video.allow_comments) {
    formBox.innerHTML = `<div class="comment-form">
      ${state.me ? avatarHtml(state.me, 38) : ''}
      <div style="flex:1">
        <textarea id="cInput" rows="1" placeholder="${state.me ? 'اكتب تعليق...' : 'سجّل دخول عشان تعلّق'}" ${state.me ? '' : 'disabled'}></textarea>
        <div class="row" style="justify-content:flex-start;gap:8px;margin-top:8px" id="cActions" hidden>
          <button class="btn btn-sm btn-primary" id="cSend">تعليق</button>
          <button class="btn btn-sm" id="cCancel">إلغاء</button>
        </div>
      </div>
    </div>`;
    const input = formBox.querySelector('#cInput');
    const acts = formBox.querySelector('#cActions');
    input?.addEventListener('focus', () => acts.hidden = false);
    input?.addEventListener('input', () => { input.style.height = 'auto'; input.style.height = input.scrollHeight + 'px'; });
    formBox.querySelector('#cCancel').onclick = () => { input.value = ''; acts.hidden = true; input.style.height = 'auto'; };
    formBox.querySelector('#cSend').onclick = async () => {
      const body = input.value.trim();
      if (!body) return;
      const mod = moderateComment(body);
      const { error } = await supabase.from('comments').insert({ video_id: video.id, user_id: state.me.id, body });
      if (error) return toast('مش قادر أضيف التعليق', 'err');
      toast(mod.flagged ? 'التعليق اتحوّل للمراجعة التلقائية' : 'تم إضافة التعليق', mod.flagged ? '' : 'ok');
      input.value = ''; acts.hidden = true; input.style.height = 'auto';
      loadComments();
    };
  } else {
    formBox.innerHTML = `<div class="muted small" style="margin-bottom:16px">التعليقات مقفولة على الفيديو ده.</div>`;
  }

  async function loadComments() {
    const list = mount.querySelector('#cList');
    const { data, error } = await supabase.from('comments')
      .select('*, profiles!comments_user_id_fkey(id,username,display_name,avatar_url)')
      .eq('video_id', video.id).order('created_at', { ascending: false }).limit(300);
    if (error) { list.innerHTML = `<div class="muted small">${esc(error.message)}</div>`; return; }
    const rows = data || [];
    mount.querySelector('#cCount').textContent = rows.filter(r => r.status === 'published').length;
    const parents = rows.filter(r => !r.parent_id);
    const byParent = new Map();
    rows.filter(r => r.parent_id).forEach(r => { if (!byParent.has(r.parent_id)) byParent.set(r.parent_id, []); byParent.get(r.parent_id).push(r); });

    const item = (c, depth = 0) => {
      const p = c.profiles || {};
      const replies = byParent.get(c.id) || [];
      const canMod = isOwner || state.me?.id === c.user_id;
      return `<div class="comment" data-cid="${c.id}">
        <a href="#/c/${esc(p.username || '')}">${avatarHtml(p, depth ? 30 : 38)}</a>
        <div class="cbody">
          <div class="cmeta"><b>${esc(p.display_name || 'مستخدم')}</b><span>${timeAgo(c.created_at)}</span>
            ${c.status === 'pending' ? '<span class="pending-tag">بانتظار المراجعة</span>' : ''}
            ${c.status === 'hidden' ? '<span class="pending-tag">مخفي</span>' : ''}</div>
          <div class="ctext">${esc(c.body)}</div>
          <div class="cactions">
            ${state.me && video.allow_comments ? `<button data-reply="${c.id}">رد</button>` : ''}
            ${canMod ? `<button data-del="${c.id}">حذف</button>` : ''}
            ${isOwner && c.status !== 'published' ? `<button data-approve="${c.id}">موافقة</button>` : ''}
            ${isOwner && c.status === 'published' ? `<button data-hide="${c.id}">إخفاء</button>` : ''}
            ${isOwner && state.me?.id !== c.user_id ? `<button data-mute="${c.user_id}">كتم المستخدم</button>` : ''}
          </div>
          <div data-replybox="${c.id}"></div>
          ${replies.length ? `<div class="replies">${replies.map(r => item(r, depth + 1)).join('')}</div>` : ''}
        </div>
      </div>`;
    };

    list.innerHTML = parents.length ? parents.map(c => item(c)).join('') : `<div class="muted small">مفيش تعليقات — كن أول واحد يعلّق.</div>`;

    list.querySelectorAll('[data-reply]').forEach(b => b.onclick = () => {
      const box = list.querySelector(`[data-replybox="${b.dataset.reply}"]`);
      if (box.innerHTML) { box.innerHTML = ''; return; }
      box.innerHTML = `<div class="comment-form" style="margin:10px 0 4px">
        <textarea placeholder="اكتب رد..." data-rinput></textarea>
        <button class="btn btn-sm btn-primary" data-rsend>رد</button></div>`;
      const ta = box.querySelector('[data-rinput]');
      ta.focus();
      box.querySelector('[data-rsend]').onclick = async () => {
        const body = ta.value.trim();
        if (!body) return;
        const { error } = await supabase.from('comments').insert({ video_id: video.id, user_id: state.me.id, parent_id: b.dataset.reply, body });
        if (error) return toast('مش قادر أضيف الرد', 'err');
        loadComments();
      };
    });
    list.querySelectorAll('[data-del]').forEach(b => b.onclick = async () => {
      if (!await confirmDialog('حذف تعليق', 'هيتحذف التعليق وكل ردوده.', 'حذف', true)) return;
      await supabase.from('comments').delete().eq('id', b.dataset.del); loadComments();
    });
    list.querySelectorAll('[data-approve]').forEach(b => b.onclick = async () => {
      await supabase.from('comments').update({ status: 'published' }).eq('id', b.dataset.approve); loadComments();
    });
    list.querySelectorAll('[data-hide]').forEach(b => b.onclick = async () => {
      await supabase.from('comments').update({ status: 'hidden' }).eq('id', b.dataset.hide); loadComments();
    });
    list.querySelectorAll('[data-mute]').forEach(b => b.onclick = async () => {
      await supabase.from('comment_bans').upsert({ channel_id: video.owner, user_id: b.dataset.mute });
      toast('تم كتم المستخدم على قناتك', 'ok');
    });
  }
  await loadComments();
}

// ---------- shorts ----------
export async function renderShorts(root, params) {
  const startId = params.get('id');
  const { data } = await supabase.from('videos').select('*, profiles!videos_owner_fkey(id,username,display_name,avatar_url)')
    .eq('visibility', 'public').eq('is_short', true).eq('source', 'upload').eq('hidden', false).order('published_at', { ascending: false }).limit(30);
  let rows = data || [];
  if (!rows.length) {
    root.innerHTML = emptyState('مفيش شورتس لسه', 'ارفع فيديو رأسي أقل من دقيقة وهيظهر هنا', 'رفع شورت', '#/upload', 'bolt');
    return;
  }
  if (startId) {
    const i = rows.findIndex(r => r.id === startId);
    if (i > 0) rows = [...rows.slice(i), ...rows.slice(0, i)];
  }

  document.body.classList.add('shorts-mode');
  root.innerHTML = `<div class="shorts-page"><div class="shorts-feed" id="sfeed">
    ${rows.map((v, i) => {
      const ch = v.profiles || {};
      return `<section class="short-item" data-i="${i}" data-id="${v.id}">
        <video src="${esc(videoUrl(v))}" ${v.thumbnail_path ? `poster="${esc(thumbUrl(v))}"` : ''} loop playsinline preload="${i < 2 ? 'auto' : 'none'}"></video>
        <div class="short-overlay">
          <div class="short-top">
            <button class="short-mute" data-mute aria-label="الصوت">${icon('mute')}</button>
          </div>
          <div class="short-bottom">
            <div class="short-info">
              <a class="sname" href="#/c/${esc(ch.username || '')}">${avatarHtml(ch, 34)} ${esc(ch.display_name || 'قناة')}</a>
              <div class="stitle">${esc(v.title)}</div>
              <div class="tiny" style="opacity:.8;margin-top:6px">${fmtViews(v.views)} • ${timeAgo(v.published_at)}</div>
            </div>
            <div class="short-actions">
              <button class="sa ${v.liked ? 'liked' : ''}" data-like="${v.id}"><span class="sa-btn">${icon('like')}</span><span data-likecount="${v.id}">${fmtNum(v.likes)}</span></button>
              <button class="sa" data-comment="${v.id}"><span class="sa-btn">${icon('comment')}</span><span>${v.comments_count || 0}</span></button>
              <button class="sa" data-share="${v.id}"><span class="sa-btn">${icon('share')}</span><span>مشاركة</span></button>
              <button class="sa" data-offdl="${v.id}"><span class="sa-btn">${icon('download')}</span><span>تنزيل</span></button>
              <a class="sa" href="#/watch/${v.id}"><span class="sa-btn">${icon('film')}</span><span>الفيديو</span></a>
            </div>
          </div>
        </div>
      </section>`;
    }).join('')}
  </div>
  <div class="shorts-nav">
    <button data-nav="up" aria-label="السابق">${icon('up')}</button>
    <button data-nav="down" aria-label="التالي">${icon('down')}</button>
  </div></div>`;

  const feed = root.querySelector('#sfeed');
  const items = [...root.querySelectorAll('.short-item')];
  let muted = true, current = null, watchedAt = 0;

  const observer = new IntersectionObserver(entries => {
    entries.forEach(en => {
      const v = en.target.querySelector('video');
      if (en.isIntersecting && en.intersectionRatio > 0.6) {
        items.forEach(it => { if (it !== en.target) it.querySelector('video').pause(); });
        v.muted = muted;
        v.play().catch(() => {});
        current = en.target.dataset.id;
        watchedAt = Date.now();
        supabase.rpc('record_view', { p_video: current, p_session: state.sessionId, p_source: 'shorts' }).then(() => {});
      } else {
        v.pause();
      }
    });
  }, { root: feed, threshold: [0.25, 0.6, 0.9] });
  items.forEach(it => observer.observe(it));

  root.querySelectorAll('[data-mute]').forEach(b => b.onclick = () => {
    muted = !muted;
    items.forEach(it => it.querySelector('video').muted = muted);
    b.innerHTML = icon(muted ? 'mute' : 'volume');
  });
  root.querySelectorAll('[data-nav]').forEach(b => b.onclick = () => {
    const idx = items.findIndex(it => it.dataset.id === current);
    const next = b.dataset.nav === 'down' ? idx + 1 : idx - 1;
    items[Math.max(0, Math.min(items.length - 1, next))]?.scrollIntoView({ behavior: 'smooth' });
  });
  root.querySelectorAll('[data-like]').forEach(b => b.onclick = async () => {
    if (!state.me) return toast('سجّل دخول الأول', 'err');
    const vid = b.dataset.like;
    const { data: ex } = await supabase.from('video_likes').select('value').eq('video_id', vid).eq('user_id', state.me.id).maybeSingle();
    if (ex?.value === 1) await supabase.from('video_likes').delete().eq('video_id', vid).eq('user_id', state.me.id);
    else await supabase.from('video_likes').upsert({ video_id: vid, user_id: state.me.id, value: 1 }, { onConflict: 'video_id,user_id' });
    b.classList.toggle('liked', ex?.value !== 1);
    const { data: fresh } = await supabase.from('videos').select('likes').eq('id', vid).maybeSingle();
    root.querySelector(`[data-likecount="${vid}"]`).textContent = fmtNum(fresh?.likes || 0);
  });
  root.querySelectorAll('[data-offdl]').forEach(b => b.onclick = async () => {
    const row = rows.find(r => r.id === b.dataset.offdl);
    if (!row) return;
    const lab = b.querySelector('span:last-child');
    if (!offlineSource(row)) { toast(offlineBlockedReason(row), 'err'); return; }
    b.disabled = true;
    try {
      const { size } = await offlineDownload(row, (got, total) => {
        lab.textContent = total ? `${Math.round(got / total * 100)}%` : offFmtBytes(got);
      });
      lab.textContent = 'اتنزّل';
      toast(`اتنزّل أوفلاين • ${offFmtBytes(size)}`, 'ok');
    } catch (e) { toast(e.message || 'التنزيل فشل', 'err'); lab.textContent = 'تنزيل'; }
    b.disabled = false;
  });
  root.querySelectorAll('[data-comment]').forEach(b => b.onclick = () => openShortsComments(b.dataset.comment));
  root.querySelectorAll('[data-share]').forEach(b => b.onclick = () => {
    const row = rows.find(r => r.id === b.dataset.share);
    openShareSheet({ url: videoShareUrl({ id: b.dataset.share }), title: row?.title || '', videoId: b.dataset.share });
  });

  return () => {
    document.body.classList.remove('shorts-mode');
    observer.disconnect();
    items.forEach(it => it.querySelector('video').pause());
  };
}

async function openShortsComments(videoId) {
  const { data: v } = await supabase.from('videos').select('*, profiles!videos_owner_fkey(id,username,display_name,avatar_url)').eq('id', videoId).maybeSingle();
  if (!v) return;
  openModal(`<h2>التعليقات</h2><p class="sub">${esc(v.title)}</p>
    ${state.me ? `<div class="comment-form"><textarea id="scInput" placeholder="اكتب تعليق..." rows="1"></textarea><button class="btn btn-sm btn-primary" id="scSend">تعليق</button></div>`
      : `<p class="muted small">سجّل دخول عشان تعلّق.</p>`}
    <div id="scList"></div>`);
  const list = document.querySelector('#scList');
  async function load() {
    const { data } = await supabase.from('comments').select('*, profiles!comments_user_id_fkey(id,username,display_name,avatar_url)').eq('video_id', videoId).eq('status', 'published').is('parent_id', null).order('created_at', { ascending: false }).limit(50);
    list.innerHTML = (data || []).length ? data.map(c => `<div class="comment"><a href="#/c/${esc(c.profiles?.username || '')}">${avatarHtml(c.profiles, 34)}</a>
      <div class="cbody"><div class="cmeta"><b>${esc(c.profiles?.display_name || 'مستخدم')}</b><span>${timeAgo(c.created_at)}</span></div>
      <div class="ctext">${esc(c.body)}</div></div></div>`).join('') : '<div class="muted small">مفيش تعليقات.</div>';
  }
  await load();
  const send = document.querySelector('#scSend');
  if (send) send.onclick = async () => {
    const body = document.querySelector('#scInput').value.trim();
    if (!body) return;
    await supabase.from('comments').insert({ video_id: videoId, user_id: state.me.id, body });
    document.querySelector('#scInput').value = '';
    load();
  };
}


// ---------- الأكثر مشاهدة ----------
export async function renderTop(root) {
  root.innerHTML = `<h1 class="h1">الأكثر مشاهدة</h1>
    <p class="sub">أكتر الفيديوهات اللي الناس بتتفرج عليها على مشهد</p>
    <div class="grid" id="topGrid">${skeletonGrid(8)}</div>`;
  const grid = root.querySelector('#topGrid');
  const { data } = await supabase.from('videos')
    .select('*, profiles!videos_owner_fkey(id,username,display_name,avatar_url)')
    .eq('visibility', 'public').eq('is_short', false)
    .order('views', { ascending: false }).limit(48);
  const rows = (data || []).map(v => ({ ...v, channel: v.profiles }));
  if (!rows.length) { grid.innerHTML = emptyState('مفيش فيديوهات لسه', 'ابدأ برفع أول فيديو', 'رفع فيديو', '#/upload'); return; }
  grid.innerHTML = rows.map(v => videoCard(v)).join('');
  attachVideoMenus(grid, new Map(rows.map(r => [r.id, r])));
}
