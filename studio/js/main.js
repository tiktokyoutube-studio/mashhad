// ===== نقطة التشغيل =====
import { S, bus, newProject, duration, findClip, ASPECTS, undo, redo } from './state.js?v=36';
import { db } from './db.js?v=36';
import { fillIcons, icon, esc, toast, clamp, fmtShort, download } from './util.js?v=36';
import { loadFontsList } from './fonts.js?v=36';
import { addFiles, loadMediaFromDb, deleteMedia } from './media.js?v=36';
import { renderAt, syncCanvasSize, activeAt } from './render.js?v=36';
import { renderTimeline, initTimeline, positionPlayhead, pxPerSec } from './timeline.js?v=36';
import { renderPanel, renderProps } from './panels.js?v=36';
import {
  addMediaClip, addTextClip, splitAt, duplicateClip, deleteClip, select, setTime,
  addTrack, setAspect, emitChange, markDirty, autosave, addMusicTrack,
} from './actions.js?v=36';
import { play, stop, toggle, seek, setMasterVolume, setMuted, ensureAudio } from './playback.js?v=36';
import { exportVideo, exportSupported, saveBlob } from './exporter.js?v=36';
import { measureFx, normFx } from './audiofx.js?v=36';
import { exportWithFallback, serverURL, setServerURL } from './serverrender.js?v=36';
import { openTrackFx } from './fxui.js?v=36';
import { refreshFx, chainFor, audio } from './playback.js?v=36';
import { loadMusic } from './library.js?v=36';

const el = (id) => document.getElementById(id);

async function init() {
  fillIcons();
  buildMobileBar();
  await loadFontsList();
  await loadMediaFromDb();

  const savedId = await db.kvGet('current');
  let proj = null;
  if (savedId) proj = await db.get('projects', savedId);
  if (!proj) {
    const all = await db.all('projects');
    proj = all.sort((a, b) => (b.savedAt || 0) - (a.savedAt || 0))[0] || newProject();
  }
  S.proj = proj;
  if (S.proj.aspect && ASPECTS[S.proj.aspect]) {
    S.proj.w = ASPECTS[S.proj.aspect].w;
    S.proj.h = ASPECTS[S.proj.aspect].h;
  }
  syncCanvasSize();
  bindUI();
  bus.on('change', onChange);
  bus.on('time', onTime);
  bus.on('sel', () => { renderProps(); renderTimeline(); renderAt(S.time); });
  bus.on('save', updateSaveChip);
  bus.on('fontloaded', () => { renderAt(S.time); });
  bus.on('play', updatePlayBtn);
  bus.on('pause', updatePlayBtn);
  el('projName').textContent = S.proj.name;
  renderAll();
  S.time = 0;
  renderAt(0);
  const mp = new URLSearchParams(location.search).get('music');
  if (mp) {
    const data = await loadMusic();
    const t = [...(data.tracks || []), ...(data.sfx || [])].find((x) => x.id === mp);
    if (t) { await addMusicTrack(t); renderAt(S.time); toast('اتضاف: ' + t.title); }
  }
  if (!Object.keys(S.media).length) el('stageHint').style.display = '';
  else el('stageHint').style.display = 'none';
}

function renderAll() {
  el('projName').textContent = S.proj.name;
  document.querySelectorAll('#aspectSeg button').forEach((b) => b.classList.toggle('on', b.dataset.aspect === S.proj.aspect));
  renderTimeline();
  renderPanel();
  renderProps();
  renderAt(S.time);
  updateSaveChip();
  updateUndo();
}

function onChange() {
  renderTimeline();
  renderAt(S.time);
  const props = el('props');
  if (!props.contains(document.activeElement)) renderProps();
  updateUndo();
  updateAspect();
  el('stageHint').style.display = Object.keys(S.media).length ? 'none' : '';
}

function onTime() {
  positionPlayhead();
  if (!S.playing) renderAt(S.time);
}

function updateAspect() {
  document.querySelectorAll('#aspectSeg button').forEach((b) => b.classList.toggle('on', b.dataset.aspect === S.proj.aspect));
}
function updateUndo() {
  el('undoBtn').style.opacity = S.undo.length ? 1 : 0.35;
  el('redoBtn').style.opacity = S.redo.length ? 1 : 0.35;
}
function updateSaveChip() {
  const c = el('saveChip');
  c.textContent = S.saveState === 'dirty' ? 'جاري الحفظ...' : 'تم الحفظ';
  c.classList.toggle('dirty', S.saveState === 'dirty');
}
function updatePlayBtn() {
  const b = el('playBtn');
  b.innerHTML = icon(S.playing ? 'pause' : 'play');
}

