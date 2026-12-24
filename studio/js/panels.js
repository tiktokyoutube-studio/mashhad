// ===== اللوحات: المكتبة (يسار) + الخصائص (يمين) =====
import { S, bus, findClip, duration } from './state.js?v=28';
import { FILTERS, EFFECTS, TRANSITIONS, STICKER_CATS, SHAPES, COLORS, TEXT_ANIMS, loadMusic, filterCSS } from './library.js?v=28';
import { loadFontsList, previewFont, ensureFont } from './fonts.js?v=28';
import {
  addMediaClip, addTextClip, addStickerClip, addShapeClip, addMusicTrack, emitChange,
  setProp, applyFilterPreset, applyTransition, splitAt, duplicateClip, deleteClip, setTime, select, setAspect,
} from './actions.js?v=28';
import { deleteMedia, addFiles } from './media.js?v=28';
import { renderAt } from './render.js?v=28';
import { panelAI } from './ai.js?v=28';
import { openTrackFx } from './fxui.js?v=28';
import { buildFilters, FILTER_FAMILIES, paintFilterThumb } from './filters.js?v=28';
import { esc, icon, fmtShort, toast, clamp, $ } from './util.js?v=28';

const el = (id) => document.getElementById(id);

// ---------- generic controls ----------
function rng(label, val, min, max, step, oninput, fmt = (v) => v) {
  const d = document.createElement('div');
  d.className = 'fld';
  d.innerHTML = `<label>${label}</label><input type="range" min="${min}" max="${max}" step="${step}" value="${val}"><span class="val">${fmt(val)}</span>`;
  const inp = d.querySelector('input'), out = d.querySelector('.val');
  inp.addEventListener('input', () => { const v = parseFloat(inp.value); out.textContent = fmt(v); oninput(v); });
  return d;
}
function colorFld(label, val, oninput) {
  const d = document.createElement('div');
  d.className = 'fld';
  d.innerHTML = `<label>${label}</label><input type="color" value="${val || '#ffffff'}">`;
  d.querySelector('input').addEventListener('input', (e) => oninput(e.target.value));
  return d;
}
function selFld(label, val, opts, onchange) {
  const d = document.createElement('div');
  d.className = 'fld';
  d.innerHTML = `<label>${label}</label><select>${opts.map((o) => `<option value="${esc(o.id)}" ${o.id === val ? 'selected' : ''}>${esc(o.name)}</option>`).join('')}</select>`;
  d.querySelector('select').addEventListener('change', (e) => onchange(e.target.value));
  return d;
}
function txtFld(label, val, oninput, area = false) {
  const d = document.createElement('div');
  d.className = 'fld';
  d.style.alignItems = 'flex-start';
  d.innerHTML = `<label style="padding-top:6px">${label}</label>${area ? `<textarea rows="3" style="resize:vertical">${esc(val)}</textarea>` : `<input type="text" value="${esc(val)}">`}`;
  const inp = d.querySelector('input,textarea');
  inp.addEventListener('input', () => oninput(inp.value));
  return d;
}
function group(title, iconName, ...kids) {
  const g = document.createElement('div');
  g.className = 'prop-group';
  g.innerHTML = `<h4>${icon(iconName)}${title}</h4>`;
  kids.flat().forEach((k) => k && g.appendChild(k));
  return g;
}
function btnRow(items) {
  const d = document.createElement('div');
  d.className = 'row';
  items.forEach(([label, ic, fn, cls]) => {
    const b = document.createElement('button');
    b.className = 'btn sm ' + (cls || '');
    b.innerHTML = (ic ? icon(ic) : '') + label;
    b.onclick = fn;
    d.appendChild(b);
  });
  return d;
}

// ================= LEFT PANEL =================
export function renderPanel() {
  const body = el('panelBody');
  if (!body) return;
  const tab = S.tab;
  body.scrollTop = 0;
  body.classList.toggle('pad0', tab === 'fonts');
  const map = { media: panelMedia, text: panelText, fonts: panelFonts, music: panelMusic, fx: panelFx, stickers: panelStickers, shapes: panelShapes, trans: panelTrans, ai: panelAI };
  (map[tab] || panelMedia)(body);
}

