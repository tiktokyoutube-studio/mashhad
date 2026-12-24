// ===== الذكاء الاصطناعي: صور + كتابة + صوت (بدون مفاتيح API) =====
import { S } from './state.js?v=20';
import { addFiles } from './media.js?v=20';
import { addMediaClip, addTextClip, emitChange } from './actions.js?v=20';
import { renderAt } from './render.js?v=20';
import { esc, icon, toast } from './util.js?v=20';

const POLL_IMG = 'https://image.pollinations.ai/prompt/';
const POLL_TXT = 'https://text.pollinations.ai/';

const SIZES = [
  { id: '9:16', w: 768, h: 1344, name: 'طولي 9:16' },
  { id: '1:1', w: 1024, h: 1024, name: 'مربع 1:1' },
  { id: '16:9', w: 1344, h: 768, name: 'عريض 16:9' },
  { id: '4:5', w: 896, h: 1120, name: '4:5' },
];

const STYLES = [
  { id: '', name: 'تلقائي' },
  { id: 'anime style, vibrant colors, clean lines', name: 'أنمي' },
  { id: 'cinematic photo, dramatic lighting, 35mm', name: 'سينمائي' },
  { id: '3d render, octane, soft studio light', name: '3D' },
  { id: 'flat vector illustration, minimal', name: 'فيكتور' },
  { id: 'oil painting, textured brush strokes', name: 'رسم زيتي' },
  { id: 'cyberpunk neon, night city, rain', name: 'سايبربنك' },
  { id: 'islamic geometric pattern, gold and deep blue', name: 'زخرفة إسلامية' },
];

const state = { size: '9:16', style: '', results: [], busy: false };

const hasArabic = (s) => /[\u0600-\u06FF]/.test(s || '');