// ---------------- UI wiring ----------------
function bindUI() {
  initTimeline();

  document.querySelectorAll('#tabs .tab').forEach((t) => {
    t.onclick = () => {
      document.querySelectorAll('#tabs .tab').forEach((x) => x.classList.toggle('on', x === t));
      S.tab = t.dataset.tab;
      renderPanel();
    };
  });

  document.querySelectorAll('#aspectSeg button').forEach((b) => {
    b.onclick = () => { setAspect(b.dataset.aspect); syncCanvasSize(); renderAt(S.time); updateAspect(); };
  });

  el('playBtn').onclick = () => { toggle(); };
  el('prevBtn').onclick = () => seek(0);
  el('nextBtn').onclick = () => seek(duration());
  el('muteBtn').onclick = () => { setMuted(!S.muted); el('muteBtn').innerHTML = icon(S.muted ? 'mute' : 'volume'); el('muteBtn').classList.toggle('on', S.muted); };
  el('masterVol').oninput = (e) => setMasterVolume(parseFloat(e.target.value));
  el('fitBtn').onclick = () => {
    const w = el('editor');
    if (document.fullscreenElement) document.exitFullscreen();
    else if (w.requestFullscreen) w.requestFullscreen().catch(() => {});
  };

  el('undoBtn').onclick = () => { if (undo()) { renderAll(); } };
  el('redoBtn').onclick = () => { if (redo()) { renderAll(); } };
  el('projBtn').onclick = openProjects;
  el('helpBtn').onclick = openHelp;
  el('exportBtn').onclick = openExport;

  el('splitBtn').onclick = () => splitAt(S.time);
  el('dupBtn').onclick = () => { if (S.sel) duplicateClip(S.sel); };
  el('delBtn').onclick = () => { if (S.sel) deleteClip(S.sel); };
  el('addTextBtn').onclick = () => { addTextClip('نص جديد', S.time); renderAt(S.time); };
  el('addTrackBtn').onclick = () => { addTrack('video'); };
  el('snapBtn').onclick = () => { S.snap = !S.snap; el('snapBtn').classList.toggle('on', S.snap); };
  el('snapBtn').classList.toggle('on', S.snap);

  el('zoom').oninput = (e) => { S.zoom = +e.target.value; renderTimeline(); };
  el('zoomIn').onclick = () => { S.zoom = clamp(S.zoom * 1.25, 20, 260); el('zoom').value = S.zoom; renderTimeline(); };
  el('zoomOut').onclick = () => { S.zoom = clamp(S.zoom / 1.25, 20, 260); el('zoom').value = S.zoom; renderTimeline(); };

  el('projName').addEventListener('blur', () => {
    S.proj.name = el('projName').textContent.trim() || 'مشروع جديد';
    markDirty();
  });
  el('projName').addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); el('projName').blur(); } });

  el('fileInput').onchange = async (e) => {
    const files = [...e.target.files];
    e.target.value = '';
    await importAndAdd(files);
  };

  // drag & drop
  const stage = el('stage');
  ['dragenter', 'dragover'].forEach((ev) => stage.addEventListener(ev, (e) => { e.preventDefault(); stage.classList.add('over'); }));
  ['dragleave', 'drop'].forEach((ev) => stage.addEventListener(ev, (e) => { e.preventDefault(); stage.classList.remove('over'); }));
  stage.addEventListener('drop', async (e) => {
    const files = [...(e.dataTransfer?.files || [])];
    if (files.length) await importAndAdd(files);
  });
  document.addEventListener('dragover', (e) => e.preventDefault());
  document.addEventListener('drop', (e) => e.preventDefault());

  // canvas interactions
  initCanvasDrag();

  // keyboard
  document.addEventListener('keydown', (e) => {
    if (['INPUT', 'TEXTAREA', 'SELECT'].includes(document.activeElement?.tagName) || document.activeElement?.isContentEditable) return;
    const k = e.key.toLowerCase();
    if (e.code === 'Space') { e.preventDefault(); toggle(); }
    else if (k === 's' && !e.ctrlKey && !e.metaKey) { e.preventDefault(); splitAt(S.time); }
    else if (k === 'delete' || k === 'backspace') { if (S.sel) { e.preventDefault(); deleteClip(S.sel); } }
    else if ((e.ctrlKey || e.metaKey) && k === 'z') { e.preventDefault(); if (undo()) renderAll(); }
    else if ((e.ctrlKey || e.metaKey) && (k === 'y' || (k === 'z' && e.shiftKey))) { e.preventDefault(); if (redo()) renderAll(); }
    else if ((e.ctrlKey || e.metaKey) && k === 'd') { e.preventDefault(); if (S.sel) duplicateClip(S.sel); }
    else if (k === 'arrowright') { e.preventDefault(); seek(S.time + (e.shiftKey ? 1 : 1 / (S.proj.fps || 30))); }
    else if (k === 'arrowleft') { e.preventDefault(); seek(S.time - (e.shiftKey ? 1 : 1 / (S.proj.fps || 30))); }
    else if (k === 'home') { seek(0); }
    else if (k === 'end') { seek(duration()); }
  });

  window.addEventListener('resize', () => { renderAt(S.time); });
  window.addEventListener('beforeunload', () => { autosave.flush?.(); });
}