function panelMedia(body) {
  const wrap = document.createElement('div');
  wrap.innerHTML = `
    <div class="drop" id="dropZone">
      ${icon('upload')}
      <b>ارفع فيديو / صورة / صوت</b>
      <span>MP4, WebM, JPG, PNG, MP3, WAV — أو اسحب الملف هنا</span>
    </div>
    <button class="btn primary mt8" id="pickBtn">${icon('plus')} اختيار من الجهاز</button>
    <div class="sec-title mt16">مكتبتي <small>${Object.keys(S.media).length} ملف</small></div>
  `;
  const grid = document.createElement('div');
  grid.className = 'media-grid';
  for (const m of Object.values(S.media).sort((a, b) => (b.added || 0) - (a.added || 0))) {
    const item = document.createElement('div');
    item.className = 'mitem';
    item.innerHTML = `
      ${m.thumb ? `<img src="${m.thumb}" alt="">` : `<div class="mico">${icon(m.kind === 'audio' ? 'music' : m.kind === 'video' ? 'video' : 'image')}</div>`}
      <div class="mname">${esc(m.name)}</div>
      <span class="mdur">${m.dur ? fmtShort(m.dur) : m.kind === 'image' ? 'صورة' : ''}</span>
      <button class="mdel" title="حذف">${icon('trash')}</button>`;
    item.onclick = (e) => {
      if (e.target.closest('.mdel')) { deleteMedia(m.id); return; }
      addMediaClip(m.id);
      toast('اتضاف للتايم لاين');
    };
    grid.appendChild(item);
  }
  wrap.appendChild(grid);
  body.innerHTML = '';
  body.appendChild(wrap);
  el('pickBtn').onclick = () => el('fileInput').click();
  el('dropZone').onclick = () => el('fileInput').click();
}

const TEXT_PRESETS = [
  { name: 'عنوان كبير', style: { size: 0.11, weight: 800, color: '#ffffff', shadow: 1, anim: 'pop' } },
  { name: 'عنوان فرعي', style: { size: 0.06, weight: 600, color: '#e8e8f0', shadow: 1, anim: 'up' } },
  { name: 'كابشن أسفل', style: { size: 0.045, weight: 700, color: '#ffffff', bg: '#000000', bgOpacity: 0.6, y: 0.34, anim: 'fade' } },
  { name: 'سؤال', style: { size: 0.07, weight: 800, color: '#ffd166', stroke: '#000000', strokeW: 3, anim: 'bounce' } },
  { name: 'اسم', style: { size: 0.05, weight: 700, color: '#ffffff', bg: '#7c5cff', bgOpacity: 0.9, y: -0.32, anim: 'slide' } },
  { name: 'اقتباس', style: { size: 0.055, weight: 600, color: '#ffffff', align: 'center', lh: 1.5, anim: 'blur' } },
  { name: 'تحذير', style: { size: 0.06, weight: 800, color: '#ff4d5e', shadow: 1, anim: 'shake' } },
  { name: 'تايتل سينمائي', style: { size: 0.09, weight: 700, color: '#f4f4f7', ls: 2, anim: 'zoom' } },
];

function panelText(body) {
  body.innerHTML = `
    <button class="btn primary" id="addT">${icon('text')} إضافة نص جديد</button>
    <div class="sec-title mt16">قوالب جاهزة</div>`;
  const grid = document.createElement('div');
  grid.className = 'grid2';
  TEXT_PRESETS.forEach((p) => {
    const b = document.createElement('button');
    b.className = 'tile wide';
    b.style.fontFamily = 'Cairo';
    b.textContent = p.name;
    b.onclick = () => {
      const c = addTextClip(p.name === 'كابشن أسفل' ? 'كابشن' : p.name, S.time);
      Object.assign(c.text, {
        size: Math.round(S.proj.h * p.style.size),
        weight: p.style.weight || 700,
        color: p.style.color || '#fff',
        shadow: p.style.shadow ?? 1,
        bg: p.style.bg || '',
        bgOpacity: p.style.bgOpacity ?? 0.55,
        stroke: p.style.stroke || '#000',
        strokeW: p.style.strokeW || 0,
        lh: p.style.lh || 1.25,
        ls: p.style.ls || 0,
        anim: p.style.anim || 'none',
      });
      if (p.style.y != null) c.y = S.proj.h * p.style.y;
      emitChange();
      renderAt(S.time);
    };
    grid.appendChild(b);
  });
  body.appendChild(grid);
  el('addT').onclick = () => { addTextClip('نص جديد', S.time); renderAt(S.time); };
}