// ---------- helpers ----------
export async function toEnglishPrompt(ar) {
  if (!hasArabic(ar)) return ar;
  // 1) ترجمة/تحسين عبر pollinations النصي
  try {
    const q = `Convert this Arabic description into a short, vivid English image-generation prompt. Reply with the prompt only, no quotes, no explanation.\n\n${ar}`;
    const r = await fetch(POLL_TXT + encodeURIComponent(q) + '?model=openai', { cache: 'no-store' });
    if (r.ok) {
      const t = (await r.text()).trim().split('\n').filter(Boolean).pop();
      if (t && !hasArabic(t) && t.length > 3) return t.replace(/^["'`]+|["'`]+$/g, '');
    }
  } catch (e) {}
  // 2) MyMemory
  try {
    const r = await fetch('https://api.mymemory.translated.net/get?q=' + encodeURIComponent(ar) + '&langpair=ar|en');
    const j = await r.json();
    const t = j?.responseData?.translatedText;
    if (t && !hasArabic(t)) return t;
  } catch (e) {}
  return ar;
}

export function imageURL(prompt, w, h, seed = Math.floor(Math.random() * 1e6)) {
  return `${POLL_IMG}${encodeURIComponent(prompt)}?width=${w}&height=${h}&nologo=true&seed=${seed}`;
}

export async function generateImage(promptAr, sizeId = '9:16', styleId = '') {
  const size = SIZES.find((s) => s.id === sizeId) || SIZES[0];
  const style = STYLES.find((s) => s.id === styleId)?.id || '';
  const en = await toEnglishPrompt(promptAr);
  const full = style ? `${en}, ${style}` : en;
  const url = imageURL(full, size.w, size.h);
  const r = await fetch(url, { cache: 'no-store' });
  if (!r.ok) throw new Error('خدمة الصور مش متاحة دلوقتي (' + r.status + ')');
  const blob = await r.blob();
  if (!blob.type.startsWith('image')) throw new Error('الخدمة رجّعت رد مش صورة');
  return { blob, url, promptEN: full, size };
}

// ---------- content ----------
const CONTENT_KINDS = [
  { id: 'title', name: 'عناوين', ask: 'اقترح 8 عناوين قصيرة وجذابة بالعربي المصري لفيديو عن' },
  { id: 'desc', name: 'وصف', ask: 'اكتب وصف فيديو جاهز للنشر (3-4 سطور) بالعربي المصري عن' },
  { id: 'tags', name: 'وسوم', ask: 'اكتب 20 وسم/هاشتاج مناسبة بالعربي والإنجليزي لفيديو عن' },
  { id: 'script', name: 'سكريبت', ask: 'اكتب سكريبت فيديو قصير (30-45 ثانية) بالعربي المصري بجمل قصيرة وأسلوب شيق عن' },
  { id: 'idea', name: 'أفكار', ask: 'اقترح 6 أفكار فيديوهات قصيرة قابلة للتنفيذ بالعربي المصري عن' },
];

export async function writeContent(topic, kindId = 'title') {
  const kind = CONTENT_KINDS.find((k) => k.id === kindId) || CONTENT_KINDS[0];
  const q = `${kind.ask} «${topic}». اكتب بالعربي المصري البسيط، بدون مقدمات، وبدون شرح، وبدون رموز ماركداون.`;
  try {
    const r = await fetch(POLL_TXT + encodeURIComponent(q) + '?model=openai', { cache: 'no-store' });
    if (r.ok) {
      const t = (await r.text()).trim();
      if (t.length > 8) return t;
    }
  } catch (e) {}
  return localContent(topic, kind.id);
}

function localContent(topic, kind) {
  const t = topic.trim() || 'فكرتك';
  if (kind === 'title') return [`${t} — اللي محدش قاله`, `جربت ${t} وحصل كده`, `${t} في دقيقة`, `أسرار ${t}`, `ليه ${t} مهم؟`, `${t}: البداية الصح`, `أكبر غلط في ${t}`, `${t} من الصفر`].join('\n');
  if (kind === 'desc') return `في الفيديو ده بنتكلم عن ${t} بطريقة بسيطة وسريعة.\nهنشوف أهم النقط، والأخطاء الشائعة، وإزاي تبدأ صح من أول خطوة.\nلو عجبك الفيديو اعمل لايك واشترك في القناة.`;
  if (kind === 'tags') return `#${t.replace(/\s+/g, '_')} #مشهد #فيديوهات #مصر #تعليم #نصايح #shorts #explore #fyp #egypt`;
  if (kind === 'script') return `مشهد 1: (كلوز أب) «${t}» — سؤال يشد المشاهد.\nمشهد 2: (لقطة واسعة) نشرح الفكرة في جملتين.\nمشهد 3: (نص على الشاشة) 3 نقط سريعة.\nمشهد 4: (كلوز أب) الخلاصة + دعوة للمتابعة.`;
  return `1) ${t} من زاوية شخصية\n2) تجربة عملية قصيرة\n3) 3 أخطاء شائعة\n4) قبل/بعد\n5) سؤال للجمهور\n6) تلخيص في 15 ثانية`;
}

// ---------- voice ----------
export function speak(text, lang = 'ar-EG') {
  if (!('speechSynthesis' in window)) { toast('المتصفح مش بيدعم النطق'); return false; }
  window.speechSynthesis.cancel();
  const u = new SpeechSynthesisUtterance(text);
  const voices = window.speechSynthesis.getVoices();
  const ar = voices.find((v) => v.lang?.toLowerCase().startsWith('ar'));
  if (ar) u.voice = ar;
  u.lang = ar ? ar.lang : lang;
  u.rate = 1;
  window.speechSynthesis.speak(u);
  return true;
}

// ---------- assistant intent ----------
export function parseIntent(text) {
  const t = (text || '').toLowerCase();
  if (/صور|صورة|ارسم|أرسم|اعمل لي صورة|ولّد/.test(t)) return 'image';
  if (/اكتب|عنوان|وصف|وسوم|هاشتاج|سكريبت|أفكار/.test(t)) return 'write';
  if (/صوت|اتكلم|نطق|اسمع/.test(t)) return 'voice';
  return 'write';
}

// ---------- panel ----------
export function panelAI(body) {
  body.innerHTML = `
    <div class="sec-title">${icon('sparkles')} المساعد — اطلب وهو ينفّذ</div>
    <div class="ai-ask">
      <input id="aiAsk" placeholder="مثال: اعمل صورة قطة أنمي على السطح">
      <button class="btn primary sm" id="aiGo">نفّذ</button>
    </div>
    <div class="hint mt8">يفهم طلبات الصور والكتابة والنطق وينفذها فورًا.</div>

    <div class="sec-title mt16">توليد صور</div>
    <textarea id="imgPrompt" rows="2" placeholder="وصف الصورة بالعربي..."></textarea>
    <div class="chips mt8" id="sizeChips">${SIZES.map((s) => `<button class="chip ${s.id === state.size ? 'on' : ''}" data-s="${s.id}">${s.name}</button>`).join('')}</div>
    <div class="chips mt8" id="styleChips">${STYLES.map((s) => `<button class="chip ${s.id === state.style ? 'on' : ''}" data-st="${esc(s.id)}">${esc(s.name)}</button>`).join('')}</div>
    <button class="btn primary mt8" id="genImg">${icon('image')} ولّد الصورة</button>
    <div id="imgOut" class="ai-out"></div>

    <div class="sec-title mt16">اكتب لي</div>
    <input id="wTopic" placeholder="موضوع الفيديو...">
    <div class="chips mt8" id="kindChips">${CONTENT_KINDS.map((k) => `<button class="chip ${k.id === 'title' ? 'on' : ''}" data-k="${k.id}">${k.name}</button>`).join('')}</div>
    <button class="btn mt8" id="genTxt">${icon('text')} اكتب</button>
    <textarea id="txtOut" rows="6" class="mt8" placeholder="النتيجة هتظهر هنا..."></textarea>
    <div class="row mt8">
      <button class="btn sm" id="txtCopy">نسخ</button>
      <button class="btn sm" id="txtClip">أضف كنص في الفيديو</button>
    </div>

    <div class="sec-title mt16">صوت (نطق عربي)</div>
    <textarea id="ttsText" rows="3" placeholder="اكتب الكلام اللي عايز تسمعه..."></textarea>
    <div class="row mt8">
      <button class="btn sm" id="ttsPlay">${icon('volume')} اسمع</button>
      <button class="btn sm" id="ttsStop">إيقاف</button>
    </div>
    <div class="hint mt8">النطق بيشتغل من صوت الجهاز (مجاني). لو عايز تحطه في الفيديو، سجّله من الميكروفون أو ارفع ملف صوت.</div>
  `;

  const $ = (id) => body.querySelector('#' + id);
  let kind = 'title';

  body.querySelectorAll('#sizeChips .chip').forEach((c) => {
    c.onclick = () => { state.size = c.dataset.s; body.querySelectorAll('#sizeChips .chip').forEach((x) => x.classList.toggle('on', x === c)); };
  });
  body.querySelectorAll('#styleChips .chip').forEach((c) => {
    c.onclick = () => { state.style = c.dataset.st; body.querySelectorAll('#styleChips .chip').forEach((x) => x.classList.toggle('on', x === c)); };
  });
  body.querySelectorAll('#kindChips .chip').forEach((c) => {
    c.onclick = () => { kind = c.dataset.k; body.querySelectorAll('#kindChips .chip').forEach((x) => x.classList.toggle('on', x === c)); };
  });

  $('genImg').onclick = () => doImage($('imgPrompt').value);
  $('genTxt').onclick = () => doWrite($('wTopic').value, kind);
  $('txtCopy').onclick = () => { navigator.clipboard?.writeText($('txtOut').value); toast('اتنسخ'); };
  $('txtClip').onclick = () => {
    const v = $('txtOut').value.trim();
    if (!v) return toast('مفيش نص');
    addTextClip(v.slice(0, 400), S.time);
    renderAt(S.time);
    toast('اتضاف كنص');
  };
  $('ttsPlay').onclick = () => speak($('ttsText').value || 'أهلاً بيك في مشهد');
  $('ttsStop').onclick = () => window.speechSynthesis?.cancel();
  $('aiGo').onclick = () => runAssistant($('aiAsk').value);
  $('aiAsk').addEventListener('keydown', (e) => { if (e.key === 'Enter') runAssistant($('aiAsk').value); });

  renderResults();

  async function runAssistant(text) {
    const q = (text || '').trim();
    if (!q) return;
    const intent = parseIntent(q);
    if (intent === 'image') {
      const clean = q.replace(/^(اعمل|أعمل|ارسم|أرسم|ولّد|ولد)\s*(لي|لى)?\s*(صورة|صور)?\s*/i, '').trim() || q;
      $('imgPrompt').value = clean;
      await doImage(clean);
    } else if (intent === 'voice') {
      $('ttsText').value = q.replace(/^(اتكلم|انطق|اسمع)\s*/i, '');
      speak($('ttsText').value);
    } else {
      $('wTopic').value = q.replace(/^(اكتب|اكتبلي|اكتب لي)\s*/i, '').trim() || q;
      await doWrite($('wTopic').value, kind);
    }
  }

  async function doImage(prompt) {
    const p = (prompt || '').trim();
    if (!p) return toast('اكتب وصف الصورة');
    if (state.busy) return toast('استنى الصورة اللي قبلها');
    state.busy = true;
    $('imgOut').innerHTML = `<div class="ai-loading"><span class="spinner-sm"></span> جاري توليد الصورة...</div>`;
    try {
      const res = await generateImage(p, state.size, state.style);
      const url = URL.createObjectURL(res.blob);
      state.results.unshift({ url, blob: res.blob, prompt: p, en: res.promptEN, size: res.size });
      state.results = state.results.slice(0, 8);
      renderResults();
      toast('الصورة جاهزة');
    } catch (e) {
      $('imgOut').innerHTML = `<div class="ai-err">${esc(e.message || 'فشل التوليد')}</div>`;
    }
    state.busy = false;
  }

  function renderResults() {
    const out = $('imgOut');
    if (!state.results.length) { out.innerHTML = '<div class="hint mt8">مفيش صور لسه — اكتب وصف واضغط ولّد.</div>'; return; }
    out.innerHTML = '<div class="ai-grid"></div>';
    const grid = out.querySelector('.ai-grid');
    state.results.forEach((r, i) => {
      const d = document.createElement('div');
      d.className = 'ai-item';
      d.innerHTML = `<img src="${r.url}" alt=""><div class="ai-btns">
          <button data-add title="أضف للتايم لاين">${icon('plus')}</button>
          <button data-dl title="تحميل">${icon('download')}</button>
        </div>`;
      d.querySelector('[data-add]').onclick = async () => {
        const file = new File([r.blob], `AI-${i + 1}.jpg`, { type: r.blob.type || 'image/jpeg' });
        const [rec] = await addFiles([file]);
        if (rec) { addMediaClip(rec.id, S.time); renderAt(S.time); toast('اتضافت للتايم لاين'); }
      };
      d.querySelector('[data-dl]').onclick = () => {
        const a = document.createElement('a');
        a.href = r.url; a.download = `mashhad-ai-${i + 1}.jpg`; a.click();
      };
      grid.appendChild(d);
    });
  }

  async function doWrite(topic, k) {
    const t = (topic || '').trim();
    if (!t) return toast('اكتب الموضوع');
    $('txtOut').value = '... جاري الكتابة';
    try {
      const res = await writeContent(t, k);
      $('txtOut').value = res;
    } catch (e) {
      $('txtOut').value = localContent(t, k);
    }
  }
}