async function importAndAdd(files) {
  toast('جاري قراءة الملفات...');
  const added = await addFiles(files);
  if (!added.length) return;
  for (const rec of added) addMediaClip(rec.id, S.time);
  renderAt(S.time);
  renderPanel();
  toast(`اتضاف ${added.length} ملف للتايم لاين`);
}

// ---------------- canvas drag ----------------
function initCanvasDrag() {
  const cv = el('canvas');
  let d = null;
  const toProj = (e) => {
    const r = cv.getBoundingClientRect();
    return { x: (e.clientX - r.left) / r.width * S.proj.w, y: (e.clientY - r.top) / r.height * S.proj.h };
  };
  cv.addEventListener('pointerdown', (e) => {
    const p = toProj(e);
    let target = S.sel ? findClip(S.sel) : null;
    if (!target) {
      const list = [];
      for (const tr of S.proj.tracks) if (!tr.hidden) for (const c of tr.clips) if (activeAt(c, S.time)) list.push({ c, t: tr });
      target = list[list.length - 1] || null;
      if (target) select(target.c.id);
    }
    if (!target) return;
    d = { id: target.c.id, sx: p.x, sy: p.y, ox: target.c.x || 0, oy: target.c.y || 0 };
    cv.setPointerCapture(e.pointerId);
    e.preventDefault();
  });
  cv.addEventListener('pointermove', (e) => {
    if (!d) return;
    const p = toProj(e);
    const f = findClip(d.id);
    if (!f) return;
    f.c.x = Math.round(d.ox + (p.x - d.sx));
    f.c.y = Math.round(d.oy + (p.y - d.sy));
    renderAt(S.time);
    bus.emit('propsDirty');
  });
  cv.addEventListener('pointerup', () => { if (d) { d = null; emitChange(); } });
}

// ---------------- modals ----------------
function modal(html, wide = false) {
  const m = el('modal'), card = el('modalCard');
  card.className = 'modal-card' + (wide ? ' wide' : '');
  card.innerHTML = `<button class="x-close" data-close>${icon('close')}</button>` + html;
  m.hidden = false;
  m.querySelectorAll('[data-close]').forEach((b) => (b.onclick = () => (m.hidden = true)));
  return card;
}
function closeModal() { el('modal').hidden = true; }

function openHelp() {
  const rows = [
    ['مسافة', 'تشغيل / إيقاف'],
    ['S', 'تقسيم المقطع عند المؤشر'],
    ['Delete', 'حذف المقطع المختار'],
    ['Ctrl + Z', 'تراجع'],
    ['Ctrl + Y', 'إعادة'],
    ['Ctrl + D', 'تكرار المقطع'],
    ['أسهم يمين/شمال', 'تحريك المؤشر إطار بإطار'],
    ['Shift + أسهم', 'ثانية واحدة'],
    ['Home / End', 'أول / آخر التايم لاين'],
    ['Ctrl + عجلة الماوس', 'تكبير / تصغير التايم لاين'],
  ];
  const card = modal(`<h3>اختصارات ومساعدة</h3>
    <div class="hint" style="margin-bottom:10px">اسحب الملفات على الشاشة أو من تبويب «وسائط». اسحب المقاطع في التايم لاين، واسحب حوافها للقص. اسحب النص على الشاشة لتحريكه.</div>
    ${rows.map(([k, v]) => `<div class="help-row"><span>${v}</span><span class="kbd">${k}</span></div>`).join('')}
    <div class="hint mt12">التصدير بيتم في المتصفح نفسه (MP4 لو مدعوم، وإلا WebM) في الوقت الحقيقي — سيب التاب مفتوح لحد ما يخلص.</div>`);
  return card;
}