let fontFilter = 'all', fontQuery = '';
function panelFonts(body) {
  body.innerHTML = `
    <div class="fsearch">
      <input id="fq" placeholder="ابحث في ${S.fonts.length || ''} خط..." value="${esc(fontQuery)}">
      <div class="chips">
        <button class="chip ${fontFilter === 'all' ? 'on' : ''}" data-f="all">الكل</button>
        <button class="chip ${fontFilter === 'ar' ? 'on' : ''}" data-f="ar">عربي</button>
        <button class="chip ${fontFilter === 'latin' ? 'on' : ''}" data-f="latin">لاتيني</button>
      </div>
    </div>
    <div class="flist" id="flist"></div>`;
  const q = el('fq');
  q.oninput = () => { fontQuery = q.value.trim().toLowerCase(); drawFontList(); };
  body.querySelectorAll('.chip').forEach((c) => {
    c.onclick = () => { fontFilter = c.dataset.f; body.querySelectorAll('.chip').forEach((x) => x.classList.toggle('on', x === c)); drawFontList(); };
  });
  drawFontList();
}

let fontShown = 60;
function drawFontList() {
  const list = el('flist');
  if (!list) return;
  const items = S.fonts.filter(([fam, cat, ar]) => {
    if (fontFilter === 'ar' && !ar) return false;
    if (fontFilter === 'latin' && ar) return false;
    if (fontQuery && !fam.toLowerCase().includes(fontQuery)) return false;
    return true;
  });
  const slice = items.slice(0, fontShown);
  list.innerHTML = '';
  const io = new IntersectionObserver((entries) => {
    entries.forEach((e) => { if (e.isIntersecting) { previewFont(e.target.dataset.fam); io.unobserve(e.target); } });
  }, { root: list.closest('.panel-body'), rootMargin: '120px' });

  slice.forEach(([fam, cat, ar, ws]) => {
    const row = document.createElement('div');
    row.className = 'frow';
    row.dataset.fam = fam;
    row.innerHTML = `<span class="fname" style="font-family:'${fam.replace(/'/g, '')}',sans-serif">${esc(fam)}</span><span class="ftag">${ar ? 'عربي' : (cat || '')}</span>`;
    row.onclick = () => applyFontToSelection(fam, ws);
    list.appendChild(row);
    io.observe(row);
  });
  if (items.length > slice.length) {
    const more = document.createElement('button');
    more.className = 'btn mt8';
    more.textContent = `عرض المزيد (${items.length - slice.length})`;
    more.onclick = () => { fontShown += 80; drawFontList(); };
    list.appendChild(more);
  }
}

function applyFontToSelection(fam, ws = [400, 700]) {
  let f = findClip(S.sel);
  if (!f || f.c.kind !== 'text') {
    const c = addTextClip('نص جديد', S.time);
    f = { c };
  }
  f.c.text.font = fam;
  if (!ws.includes(f.c.text.weight)) f.c.text.weight = ws.includes(400) ? 400 : ws[0] || 400;
  ensureFont(fam, f.c.text.weight);
  emitChange();
  renderAt(S.time);
  renderProps();
  toast('الخط: ' + fam);
}

async function panelMusic(body) {
  const data = await loadMusic();
  const tracks = data.tracks || [];
  const sfx = data.sfx || [];
  body.innerHTML = `
    <div class="sec-title">موسيقى مجانية <small>${tracks.length} مقطع</small></div>
    <div class="hint" style="margin-bottom:8px">كل مقطع مرخّص للاستخدام المجاني، واسم الفنان والرخصة والرابط جوه كل صف.</div>
    <div id="mList"></div>
    <div class="sec-title mt16">مؤثرات صوتية <small>${sfx.length}</small></div>
    <div id="sList"></div>
    <button class="btn mt12" id="upAudio">${icon('upload')} ارفع أغنية من جهازك</button>
    <div class="hint mt8">لو المقطع محمي بحقوق، ارفعه واستخدمه في مشروعك الشخصي على مسؤوليتك.</div>`;
  const mk = (t, isSfx) => {
    const row = document.createElement('div');
    row.className = 'track-row';
    row.innerHTML = `
      <button class="tplay">${icon('play')}</button>
      <div class="tinfo">
        <div class="tt">${esc(t.title)}</div>
        <div class="tm">${esc(t.artist || '')} · ${fmtShort(t.dur || 0)} · ${esc(t.tags || '')}</div>
        <div class="lic">${esc(t.license || '')} ${t.sourceUrl ? `<a href="${esc(t.sourceUrl)}" target="_blank" rel="noopener">المصدر</a>` : ''}</div>
      </div>
      <button class="tadd" title="أضف للتايم لاين">${icon('plus')}</button>`;
    let audio = null;
    row.querySelector('.tplay').onclick = () => {
      if (audio && !audio.paused) { audio.pause(); row.querySelector('.tplay').innerHTML = icon('play'); return; }
      if (!audio) audio = new Audio(t.file);
      audio.play().then(() => { row.querySelector('.tplay').innerHTML = icon('pause'); }).catch(() => toast('مش قادر أشغّل المقطع'));
      audio.onended = () => { row.querySelector('.tplay').innerHTML = icon('play'); };
    };
    row.querySelector('.tadd').onclick = async () => {
      toast('جاري تحميل المقطع...');
      await addMusicTrack(t);
      renderAt(S.time);
    };
    return row;
  };
  const ml = el('mList'), sl = el('sList');
  tracks.forEach((t) => ml.appendChild(mk(t)));
  sfx.forEach((t) => sl.appendChild(mk(t, true)));
  el('upAudio').onclick = () => {
    const inp = document.createElement('input');
    inp.type = 'file'; inp.accept = 'audio/*';
    inp.onchange = async () => {
      const [rec] = await addFiles(inp.files);
      if (rec) { addMediaClip(rec.id, S.time, 'audio'); toast('اتضاف'); }
    };
    inp.click();
  };
}

