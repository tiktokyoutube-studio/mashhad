// ===== مشهد — on-site AI: Arabic search brain, assistant, moderation, meta suggestions =====
// Everything here runs in the browser (or in Postgres for enforcement). No API keys, no external model.
import { supabase, state, icon, esc, fmtDur, fmtNum, timeAgo, thumbUrl, toast, avatarHtml } from './lib.js?v=38';

// ---------- Arabic normalisation ----------
export function normalize(text) {
  return String(text || '')
    .toLowerCase()
    .replace(/[\u064B-\u065F\u0670\u0640]/g, '')      // tashkeel + tatweel
    .replace(/[أإآٱ]/g, 'ا')
    .replace(/[ةۀ]/g, 'ه')
    .replace(/[ىئ]/g, 'ي')
    .replace(/ؤ/g, 'و')
    .replace(/[٠-٩]/g, d => String('٠١٢٣٤٥٦٧٨٩'.indexOf(d)))
    .replace(/[^\p{L}\p{N}\s]/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function tokenize(text) {
  return normalize(text).split(' ').filter(t => t.length > 1 && !STOP.has(t));
}

const STOP = new Set(['من', 'في', 'على', 'عن', 'مع', 'الي', 'اللي', 'هو', 'هي', 'انا', 'انت', 'كل', 'بس', 'او', 'و', 'ثم', 'دي', 'ده', 'عشان', 'علشان', 'لو', 'كان', 'فيه', 'فيها', 'ازاي', 'ايه', 'مين', 'كام',
  'عايز', 'عاوز', 'عايزه', 'ابحث', 'دور', 'دورلي', 'هات', 'هاتلي', 'وريني', 'جيب', 'جيبلي', 'لي', 'عندك', 'فيديو', 'فيديوهات', 'مقطع', 'مقاطع', 'حاجه', 'حاجة', 'شوف', 'اديني', 'اعرض', 'اعرضلي',
  'the', 'and', 'for', 'with', 'a', 'an', 'to', 'of', 'in', 'show', 'me', 'find', 'want']);

// ---------- synonym graph (Arabic colloquial + standard) ----------
const SYN = {
  موسيقى: ['اغاني', 'اغنيه', 'طرب', 'مزيكا', 'اناشيد', 'صوت', 'موسيقي'],
  اغاني: ['موسيقى', 'طرب', 'مزيكا'],
  شورت: ['شورتس', 'قصير', 'ريلز', 'reels', 'shorts', 'راسي', 'عمودي'],
  تعليم: ['شرح', 'درس', 'دروس', 'كورس', 'مذاكره', 'دراسه', 'محاضره', 'تعلم'],
  برمجه: ['كود', 'برمجة', 'بايثون', 'جافا', 'ويب', 'تطبيقات', 'برمجيات'],
  العاب: ['جيمز', 'لعب', 'بلايستيشن', 'game', 'games', 'جيمنج'],
  تقنيه: ['تكنولوجيا', 'موبايل', 'هاتف', 'لابتوب', 'كمبيوتر', 'اجهزه', 'تطبيقات'],
  رياضه: ['كوره', 'ماتش', 'ملعب', 'تمارين', 'جيم', 'فتنس', 'رياضة'],
  كوميديا: ['ضحك', 'ميمز', 'نكت', 'كوميدي', 'تسلية'],
  افلام: ['فيلم', 'سينما', 'مسلسل', 'مشاهده'],
  طبخ: ['اكل', 'وصفات', 'مطبخ', 'حلويات', 'طعام'],
  دراسه: ['مذاكره', 'امتحان', 'ثانويه', 'اعدادي', 'ملخص', 'مراجعه'],
  جديد: ['احدث', 'اخر', 'لسه', 'new'],
  مشهور: ['ترند', 'رائج', 'اكثر مشاهده', 'رواج', 'trending']
};
const SYN_INDEX = (() => {
  const m = new Map();
  for (const [key, list] of Object.entries(SYN)) {
    const all = [key, ...list];
    for (const w of all) {
      const k = normalize(w);
      if (!m.has(k)) m.set(k, new Set());
      all.forEach(x => m.get(k).add(normalize(x)));
    }
  }
  return m;
})();

export function expandTerm(term) {
  const n = normalize(term);
  const set = SYN_INDEX.get(n);
  return set ? [...set] : [n];
}

// ---------- fuzzy ----------
export function editDistance(a, b) {
  if (a === b) return 0;
  if (Math.abs(a.length - b.length) > 2) return 99;
  const dp = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    let prev = dp[0];
    dp[0] = i;
    for (let j = 1; j <= b.length; j++) {
      const tmp = dp[j];
      dp[j] = Math.min(dp[j] + 1, dp[j - 1] + 1, prev + (a[i - 1] === b[j - 1] ? 0 : 1));
      prev = tmp;
    }
  }
  return dp[b.length];
}

// ---------- query understanding ----------
const UNIT = '(دقيق[هة]|دقايق|دقيقتين|ثاني[هة]|ثواني)';
const toSecs = (n, u) => (/ثاني|ثواني/.test(u) ? n : n * 60);
const escapeRe = str => str.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

export function parseQuery(text, channels = []) {
  const raw = String(text || '');
  const norm = normalize(raw);
  const filters = { short: null, minDur: null, maxDur: null, sort: 'relevance', channel: null };
  let working = ' ' + norm + ' ';

  if (/(^|\s)(شورتس|شورتات|شورت|ريلز|قصير|قصيره|راسي|عمودي|reels?|shorts?)(\s|$)/.test(norm)) {
    filters.short = true;
    working = working.replace(/(شورتس|شورتات|شورت|ريلز|قصيره|قصير|راسي|عمودي|reels?|shorts?)/g, ' ');
  } else if (/(فيديو طويل|طويل|عادي|عادية|عرضي)/.test(norm)) {
    filters.short = false;
    working = working.replace(/(فيديو طويل|طويل|عادي|عادية|عرضي)/g, ' ');
  }

  let m = norm.match(new RegExp('(اقل من|تحت|اكتر من|اكثر من|فوق|اكبر من)\\s*(\\d{1,3})\\s*' + UNIT));
  if (m) {
    const secs = toSecs(parseInt(m[2], 10), m[3]);
    if (/اقل|تحت/.test(m[1])) filters.maxDur = secs; else filters.minDur = secs;
    working = working.replace(new RegExp(escapeRe(m[0]), 'g'), ' ');
  } else {
    const m2 = norm.match(new RegExp('(\\d{1,3})\\s*' + UNIT));
    if (m2) { filters.maxDur = toSecs(parseInt(m2[1], 10), m2[2]); working = working.replace(new RegExp(escapeRe(m2[0]), 'g'), ' '); }
    else {
      const m3 = norm.match(/(اقل من|تحت|اكتر من|اكثر من|فوق)\s*(دقيق[هة]|دقيقتين)/);
      if (m3) {
        const secs = /دقيقتين/.test(m3[2]) ? 120 : 60;
        if (/اقل|تحت/.test(m3[1])) filters.maxDur = secs; else filters.minDur = secs;
        working = working.replace(new RegExp(escapeRe(m3[0]), 'g'), ' ');
      }
    }
  }

  if (/(احدث|اجدد|اخر فيديو|اخر حاجه|جديد|لسه نازل)/.test(norm)) filters.sort = 'recent';
  if (/(اكثر مشاهده|اكتر مشاهده|مشهور|ترند|رائج|رواج|شعبيه)/.test(norm)) filters.sort = 'views';

  const chanMatch = raw.match(/قناه\s+([^\n,]+)/);
  if (chanMatch) {
    filters.channel = normalize(chanMatch[1]).trim();
    working = working.replace(/قناه\s+.+/, ' ');
  } else {
    for (const c of channels) {
      const nm = normalize(c.display_name || '');
      const un = normalize(c.username || '');
      if (nm && nm.length > 2 && norm.includes(nm)) { filters.channel = nm; working = working.replace(new RegExp(escapeRe(nm), 'g'), ' '); break; }
      if (un && un.length > 2 && norm.includes(un)) { filters.channel = un; working = working.replace(new RegExp(escapeRe(un), 'g'), ' '); break; }
    }
  }

  const topic = tokenize(working);
  return { raw, terms: topic, topic, filters, normalized: norm };
}

// plain-language summary of what the assistant understood
export function describeIntent(parsed) {
  const f = parsed.filters || {};
  const bits = [];
  bits.push(f.short === true ? 'شورتس' : f.short === false ? 'فيديوهات عادية' : 'فيديوهات');
  if (parsed.topic && parsed.topic.length) bits.push('عن ' + parsed.topic.slice(0, 4).map(t => `«${t}»`).join(' '));
  if (f.channel) bits.push('من قناة ' + f.channel);
  if (f.maxDur) bits.push('مدة أقل من ' + fmtDur(f.maxDur));
  if (f.minDur) bits.push('مدة أكثر من ' + fmtDur(f.minDur));
  if (f.sort === 'recent') bits.push('مرتبة بالأحدث');
  if (f.sort === 'views') bits.push('مرتبة بالأكثر مشاهدة');
  return bits.join('، ');
}

// ---------- BM25 ----------
const FIELDS = [['title', 3.0], ['description', 1.0], ['tags', 2.2], ['channel', 1.4]];

function docText(doc, field) {
  if (field === 'tags') return normalize((doc.tags || []).join(' '));
  if (field === 'channel') return normalize(doc.channel_name || doc.channel?.display_name || '');
  return normalize(doc[field] || '');
}

export function rankDocs(docs, query) {
  const parsed = typeof query === 'string' ? parseQuery(query) : query;
  let terms = [];
  parsed.terms.forEach(t => { terms.push(...expandTerm(t)); });
  terms = [...new Set(terms)].filter(Boolean);

  // fuzzy repair: unknown terms borrow the closest vocabulary word
  const vocab = new Set();
  docs.forEach(d => FIELDS.forEach(([f]) => docText(d, f).split(' ').forEach(w => { if (w.length > 2) vocab.add(w); })));
  const repaired = [];
  for (const t of terms) {
    if (vocab.has(t) || t.length < 4) { repaired.push(t); continue; }
    let best = null, bestD = 3;
    for (const v of vocab) {
      if (Math.abs(v.length - t.length) > 1) continue;
      const d = editDistance(t, v);
      if (d < bestD) { bestD = d; best = v; if (d === 0) break; }
    }
    repaired.push(bestD <= 1 && best ? best : t);
  }
  const finalTerms = [...new Set(repaired)];

  const N = docs.length || 1;
  const df = {};
  finalTerms.forEach(t => { df[t] = docs.filter(d => FIELDS.some(([f]) => docText(d, f).includes(t))).length; });

  const scored = docs.map(doc => {
    let score = 0;
    const lengths = {};
    FIELDS.forEach(([f]) => { lengths[f] = docText(doc, f).split(' ').length || 1; });
    const avgLen = 8;
    for (const t of finalTerms) {
      const idf = Math.log(1 + (N - (df[t] || 0) + 0.5) / ((df[t] || 0) + 0.5));
      for (const [field, weight] of FIELDS) {
        const text = docText(doc, field);
        if (!text) continue;
        let tf = 0;
        text.split(' ').forEach(w => { if (w === t) tf += 1; else if (w.startsWith(t) && t.length > 2) tf += 0.5; });
        if (!tf) continue;
        const k1 = 1.2, b = 0.75;
        const denom = tf + k1 * (1 - b + b * (lengths[field] / avgLen));
        score += weight * idf * ((tf * (k1 + 1)) / denom);
      }
    }
    // light popularity prior so ties break sensibly
    score += Math.log(1 + Number(doc.views || 0)) * 0.05;
    return { doc, score };
  });

  let out = scored;
  if (finalTerms.length) out = out.filter(s => s.score > 0.01);
  const f = parsed.filters || {};
  if (f.short === true) out = out.filter(s => s.doc.is_short);
  if (f.short === false) out = out.filter(s => !s.doc.is_short);
  if (f.maxDur) out = out.filter(s => Number(s.doc.duration_seconds || 0) <= f.maxDur);
  if (f.minDur) out = out.filter(s => Number(s.doc.duration_seconds || 0) >= f.minDur);
  if (f.channel) out = out.filter(s => normalize(s.doc.channel_name || '').includes(f.channel) || normalize(s.doc.channel_username || '').includes(f.channel));

  if (f.sort === 'recent') out.sort((a, b) => new Date(b.doc.published_at) - new Date(a.doc.published_at));
  else if (f.sort === 'views') out.sort((a, b) => Number(b.doc.views) - Number(a.doc.views));
  else out.sort((a, b) => b.score - a.score);

  return { results: out.map(s => s.doc), terms: finalTerms, parsed };
}

// ---------- comment moderation (client hint; Postgres enforces) ----------
const SPAM_WORDS = ['قرض', 'قروض', 'ربح سريع', 'استثمار مضمون', 'عمل من البيت', 'اشترك في قناتي', 'زوروا قناتي', 'كازينو', 'مراهنات', 'كريبتو', 'كسب فلوس', 'رقم واتساب', 'casino', 'loan', 'crypto', 'forex'];

export function moderateComment(text) {
  const reasons = [];
  const t = String(text || '');
  if ((t.match(/https?:\/\/|www\.|t\.me\/|wa\.me\//g) || []).length >= 2) reasons.push('روابط متعددة');
  if (/(.)\1{6,}/.test(t)) reasons.push('تكرار حروف');
  const n = normalize(t);
  if (SPAM_WORDS.some(w => n.includes(normalize(w)))) reasons.push('كلمات دعائية');
  if (t.length > 1200) reasons.push('طول مبالغ');
  if ((t.match(/[\u{1F300}-\u{1FAFF}]/gu) || []).length > 12) reasons.push('إيموجي مبالغ');
  return { flagged: reasons.length > 0, reasons };
}

// ---------- upload metadata suggestions ----------
export function suggestMeta(filename, { duration = 0, isShort = false, channel = '' } = {}) {
  const base = String(filename || '').replace(/\.[^.]+$/, '').replace(/[_\-+.]+/g, ' ').replace(/\s+/g, ' ').trim();
  const clean = base.replace(/\b(1080p|720p|480p|4k|final|export|output|vid|video|clip|untitled|download)\b/gi, '').replace(/\s+/g, ' ').trim();
  const title = (clean || base || 'فيديو جديد').slice(0, 90);

  const n = normalize(`${clean} ${filename}`);
  const tags = new Set();
  for (const [key, list] of Object.entries(SYN)) {
    if (n.includes(normalize(key)) || list.some(w => n.includes(normalize(w)))) tags.add(key);
  }
  tokenize(clean).slice(0, 4).forEach(w => { if (w.length > 2) tags.add(w); });
  if (isShort) tags.add('شورتس');

  const descLines = [
    `${title}.`,
    '',
    isShort ? 'شورت قصير على مشهد — اسحب لفوق تشوف اللي بعده.' : `فيديو على قناة ${channel || 'مشهد'}.`,
    duration ? `المدة: ${fmtDur(duration)}.` : '',
    '',
    'اكتب هنا تفاصيل أكتر (الموضوع، الفصول، الروابط) — الوصف بيساعد البحث والتوصيات يلاقوا الفيديو الصح.'
  ].filter(l => l !== undefined);

  return { title, description: descLines.join('\n'), tags: [...tags].slice(0, 8), isShort };
}

// ---------- pool cache ----------
let poolCache = { at: 0, docs: [] };
export async function loadPool(force = false) {
  if (!force && Date.now() - poolCache.at < 60000 && poolCache.docs.length) return poolCache.docs;
  const { data, error } = await supabase.rpc('search_pool', { p_limit: 300 });
  const cleanRows = (data || []).filter(r => !r.hidden);
  if (error) { console.warn(error.message); return poolCache.docs; }
  poolCache = { at: Date.now(), docs: cleanRows };
  return poolCache.docs;
}
export function invalidatePool() { poolCache.at = 0; }

// ---------- assistant UI ----------
export function mountAssistant() {
  if (document.getElementById('aiFab')) return;
  const fab = document.createElement('button');
  fab.id = 'aiFab';
  fab.className = 'ai-fab';
  fab.setAttribute('aria-label', 'مساعد مشهد');
  fab.innerHTML = `${icon('sparkles')}<span>مساعد مشهد</span>`;

  const panel = document.createElement('div');
  panel.className = 'ai-panel';
  panel.hidden = true;
  panel.innerHTML = `
    <div class="ai-head">
      <div class="row" style="gap:9px"><span class="ai-dot">${icon('sparkles')}</span>
        <div><div style="font-weight:800">مساعد مشهد</div><div class="tiny muted">بحث ذكي بالعربي — من غير أي مفتاح API</div></div>
      </div>
      <button class="icon-btn" data-aiclose aria-label="إغلاق">${icon('x')}</button>
    </div>
    <div class="ai-body" id="aiBody">
      <div class="ai-msg bot">أهلاً! اسألني أي حاجة: «شورتس موسيقى»، «أحدث فيديوهات تعليم»، «فيديوهات قناة نور»، «الأكثر مشاهدة».</div>
    </div>
    <div class="ai-chips">
      <button class="chip" data-aiq="شورتس">شورتس</button>
      <button class="chip" data-aiq="أحدث الفيديوهات">الأحدث</button>
      <button class="chip" data-aiq="الأكثر مشاهدة">الأكثر مشاهدة</button>
      <button class="chip" data-aiq="فيديوهات تعليم">تعليم</button>
    </div>
    <form class="ai-form" id="aiForm">
      <input class="input" id="aiInput" placeholder="اكتب طلبك..." autocomplete="off">
      <button class="btn btn-primary btn-sm" type="submit" aria-label="إرسال">${icon('search')}</button>
    </form>`;

  document.body.appendChild(fab);
  document.body.appendChild(panel);
  const body = panel.querySelector('#aiBody');

  const push = (html, who = 'bot') => {
    const el = document.createElement('div');
    el.className = 'ai-msg ' + who;
    el.innerHTML = html;
    body.appendChild(el);
    body.scrollTop = body.scrollHeight;
    return el;
  };

  const resultList = rows => rows.slice(0, 5).map(v => `<a class="ai-res" href="#/watch/${v.id}">
      <div class="ai-thumb">${v.thumbnail_path ? `<img src="${esc(thumbUrl(v))}" alt="">` : ''}</div>
      <div style="min-width:0">
        <div class="ai-rt">${esc(v.title)}</div>
        <div class="tiny muted">${esc(v.channel_name || '')} • ${fmtDur(v.duration_seconds)} • ${fmtNum(v.views)} مشاهدة</div>
      </div>
    </a>`).join('');

  async function ask(text) {
    push(esc(text), 'user');
    const thinking = push('<span class="ai-thinking">بفهم طلبك...</span>');
    const docs = await loadPool();
    thinking.remove();
    if (!docs.length) return push('لسه مفيش فيديوهات على الموقع — ارفع أول واحد وأنا هدور عليه.');

    const channels = [...new Map(docs.map(d => [d.owner, { display_name: d.channel_name, username: d.channel_username }])).values()];
    const parsed = parseQuery(text, channels);
    const understood = describeIntent(parsed);

    let { results } = rankDocs(docs, parsed);
    let relaxedNote = '';

    if (!results.length && parsed.filters.channel) {
      const p2 = { ...parsed, filters: { ...parsed.filters, channel: null } };
      const r2 = rankDocs(docs, p2);
      if (r2.results.length) { results = r2.results; relaxedNote = `مفيش حاجة من قناة ${parsed.filters.channel}، فوسّعت البحث لكل القنوات`; }
    }
    if (!results.length && (parsed.filters.minDur || parsed.filters.maxDur)) {
      const p3 = { ...parsed, filters: { ...parsed.filters, minDur: null, maxDur: null } };
      const r3 = rankDocs(docs, p3);
      if (r3.results.length) { results = r3.results; relaxedNote = 'مفيش حاجة بالمدة اللي طلبتها، فشلت شرط المدة'; }
    }
    if (!results.length && parsed.filters.short !== null) {
      const p4 = { ...parsed, filters: { ...parsed.filters, short: null } };
      const r4 = rankDocs(docs, p4);
      if (r4.results.length) { results = r4.results; relaxedNote = 'مفيش نتايج بالنوع ده، فعرضت النوعين'; }
    }

    if (results.length) {
      const head = relaxedNote
        ? `فهمت إنك بتدور على ${understood}. ${relaxedNote}:`
        : `فهمت إنك بتدور على ${understood}. لقيت ${results.length} نتيجة:`;
      return push(`${head}${resultList(results)}
        <a class="ai-more" href="#/search?q=${encodeURIComponent(text)}">شوف كل النتايج ←</a>`);
    }

    const newest = [...docs].sort((a, b) => new Date(b.published_at) - new Date(a.published_at)).slice(0, 3);
    const popular = [...docs].sort((a, b) => Number(b.views) - Number(a.views)).slice(0, 3);
    const seen = new Set();
    const suggestions = [...newest, ...popular].filter(d => !seen.has(d.id) && seen.add(d.id));
    push(`فهمت إنك بتدور على ${understood}، بس مفيش فيديو مطابق لكده دلوقتي. أقرب حاجات على الموقع:${resultList(suggestions)}
      <div class="tiny muted" style="margin-top:8px">جرّب كلمة أعم (زي «موسيقى» بدل اسم أغنية)، أو اطلب «شورتس» / «الأحدث» / «الأكثر مشاهدة».</div>`);
  }

  panel.querySelector('[data-aiclose]').onclick = () => { panel.hidden = true; };
  panel.querySelectorAll('[data-aiq]').forEach(b => b.onclick = () => ask(b.dataset.aiq));
  panel.querySelector('#aiForm').onsubmit = e => {
    e.preventDefault();
    const input = panel.querySelector('#aiInput');
    const v = input.value.trim();
    if (!v) return;
    input.value = '';
    ask(v);
  };
  fab.onclick = () => {
    panel.hidden = !panel.hidden;
    if (!panel.hidden) setTimeout(() => panel.querySelector('#aiInput').focus(), 60);
  };
}