async function openProjects() {
  const list = await db.all('projects');
  list.sort((a, b) => (b.savedAt || 0) - (a.savedAt || 0));
  const card = modal(`<h3>مشاريعي</h3>
    <div class="row" style="margin-bottom:12px">
      <button class="btn primary" id="newProj">${icon('plus')} مشروع جديد</button>
      <button class="btn" id="impProj">${icon('upload')} استيراد مشروع</button>
    </div>
    <div id="projList"></div>
    <div class="hint mt12">ملف المشروع (.mashhad) بيحتوي المشروع + الوسائط، وتقدر تنقله لجهاز تاني.</div>`, true);
  const wrap = card.querySelector('#projList');
  if (!list.length) wrap.innerHTML = '<div class="hint">مفيش مشاريع محفوظة لسه.</div>';
  list.forEach((p) => {
    const row = document.createElement('div');
    row.className = 'proj-item';
    row.innerHTML = `<div class="pi-t"><b>${esc(p.name)}</b><span>${p.aspect} · ${p.tracks.reduce((a, t) => a + t.clips.length, 0)} مقطع · ${new Date(p.savedAt || Date.now()).toLocaleString('ar-EG')}</span></div>
      <button class="btn sm" data-open>فتح</button>
      <button class="btn sm" data-exp>تصدير</button>
      <button class="btn sm" data-del>حذف</button>`;
    row.querySelector('[data-open]').onclick = () => { S.proj = p; S.sel = null; S.time = 0; db.kvSet('current', p.id); closeModal(); syncCanvasSize(); renderAll(); toast('اتفتح: ' + p.name); };
    row.querySelector('[data-exp]').onclick = () => exportProjectFile(p);
    row.querySelector('[data-del]').onclick = async () => {
      await db.del('projects', p.id);
      if (S.proj.id === p.id) { S.proj = newProject(); db.kvSet('current', S.proj.id); renderAll(); }
      closeModal(); openProjects();
    };
    wrap.appendChild(row);
  });
  card.querySelector('#newProj').onclick = async () => {
    S.proj = newProject(S.proj.aspect, 'مشروع ' + (list.length + 1));
    S.sel = null; S.time = 0;
    await db.put('projects', S.proj);
    await db.kvSet('current', S.proj.id);
    closeModal(); syncCanvasSize(); renderAll();
  };
  card.querySelector('#impProj').onclick = () => el('projInput').click();
}

async function exportProjectFile(p) {
  toast('جاري تجهيز الملف...');
  const media = [];
  for (const id of Object.keys(S.media)) {
    const rec = S.media[id];
    const buf = await rec.blob.arrayBuffer();
    media.push({ id, name: rec.name, kind: rec.kind, mime: rec.mime, dur: rec.dur, w: rec.w, h: rec.h, thumb: rec.thumb, thumbs: rec.thumbs, peaks: rec.peaks, data: b64(buf) });
  }
  const payload = { type: 'mashhad-project', v: 1, proj: p, media };
  const blob = new Blob([JSON.stringify(payload)], { type: 'application/json' });
  download(blob, (p.name || 'مشروع') + '.mashhad');
  toast('تم تصدير ملف المشروع');
}

function b64(buf) {
  let s = '';
  const b = new Uint8Array(buf);
  const CH = 0x8000;
  for (let i = 0; i < b.length; i += CH) s += String.fromCharCode.apply(null, b.subarray(i, i + CH));
  return btoa(s);
}
function unb64(str) {
  const bin = atob(str);
  const b = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) b[i] = bin.charCodeAt(i);
  return b;
}