// ---------- مكتبة الفلاتر: 1000+ فلتر بـvirtualized grid ----------
let fxFam = 'all', fxQuery = '';
function panelFx(body) {
  const all = buildFilters();
  body.innerHTML = `
    <div class="fsearch">
      <input id="fxq" placeholder="ابحث في ${all.length} فلتر..." value="${esc(fxQuery)}">
      <div class="chips" id="fxchips">
        <button class="chip ${fxFam === 'all' ? 'on' : ''}" data-f="all">الكل (${all.length})</button>
        ${FILTER_FAMILIES.map(function (f) { return `<button class="chip ${fxFam === f.id ? 'on' : ''}" data-f="${f.id}">${f.name}</button>`; }).join('')}
      </div>
    </div>
    <div class="vscroll" id="fxscroll"><div class="vspace" id="fxspace"></div></div>`;
  const q = el('fxq');
  q.oninput = function () { fxQuery = q.value.trim().toLowerCase(); drawFilterGrid(); };
  body.querySelectorAll('#fxchips .chip').forEach(function (c) {
    c.onclick = function () {
      fxFam = c.dataset.f;
      body.querySelectorAll('#fxchips .chip').forEach(function (x) { x.classList.toggle('on', x === c); });
      drawFilterGrid();
    };
  });
  drawFilterGrid();
}

function drawFilterGrid() {
  const all = buildFilters();
  const items = all.filter(function (f) {
    if (fxFam !== 'all' && f.fam !== fxFam) return false;
    if (fxQuery) {
      const hay = (f.name + ' ' + f.sub + ' ' + f.tags.join(' ')).toLowerCase();
      if (hay.indexOf(fxQuery) < 0) return false;
    }
    return true;
  });
  const scroll = el('fxscroll'), space = el('fxspace');
  if (!scroll) return;
  let lastStart = -1, lastW = -1;

  function metrics() {
    const w = scroll.clientWidth || 260, GAP = 7;
    const COLS = Math.max(2, Math.min(4, Math.floor((w + GAP) / 104) || 2));
    const CELL = Math.max(64, Math.floor((w - GAP * (COLS - 1)) / COLS));
    return { COLS: COLS, CELL: CELL, ROWH: CELL + GAP };
  }

  function paint() {
    const m = metrics();
    const rows = Math.ceil(items.length / m.COLS);
    if (m.CELL !== lastW) { space.style.height = rows * m.ROWH + 'px'; lastW = m.CELL; lastStart = -1; }
    const startRow = Math.max(0, Math.floor(scroll.scrollTop / m.ROWH) - 1);
    const endRow = Math.min(rows, Math.ceil((scroll.scrollTop + scroll.clientHeight) / m.ROWH) + 1);
    if (startRow === lastStart) return;
    lastStart = startRow;
    space.innerHTML = '';
    for (let r = startRow; r < endRow; r++) {
      for (let c = 0; c < m.COLS; c++) {
        const i = r * m.COLS + c;
        if (i >= items.length) break;
        const f = items[i];
        const t = document.createElement('button');
        t.className = 'tile fx-tile';
        t.style.cssText = 'position:absolute;width:' + m.CELL + 'px;height:' + m.CELL + 'px;left:' + (c * (m.CELL + 7)) + 'px;top:' + (r * m.ROWH) + 'px';
        const cv = document.createElement('canvas');
        cv.width = 96; cv.height = 96;
        paintFilterThumb(cv, f.g);
        t.appendChild(cv);
        const lb = document.createElement('span');
        lb.className = 'tl-name';
        lb.textContent = f.name;
        t.appendChild(lb);
        t.title = f.sub;
        t.onclick = function () { applyLook(f); };
        space.appendChild(t);
      }
    }
  }
  scroll.onscroll = paint;
  if (!scroll._rs) { scroll._rs = true; window.addEventListener('resize', function () { lastStart = -1; paint(); }); }
  paint();
}

