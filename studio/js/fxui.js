// ===== لوحة مؤثرات الصوت لكل مسار =====
import { S, bus } from './state.js?v=37';
import { refreshFx, chainFor, audio } from './playback.js?v=37';
import { normFx, measureFx } from './audiofx.js?v=37';
import { markDirty } from './actions.js?v=37';
import { icon, esc, toast } from './util.js?v=37';
import { buildPresets, PRESET_FAMILIES } from './presets.js?v=37';

const DEFS = [
  { k: 'gate', name: 'جيت (قطع الضوضاء)', ic: 'filter', params: [['threshold', 'العتبة', 0.005, 0.4, 0.005]] },
  { k: 'eq', name: 'إيكولايزر 3 نطاقات', ic: 'sliders', params: [['low', 'منخفض', -18, 18, 0.5, 'dB'], ['mid', 'متوسط', -18, 18, 0.5, 'dB'], ['high', 'عالي', -18, 18, 0.5, 'dB']] },
  { k: 'comp', name: 'كومبريسور', ic: 'chart', params: [['threshold', 'العتبة', -60, 0, 1, 'dB'], ['ratio', 'النسبة', 1, 20, 0.5], ['attack', 'هجوم', 0.001, 0.3, 0.001, 'ث'], ['release', 'تحرير', 0.02, 1, 0.01, 'ث'], ['makeup', 'تعويض', 0, 18, 0.5, 'dB']] },
  { k: 'dist', name: 'ديستورشن', ic: 'bolt', params: [['drive', 'شدة', 0, 1, 0.01], ['tone', 'نعومة', 0, 1, 0.01], ['mix', 'خلط', 0, 1, 0.01]] },
  { k: 'delay', name: 'ديلاي', ic: 'refresh', params: [['time', 'الزمن', 0.02, 1.5, 0.01, 'ث'], ['feedback', 'تكرار', 0, 0.9, 0.01], ['mix', 'خلط', 0, 1, 0.01]] },
  { k: 'reverb', name: 'ريفيرب (مساحة)', ic: 'sparkles', params: [['decay', 'حجم المساحة', 0.3, 3.5, 0.1, 'ث'], ['mix', 'خلط', 0, 1, 0.01]] },
  { k: 'conv', name: 'كونفولوشن (IR قصير)', ic: 'film', params: [['mix', 'خلط', 0, 1, 0.01]] },
  { k: 'duck', name: 'داكينج / Sidechain', ic: 'volume2', params: [['amount', 'مقدار الخفض', 0, 0.95, 0.01], ['threshold', 'حساسية', 0.005, 0.3, 0.005]] },
];

export function openTrackFx(track) {
  if (!track) return;
  track.fx = normFx(track.fx);
  const modal = document.getElementById('modal');
  const card = document.getElementById('modalCard');
  card.className = 'modal-card wide';
  card.innerHTML = `
    <button class="x-close" data-close>${icon('close')}</button>
    <h3>مؤثرات الصوت — ${esc(track.name)}</h3>
    <div class="hint">المؤثرات بتشتغل لايف على المسار ده، وبتتحفظ مع المشروع، وبتنطبق على التصدير.</div>
    <div class="preset-box">
      <div class="fsearch">
        <input id="pQ" placeholder="ابحث في ${buildPresets().length} بريسيت جاهز...">
        <div class="chips" id="pChips"></div>
      </div>
      <div class="vlist" id="pList"><div class="vspace" id="pSpace"></div></div>
    </div>
    <div class="fx-rack" id="fxRack"></div>
    <div class="row mt12">
      <button class="btn primary sm" id="fxAdd">${icon('plus')} إضافة مؤثر</button>
      <button class="btn sm" id="fxMeasure">${icon('chart')} قياس قبل/بعد</button>
      <button class="btn sm" id="fxReset">${icon('refresh')} تصفير</button>
    </div>
    <pre id="fxOut" class="fx-out" hidden></pre>`;
  modal.hidden = false;
  modal.querySelectorAll('[data-close]').forEach((b) => (b.onclick = () => (modal.hidden = true)));

  const rack = card.querySelector('#fxRack');
  const save = () => { refreshFx(track); markDirty(); };
  wirePresets(card, track, save);

  DEFS.forEach((d) => {
    const on = !!track.fx[d.k].on;
    const box = document.createElement('div');
    box.className = 'fx-card' + (on ? ' on' : '');
    box.dataset.k = d.k;
    box.innerHTML = `
      <div class="fx-head">
        <span class="fx-name">${icon(d.ic)} ${d.name}</span>
        <label class="sw"><input type="checkbox" ${on ? 'checked' : ''}><i></i></label>
      </div>
      <div class="fx-body"></div>`;
    const body = box.querySelector('.fx-body');
    d.params.forEach(([p, label, min, max, step, unit]) => {
      const row = document.createElement('div');
      row.className = 'fld';
      const val = track.fx[d.k][p];
      row.innerHTML = `<label>${label}</label><input type="range" min="${min}" max="${max}" step="${step}" value="${val}"><span class="val">${fmt(val, unit)}</span>`;
      const inp = row.querySelector('input'), out = row.querySelector('.val');
      inp.oninput = () => { track.fx[d.k][p] = parseFloat(inp.value); out.textContent = fmt(inp.value, unit); save(); };
      body.appendChild(row);
    });
    box.querySelector('input[type=checkbox]').onchange = (e) => {
      track.fx[d.k].on = e.target.checked;
      box.classList.toggle('on', e.target.checked);
      save();
      if (e.target.checked) toast('اتضاف: ' + d.name);
    };
    rack.appendChild(box);
  });

  card.querySelector('#fxAdd').onclick = () => {
    const off = DEFS.find((d) => !track.fx[d.k].on);
    if (!off) return toast('كل المؤثرات مضافة');
    track.fx[off.k].on = true;
    save();
    openTrackFx(track);
  };
  card.querySelector('#fxReset').onclick = () => {
    track.fx = normFx({});
    save();
    openTrackFx(track);
  };
  card.querySelector('#fxMeasure').onclick = async () => {
    const pre = card.querySelector('#fxOut');
    pre.hidden = false;
    pre.textContent = 'جاري القياس...';
    try {
      const wet = await measureFx(track.fx);
      const dry = await measureFx(normFx({}));
      pre.textContent = `قبل  : RMS ${dry.rms} · Peak ${dry.peak} · منخفض ${dry.low} · متوسط ${dry.mid} · عالي ${dry.high} · ZCR ${dry.zcr}\nبعد  : RMS ${wet.rms} · Peak ${wet.peak} · منخفض ${wet.low} · متوسط ${wet.mid} · عالي ${wet.high} · ZCR ${wet.zcr}`;
    } catch (e) {
      pre.textContent = 'القياس مش متاح: ' + e.message;
    }
  };
}