el('projInput')?.addEventListener('change', async (e) => {
  const f = e.target.files?.[0];
  e.target.value = '';
  if (!f) return;
  try {
    const data = JSON.parse(await f.text());
    if (data.type !== 'mashhad-project') throw new Error('ملف غير معروف');
    for (const m of data.media || []) {
      const blob = new Blob([unb64(m.data)], { type: m.mime || 'application/octet-stream' });
      const rec = { id: m.id, name: m.name, kind: m.kind, mime: m.mime, dur: m.dur, w: m.w, h: m.h, thumb: m.thumb, thumbs: m.thumbs || [], peaks: m.peaks, blob };
      S.media[rec.id] = rec;
      await db.put('media', rec);
    }
    S.proj = data.proj;
    await db.put('projects', S.proj);
    await db.kvSet('current', S.proj.id);
    closeModal();
    syncCanvasSize();
    renderAll();
    toast('اتفتح المشروع المستورد');
  } catch (err) {
    toast('الملف مش صالح');
  }
});

// ---------------- export ----------------
function openExport() {
  const supported = exportSupported();
  const hasSrv = !!serverURL();
  const card = modal(`<h3>تصدير الفيديو</h3>
    <div class="hint">المدة: ${fmtShort(duration())} · الدقة: ${S.proj.w}×${S.proj.h} · ${S.proj.fps} إطار/ثانية</div>
    <div class="fld mt12"><label>الجودة</label>
      <select id="qSel">
        <option value="12000000">عالي (12 Mbps)</option>
        <option value="8000000" selected>متوسط (8 Mbps)</option>
        <option value="4000000">خفيف (4 Mbps)</option>
      </select>
    </div>
    <div class="hint">${supported ? 'التصدير المحلي بيتم جوه المتصفح (مفيش رفع لأي مكان). سيب الصفحة مفتوحة لحد ما يخلص.' : '⚠️ المتصفح ده مش بيدعم التسجيل — افتح من Chrome.'}</div>
    <div class="note-srv">
      <b>${icon('bolt')} رندر على السيرفر</b>
      <span>الفيديو والأصول (صور/صوت/طبقات) بيترفعوا على سيرفر الرندر <code>${esc(serverURL() || 'مش متسجل')}</code> عشان يتعمل الرندر بـffmpeg. الملفات بتتشال من السيرفر تلقائيًا بعد ساعة، والنتيجة بتتفتح بتوكن خاص بالمهمة دي بس.</span>
      <span>لو مش عايز ترفع حاجة: استخدم «تصدير في المتصفح» — بيشتغل بنفس الفلاتر والمؤثرات بدون أي رفع.</span>
    </div>
    <div id="expProg" hidden><div class="prog"><i id="expBar"></i></div><div class="hint" id="expTxt">0%</div></div>
    <div id="expOut"></div>
    <div class="fld mt12"><label>سيرفر الرندر</label><input id="srvUrl" type="text" placeholder="https://onrender.com" value="${esc(serverURL())}"></div>
    <div class="row mt12">
      <button class="btn ${hasSrv ? 'primary' : ''}" id="startSrv">${icon('bolt')} رندر على السيرفر</button>
      <button class="btn ${hasSrv ? '' : 'primary'}" id="startExp" ${supported ? '' : 'disabled'}>${icon('download')} تصدير في المتصفح${hasSrv ? ' (بدون رفع)' : ''}</button>
      <button class="btn" data-close>إغلاق</button>
    </div>`);
  wireServerExport(card);
  card.querySelector('#startExp').onclick = async (e) => {
    const btn = e.currentTarget;
    const bitrate = +card.querySelector('#qSel').value;
    btn.disabled = true;
    btn.textContent = 'جاري التصدير...';
    card.querySelector('#expProg').hidden = false;
    const bar = card.querySelector('#expBar'), txt = card.querySelector('#expTxt');
    try {
      const res = await exportVideo({ bitrate, onProgress: (p) => { bar.style.width = (p * 100).toFixed(1) + '%'; txt.textContent = Math.round(p * 100) + '%'; } });
      const url = URL.createObjectURL(res.blob);
      card.querySelector('#expOut').innerHTML = `<video class="export-preview" src="${url}" controls playsinline></video>
        <div class="hint mt8">تم التصدير: ${(res.size / 1048576).toFixed(1)} ميجا · ${res.ext.toUpperCase()}</div>`;
      const dl = document.createElement('button');
      dl.className = 'btn primary mt8';
      dl.innerHTML = `${icon('download')} تحميل الفيديو`;
      dl.onclick = () => saveBlob(res.blob, res.ext, S.proj.name);
      card.querySelector('#expOut').appendChild(dl);
      toast('خلص التصدير 🎉');
    } catch (err) {
      toast(err.message || 'فشل التصدير');
      txt.textContent = err.message || 'فشل التصدير';
    }
    btn.disabled = false;
    btn.textContent = 'تصدير تاني';
  };
}