export function applyLook(f) {
  const s = findClip(S.sel);
  if (!s) { toast('اختار مقطع الأول'); return; }
  const g = f.g;
  s.c.filter = { brightness: g.b, contrast: g.c, saturate: g.s, hue: g.h, blur: g.bl, grayscale: g.gray, sepia: g.sep, invert: g.inv };
  s.c.look = { id: f.id, name: f.name, g: g };
  if (g.vignette) s.c.effect = 'vignette';
  else if (g.grain) s.c.effect = 'grain';
  emitChange();
  renderAt(S.time);
  renderProps();
  toast('الفلتر: ' + f.name);
}

function drawFilterThumb(cv, f) {
  const ctx = cv.getContext('2d');
  const grd = ctx.createLinearGradient(0, 0, 96, 96);
  grd.addColorStop(0, '#ff9a3c'); grd.addColorStop(0.45, '#ff4d8d'); grd.addColorStop(1, '#3a1d6e');
  ctx.fillStyle = grd; ctx.fillRect(0, 0, 96, 96);
  ctx.fillStyle = 'rgba(255,255,255,.75)';
  ctx.beginPath(); ctx.arc(70, 28, 13, 0, 7); ctx.fill();
  ctx.fillStyle = 'rgba(0,0,0,.35)';
  ctx.beginPath(); ctx.moveTo(0, 96); ctx.lineTo(0, 62); ctx.lineTo(34, 40); ctx.lineTo(62, 66); ctx.lineTo(96, 46); ctx.lineTo(96, 96); ctx.fill();
  ctx.filter = filterCSS(f.f);
  const tmp = document.createElement('canvas'); tmp.width = tmp.height = 96;
  tmp.getContext('2d').drawImage(cv, 0, 0);
  ctx.clearRect(0, 0, 96, 96);
  ctx.drawImage(tmp, 0, 0);
}

function panelStickers(body) {
  body.innerHTML = `<div class="sticker-cat" id="scat"></div><div class="tiles" id="sgrid"></div>`;
  const cats = STICKER_CATS;
  let cur = cats[0];
  const draw = () => {
    const g = el('sgrid');
    g.innerHTML = '';
    cur.list.forEach((gch) => {
      const b = document.createElement('button');
      b.className = 'tile emoji';
      b.textContent = gch;
      b.onclick = () => { addStickerClip(gch, S.time); renderAt(S.time); };
      g.appendChild(b);
    });
  };
  const cat = el('scat');
  cats.forEach((c) => {
    const b = document.createElement('button');
    b.className = 'chip' + (c === cur ? ' on' : '');
    b.textContent = c.name;
    b.onclick = () => { cur = c; cat.querySelectorAll('.chip').forEach((x) => x.classList.toggle('on', x === b)); draw(); };
    cat.appendChild(b);
  });
  draw();
}

function panelShapes(body) {
  body.innerHTML = `<div class="sec-title">أشكال</div><div class="tiles" id="shgrid"></div>`;
  const g = el('shgrid');
  SHAPES.forEach((s) => {
    const b = document.createElement('button');
    b.className = 'tile';
    const cv = document.createElement('canvas');
    cv.width = 90; cv.height = 90;
    const c2 = cv.getContext('2d');
    c2.translate(45, 45);
    shapePath(c2, s.id, 56, 56, 0.14);
    if (s.id === 'ring') { c2.strokeStyle = '#c9bcff'; c2.lineWidth = 7; c2.stroke(); }
    else if (s.id === 'check') { c2.strokeStyle = '#c9bcff'; c2.lineWidth = 8; c2.lineCap = 'round'; c2.stroke(); }
    else { c2.fillStyle = '#c9bcff'; c2.fill(); }
    b.appendChild(cv);
    b.insertAdjacentHTML('beforeend', `<span class="tl-name">${esc(s.name)}</span>`);
    b.onclick = () => { addShapeClip(s.id, S.time); renderAt(S.time); };
    g.appendChild(b);
  });
  body.appendChild(g);
}