function fmt(v, unit) {
  const n = parseFloat(v);
  if (unit === 'dB') return n.toFixed(1) + ' dB';
  if (unit === 'ث') return n.toFixed(2) + 'ث';
  return (Math.abs(n) >= 10 ? n.toFixed(0) : n.toFixed(2));
}


// ---------- مكتبة 5000 بريسيت صوت (virtualized) ----------
let pFam = 'all', pQuery = '';
function wirePresets(card, track, save) {
  const chips = card.querySelector('#pChips');
  const all = buildPresets();
  chips.innerHTML = `<button class="chip ${pFam === 'all' ? 'on' : ''}" data-f="all">الكل (${all.length})</button>` +
    PRESET_FAMILIES.map((f) => `<button class="chip ${pFam === f.id ? 'on' : ''}" data-f="${f.id}">${f.name}</button>`).join('');
  chips.querySelectorAll('.chip').forEach((c) => {
    c.onclick = () => {
      pFam = c.dataset.f;
      chips.querySelectorAll('.chip').forEach((x) => x.classList.toggle('on', x === c));
      drawPresets(card, track, save);
    };
  });
  const q = card.querySelector('#pQ');
  q.oninput = () => { pQuery = q.value.trim().toLowerCase(); drawPresets(card, track, save); };
  drawPresets(card, track, save);
}

function drawPresets(card, track, save) {
  const list = card.querySelector('#pList'), space = card.querySelector('#pSpace');
  if (!list || !space) return;
  const items = buildPresets().filter((p) => {
    if (pFam !== 'all' && p.fam !== pFam) return false;
    if (pQuery) return (p.name + ' ' + p.tags.join(' ')).toLowerCase().indexOf(pQuery) >= 0;
    return true;
  });
  const ROWH = 34;
  space.style.height = items.length * ROWH + 'px';
  space.innerHTML = '';
  let last = -1;
  function paint() {
    const start = Math.max(0, Math.floor(list.scrollTop / ROWH) - 1);
    const end = Math.min(items.length, Math.ceil((list.scrollTop + list.clientHeight) / ROWH) + 1);
    if (start === last) return;
    last = start;
    space.innerHTML = '';
    for (let i = start; i < end; i++) {
      const p = items[i];
      const row = document.createElement('button');
      row.className = 'prow';
      row.style.top = i * ROWH + 'px';
      const on = [];
      Object.keys(p.fx).forEach((k) => { if (p.fx[k] && p.fx[k].on) on.push(k); });
      row.innerHTML = `<b>${esc(p.name)}</b><span>${on.join(' · ') || 'بدون'}</span>`;
      row.onclick = () => {
        track.fx = normFx(JSON.parse(JSON.stringify(p.fx)));
        save();
        toast('اتطبق: ' + p.name);
        openTrackFx(track);
      };
      space.appendChild(row);
    }
  }
  list.onscroll = paint;
  paint();
}