function wireServerExport(card) {
  const srvInput = card.querySelector('#srvUrl');
  if (srvInput) srvInput.onchange = () => setServerURL(srvInput.value);
  const srvBtn = card.querySelector('#startSrv');
  if (srvBtn) srvBtn.onclick = async () => {
    if (srvInput) setServerURL(srvInput.value);
    if (!serverURL()) return toast('اكتب رابط السيرفر الأول');
    const bitrate = +card.querySelector('#qSel').value;
    srvBtn.disabled = true;
    const old = srvBtn.innerHTML;
    srvBtn.textContent = 'جاري الرندر...';
    card.querySelector('#expProg').hidden = false;
    const bar = card.querySelector('#expBar'), txt = card.querySelector('#expTxt');
    const show = (p, label) => { bar.style.width = (p * 100).toFixed(1) + '%'; txt.textContent = label || Math.round(p * 100) + '%'; };
    try {
      const res = await exportWithFallback({
        onProgress: (p) => show(p),
        onStage: (st) => {
          const map = { waking: 'بنصحّي السيرفر...', layers: 'بنجهّز الطبقات...', creating: 'بننشئ المهمة...', rendering: 'السيرفر بيرندر...', local: 'بنصدّر في المتصفح...' };
          txt.textContent = map[st] || st;
        },
        localExport: () => exportVideo({ bitrate, onProgress: (p) => show(p) }),
      });
      const url = URL.createObjectURL(res.blob);
      card.querySelector('#expOut').innerHTML = `<video class="export-preview" src="${url}" controls playsinline></video>
        <div class="hint mt8">تم: ${(res.size / 1048576).toFixed(1)} ميجا · ${res.ext.toUpperCase()}</div>`;
      const dl = document.createElement('button');
      dl.className = 'btn primary mt8';
      dl.innerHTML = `${icon('download')} تحميل الفيديو`;
      dl.onclick = () => saveBlob(res.blob, res.ext, S.proj.name);
      card.querySelector('#expOut').appendChild(dl);
      toast('خلص الرندر 🎉');
    } catch (err) {
      toast(err.message || 'فشل الرندر');
      txt.textContent = err.message || 'فشل الرندر';
    }
    srvBtn.disabled = false;
    srvBtn.innerHTML = old;
  };
}

// ---------------- mobile bar ----------------
function buildMobileBar() {
  const bar = document.createElement('div');
  bar.className = 'mob-tabbar';
  bar.innerHTML = `
    <button data-m="lib">${icon('grid')}<span>مكتبة</span></button>
    <button data-m="props">${icon('sliders')}<span>خصائص</span></button>
    <button data-m="text">${icon('text')}<span>نص</span></button>
    <button data-m="exp">${icon('download')}<span>تصدير</span></button>`;
  document.body.appendChild(bar);
  bar.querySelectorAll('button').forEach((b) => {
    b.onclick = () => {
      const m = b.dataset.m;
      if (m === 'lib') { el('panel').classList.toggle('open'); }
      if (m === 'props') { el('props').classList.toggle('open'); renderProps(); }
      if (m === 'text') { addTextClip('نص جديد', S.time); renderAt(S.time); el('props').classList.add('open'); renderProps(); }
      if (m === 'exp') openExport();
    };
  });
  document.querySelectorAll('#tabs .tab').forEach((t) => {
    t.addEventListener('click', () => { if (window.innerWidth < 1021) el('panel').classList.add('open'); });
  });
}

window.__mashhad = { measureFx, normFx, openTrackFx, refreshFx, chainFor, audio, S };
init().catch((e) => { console.error(e); document.body.insertAdjacentHTML('beforeend', `<div style="position:fixed;bottom:10px;left:10px;right:10px;background:#3a1020;color:#fff;padding:10px;border-radius:10px;font-size:12px;z-index:999">خطأ في التشغيل: ${esc(e.message)}<pre style="white-space:pre-wrap;font-size:9px;opacity:.7">${esc((e.stack||'').slice(0,600))}</pre></div>`); });