function panelTrans(body) {
  body.innerHTML = `<div class="sec-title">انتقالات <small>تتطبق على المقطع المختار</small></div>`;
  const g = document.createElement('div');
  g.className = 'grid2';
  TRANSITIONS.forEach((t) => {
    const b = document.createElement('button');
    b.className = 'tile wide';
    b.textContent = t.name;
    b.onclick = () => {
      const s = findClip(S.sel);
      if (!s) { toast('اختار مقطع الأول'); return; }
      applyTransition(s.c, t.id, 0.6);
      renderAt(S.time);
      toast('الانتقال: ' + t.name);
    };
    g.appendChild(b);
  });
  body.appendChild(g);
  body.appendChild(rng('مدة الانتقال', 0.6, 0.1, 2, 0.1, (v) => {
    const s = findClip(S.sel);
    if (s) { s.c.fadeIn = Math.min(v, s.c.dur / 2); s.c.fadeOut = Math.min(v, s.c.dur / 2); emitChange(); renderAt(S.time); }
  }, (v) => v.toFixed(1) + 'ث'));
}

// ================= RIGHT PROPS =================
export function renderProps() {
  const p = el('props');
  if (!p) return;
  p.innerHTML = '';
  const f = S.sel ? findClip(S.sel) : null;
  if (!f) { renderProjectProps(p); return; }
  const c = f.c;

  p.appendChild(group('المقطع', 'film',
    btnRow([['تقسيم', 'scissors', () => splitAt(S.time)], ['تكرار', 'copy', () => duplicateClip(c.id)], ['حذف', 'trash', () => deleteClip(c.id)]]),
    txtFld('الاسم', c.name, (v) => { c.name = v; emitChange(); }),
    rng('البداية', c.start, 0, Math.max(20, duration() + 5), 0.05, (v) => { c.start = v; emitChange(); }, (v) => v.toFixed(2) + 'ث'),
    rng('المدة', c.dur, 0.2, 120, 0.05, (v) => { c.dur = v; emitChange(); }, (v) => v.toFixed(2) + 'ث'),
  ));

  if (c.kind === 'video' || c.kind === 'image' || c.kind === 'sticker' || c.kind === 'shape') {
    p.appendChild(group('التحويل', 'shapes',
      rng('الحجم', Math.round((c.scale || 1) * 100), 10, 400, 1, (v) => { c.scale = v / 100; emitChange(); }, (v) => v + '%'),
      rng('دوران', c.rot || 0, -180, 180, 1, (v) => { c.rot = v; emitChange(); }, (v) => v + '°'),
      rng('الشفافية', Math.round((c.opacity ?? 1) * 100), 0, 100, 1, (v) => { c.opacity = v / 100; emitChange(); }, (v) => v + '%'),
      rng('أفقي', c.x || 0, -S.proj.w / 2, S.proj.w / 2, 1, (v) => { c.x = v; emitChange(); }, (v) => v),
      rng('رأسي', c.y || 0, -S.proj.h / 2, S.proj.h / 2, 1, (v) => { c.y = v; emitChange(); }, (v) => v),
    ));
  }

  if (c.kind === 'video' || c.kind === 'image') {
    p.appendChild(group('فلاتر', 'filter',
      rng('سطوع', c.filter.brightness ?? 1, 0.3, 2, 0.01, (v) => { c.filter.brightness = v; emitChange(false); renderAt(S.time); }, (v) => Math.round(v * 100) + '%'),
      rng('تباين', c.filter.contrast ?? 1, 0.3, 2, 0.01, (v) => { c.filter.contrast = v; emitChange(false); renderAt(S.time); }, (v) => Math.round(v * 100) + '%'),
      rng('تشبع', c.filter.saturate ?? 1, 0, 2.5, 0.01, (v) => { c.filter.saturate = v; emitChange(false); renderAt(S.time); }, (v) => Math.round(v * 100) + '%'),
      rng('درجة اللون', c.filter.hue ?? 0, -180, 180, 1, (v) => { c.filter.hue = v; emitChange(false); renderAt(S.time); }, (v) => v + '°'),
      rng('بلور', c.filter.blur ?? 0, 0, 20, 0.1, (v) => { c.filter.blur = v; emitChange(false); renderAt(S.time); }, (v) => v.toFixed(1)),
      rng('أبيض وأسود', c.filter.grayscale ?? 0, 0, 1, 0.01, (v) => { c.filter.grayscale = v; emitChange(false); renderAt(S.time); }, (v) => Math.round(v * 100) + '%'),
      selFld('مؤثر', c.effect || 'none', EFFECTS, (v) => { c.effect = v; emitChange(); renderAt(S.time); }),
      rng('قوة المؤثر', Math.round((c.effectAmt ?? 0.6) * 100), 0, 100, 1, (v) => { c.effectAmt = v / 100; emitChange(false); renderAt(S.time); }, (v) => v + '%'),
    ));
  }

  if (c.kind === 'text') {
    const t = c.text;
    const fontBtn = document.createElement('button');
    fontBtn.className = 'btn';
    fontBtn.innerHTML = `${icon('font')} ${esc(t.font)} — اختار خط`;
    fontBtn.onclick = () => { S.tab = 'fonts'; renderPanel(); $$tabOn('fonts'); el('panel').classList.add('open'); };

    p.appendChild(group('النص', 'text',
      txtFld('المحتوى', t.content, (v) => { t.content = v; c.name = v.slice(0, 18); emitChange(false); renderAt(S.time); }, true),
      fontBtn,
      rng('الحجم', t.size, 12, Math.round(S.proj.h * 0.35), 1, (v) => { t.size = v; emitChange(false); renderAt(S.time); }, (v) => v),
      selFld('الوزن', String(t.weight), [{ id: '400', name: 'عادي' }, { id: '600', name: 'شبه عريض' }, { id: '700', name: 'عريض' }, { id: '800', name: 'أعرض' }, { id: '900', name: 'أسود' }], (v) => { t.weight = +v; ensureFont(t.font, +v); emitChange(); renderAt(S.time); }),
      colorFld('اللون', t.color, (v) => { t.color = v; emitChange(false); renderAt(S.time); }),
      selFld('محاذاة', t.align, [{ id: 'start', name: 'يمين' }, { id: 'center', name: 'وسط' }, { id: 'end', name: 'شمال' }], (v) => { t.align = v; emitChange(); renderAt(S.time); }),
      rng('تباعد الأسطر', t.lh, 0.8, 2.2, 0.05, (v) => { t.lh = v; emitChange(false); renderAt(S.time); }, (v) => v.toFixed(2)),
    ));
    p.appendChild(group('حدود وظل وخلفية', 'sparkles',
      colorFld('لون الحدود', t.stroke, (v) => { t.stroke = v; emitChange(false); renderAt(S.time); }),
      rng('سُمك الحدود', t.strokeW, 0, 16, 0.5, (v) => { t.strokeW = v; emitChange(false); renderAt(S.time); }, (v) => v),
      selFld('ظل', t.shadow ? '1' : '0', [{ id: '1', name: 'مفعّل' }, { id: '0', name: 'مقفول' }], (v) => { t.shadow = +v; emitChange(); renderAt(S.time); }),
      colorFld('لون الخلفية', t.bg || '#000000', (v) => { t.bg = v; emitChange(false); renderAt(S.time); }),
      rng('شفافية الخلفية', Math.round((t.bgOpacity ?? 0.55) * 100), 0, 100, 1, (v) => { t.bgOpacity = v / 100; emitChange(false); renderAt(S.time); }, (v) => v + '%'),
      btnRow([['مسح الخلفية', 'close', () => { t.bg = ''; emitChange(); renderAt(S.time); }]]),
    ));
    p.appendChild(group('حركة النص', 'bolt',
      selFld('الحركة', t.anim, TEXT_ANIMS, (v) => { t.anim = v; emitChange(); renderAt(S.time); }),
      rng('مدة الحركة', t.animDur ?? 0.6, 0.1, 3, 0.1, (v) => { t.animDur = v; emitChange(false); renderAt(S.time); }, (v) => v.toFixed(1) + 'ث'),
      rng('المسافة الرأسية', c.y || 0, -S.proj.h / 2, S.proj.h / 2, 1, (v) => { c.y = v; emitChange(false); renderAt(S.time); }, (v) => Math.round(v)),
      rng('الحجم', Math.round((c.scale || 1) * 100), 20, 400, 1, (v) => { c.scale = v / 100; emitChange(false); renderAt(S.time); }, (v) => v + '%'),
      rng('دوران', c.rot || 0, -180, 180, 1, (v) => { c.rot = v; emitChange(false); renderAt(S.time); }, (v) => v + '°'),
    ));
  }

  if (c.kind === 'sticker') {
    p.appendChild(group('ستيكر', 'smile',
      txtFld('الرمز', c.sticker.glyph, (v) => { c.sticker.glyph = v; emitChange(false); renderAt(S.time); }),
      rng('الحجم', Math.round(c.sticker.size * 100), 5, 150, 1, (v) => { c.sticker.size = v / 100; emitChange(false); renderAt(S.time); }, (v) => v + '%'),
    ));
  }
  if (c.kind === 'shape') {
    p.appendChild(group('شكل', 'shapes',
      selFld('النوع', c.shape.type, SHAPES, (v) => { c.shape.type = v; emitChange(); renderAt(S.time); }),
      colorFld('اللون', c.shape.color, (v) => { c.shape.color = v; emitChange(false); renderAt(S.time); }),
      rng('الحجم', Math.round(c.shape.size * 100), 5, 150, 1, (v) => { c.shape.size = v / 100; emitChange(false); renderAt(S.time); }, (v) => v + '%'),
      rng('استدارة', Math.round((c.shape.radius ?? 0.1) * 100), 0, 50, 1, (v) => { c.shape.radius = v / 100; emitChange(false); renderAt(S.time); }, (v) => v + '%'),
    ));
  }

  if (c.kind === 'video' || c.kind === 'audio') {
    p.appendChild(group('الصوت', 'music',
      btnRow([['مؤثرات المسار (EQ/كومبريسور/ريفيرب)', 'sliders', () => openTrackFx(f.t)]]),
      rng('مستوى الصوت', Math.round((c.volume ?? 1) * 100), 0, 200, 1, (v) => { c.volume = v / 100; emitChange(false); }, (v) => v + '%'),
      rng('تلاشي دخول', c.fadeIn || 0, 0, 5, 0.1, (v) => { c.fadeIn = v; emitChange(); }, (v) => v.toFixed(1) + 'ث'),
      rng('تلاشي خروج', c.fadeOut || 0, 0, 5, 0.1, (v) => { c.fadeOut = v; emitChange(); }, (v) => v.toFixed(1) + 'ث'),
      c.credit ? txtFld('الحقوق', `${c.credit.artist} · ${c.credit.license}`, () => {}) : null,
    ));
  }

  p.appendChild(group('انتقال', 'transition',
    selFld('النوع', c.trans || 'fade', TRANSITIONS, (v) => { applyTransition(c, v, Math.max(0.3, c.fadeIn || 0.6)); renderAt(S.time); }),
    rng('المدة', c.fadeIn || 0.5, 0, 3, 0.1, (v) => { c.fadeIn = v; c.fadeOut = v; emitChange(false); renderAt(S.time); }, (v) => v.toFixed(1) + 'ث'),
  ));
}

function $$tabOn(tab) {
  document.querySelectorAll('#tabs .tab').forEach((t) => t.classList.toggle('on', t.dataset.tab === tab));
}

function renderProjectProps(p) {
  p.innerHTML = `<div class="empty-props">${icon('film')}اختار مقطع من التايم لاين<br>هتلاقي هنا كل خصائصه</div>`;
  p.appendChild(group('المشروع', 'grid',
    txtFld('الاسم', S.proj.name, (v) => { S.proj.name = v; el('projName').textContent = v; emitChange(false); }),
    colorFld('خلفية', S.proj.bg, (v) => { S.proj.bg = v; emitChange(false); renderAt(S.time); }),
    selFld('الإطارات', String(S.proj.fps), [{ id: '24', name: '24' }, { id: '30', name: '30' }, { id: '60', name: '60' }], (v) => { S.proj.fps = +v; emitChange(); }),
  ));
  p.appendChild(group('إحصائيات', 'chart',
    (() => {
      const d = document.createElement('div');
      d.className = 'hint';
      const clips = S.proj.tracks.reduce((a, t) => a + t.clips.length, 0);
      d.innerHTML = `المدة: ${fmtShort(duration())} · المقاطع: ${clips} · المسارات: ${S.proj.tracks.length}<br>الدقة: ${S.proj.w}×${S.proj.h}`;
      return d;
    })(),
  ));
}
