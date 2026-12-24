// ===== مشهد — upload / studio / library / settings / admin / auth =====
import {
  supabase, state, SUPABASE_URL, SUPABASE_ANON, esc, icon, fmtDur, fmtNum, fmtViews, timeAgo, fmtDate,
  avatarHtml, thumbUrl, publicUrl, videoUrl, toast, openModal, confirmDialog, dropdownMenu, copyText,
  MAX_UPLOAD_BYTES, applyTheme, hydrateChannels, loadMe, getAuthProviders, parseYoutubeId
} from './lib.js?v=25';
import { loadAds, saveAds, currentCfg as adsCurrent } from './ads.js?v=25';
import { offlineList, offlineRemove, offlineClear, storageInfo, limitMB, setLimitMB, fmtBytes as offFmtBytes, requestPersist } from './offline.js?v=25';
import { videoCard, emptyState, CATEGORIES, deleteVideoFlow } from './views-feed.js?v=25';
import { suggestMeta, invalidatePool } from './ai.js?v=25';

// ---------- auth ----------
export async function openAuth(mode = 'login', method = 'password') {
  const providers = await getAuthProviders();
  const ext = providers.external || {};
  const googleOn = !!ext.google;
  const appleOn = !!ext.apple;

  const socialRow = (googleOn || appleOn) ? `<div class="row" style="gap:10px;margin-bottom:14px">
      ${googleOn ? `<button class="btn grow" id="googleBtn" style="justify-content:center">${icon('globe')} متابعة بجوجل</button>` : ''}
      ${appleOn ? `<button class="btn grow" id="appleBtn" style="justify-content:center">${icon('lock')} متابعة بآبل</button>` : ''}
    </div><div class="row" style="gap:10px;align-items:center;margin:0 0 14px"><div class="divider grow" style="margin:0"></div><span class="tiny muted">أو</span><div class="divider grow" style="margin:0"></div></div>` : '';

  openModal(`<h2 id="authTitle">${mode === 'login' ? 'تسجيل الدخول' : 'إنشاء حساب جديد'}</h2>
    <p class="sub">${mode === 'login' ? 'ادخل عشان تشترك وتعلّق وترفع فيديوهات' : 'حساب واحد لكل مشهد — قناتك بتتعمل تلقائي'}</p>
    <div class="chip-row" style="margin-bottom:16px">
      <button class="chip ${method === 'password' ? 'active' : ''}" data-method="password">بالباسورد</button>
      <button class="chip ${method === 'magic' ? 'active' : ''}" data-method="magic">رابط سحري / كود</button>
    </div>
    ${socialRow}
    <form id="authForm">
      ${mode === 'signup' && method === 'password' ? `<div class="field"><label>الاسم الظاهر</label><input class="input" id="aName" placeholder="اسمك أو اسم القناة" required></div>
      <div class="field"><label>اسم المستخدم (بدون مسافات)</label><input class="input" id="aUser" placeholder="mohamed" required></div>` : ''}
      <div class="field"><label>البريد الإلكتروني</label><input class="input" id="aEmail" type="email" placeholder="you@example.com" required autocomplete="email"></div>
      ${method === 'password'
        ? `<div class="field"><label>كلمة السر</label><input class="input" id="aPass" type="password" placeholder="6 حروف على الأقل" required minlength="6" autocomplete="${mode === 'login' ? 'current-password' : 'new-password'}"></div>`
        : `<div class="field"><label>هنبعتلك لينك دخول على البريد (وكود 6 أرقام كمان)</label><span class="tiny muted">مفيش باسورد — تدخل من اللينك أو تكتب الكود.</span></div>`}
      <button class="btn btn-primary btn-block" id="aSubmit" type="submit">${method === 'magic' ? 'ابعتلي لينك الدخول' : mode === 'login' ? 'دخول' : 'إنشاء الحساب'}</button>
    </form>
    <div id="otpBox" hidden style="margin-top:16px">
      <div class="field"><label>كود التحقق (6 أرقام)</label><input class="input" id="otpCode" inputmode="numeric" maxlength="6" placeholder="123456"></div>
      <button class="btn btn-primary btn-block" id="otpVerify">تأكيد الكود</button>
      <p class="tiny muted" style="margin-top:8px">لو مفيش كود في البريد: الخطة المجانية بتحدد عدد رسايل قليل في الساعة — استنى شوية أو استخدم الباسورد.</p>
    </div>
    <div class="row" style="justify-content:center;margin-top:16px;gap:6px">
      <span class="muted small">${mode === 'login' ? 'معندكش حساب؟' : 'عندك حساب؟'}</span>
      <button class="small" id="switchAuth" style="color:var(--brand-2);font-weight:800">${mode === 'login' ? 'سجّل حساب جديد' : 'ادخل بحسابك'}</button>
    </div>`, {
    onMount(m, close) {
      m.querySelectorAll('[data-method]').forEach(b => b.onclick = () => { close(); openAuth(mode, b.dataset.method); });
      m.querySelector('#switchAuth').onclick = () => { close(); openAuth(mode === 'login' ? 'signup' : 'login', method); };
      m.querySelector('#googleBtn')?.addEventListener('click', () => {
        supabase.auth.signInWithOAuth({ provider: 'google', options: { redirectTo: location.origin + location.pathname } });
      });
      m.querySelector('#appleBtn')?.addEventListener('click', () => {
        supabase.auth.signInWithOAuth({ provider: 'apple', options: { redirectTo: location.origin + location.pathname } });
      });

      const form = m.querySelector('#authForm');
      form.onsubmit = async e => {
        e.preventDefault();
        const email = m.querySelector('#aEmail').value.trim();
        const btn = m.querySelector('#aSubmit');
        btn.disabled = true; btn.textContent = 'لحظة...';
        const reset = () => { btn.disabled = false; btn.textContent = method === 'magic' ? 'ابعتلي لينك الدخول' : mode === 'login' ? 'دخول' : 'إنشاء الحساب'; };

        if (method === 'magic') {
          const { error } = await supabase.auth.signInWithOtp({ email, options: { emailRedirectTo: location.origin + location.pathname, shouldCreateUser: true } });
          reset();
          if (error) return toast(error.message, 'err');
          m.querySelector('#otpBox').hidden = false;
          toast('بعتنالك لينك وكود على البريد', 'ok');
          return;
        }

        const pass = m.querySelector('#aPass').value;
        let error;
        if (mode === 'login') {
          ({ error } = await supabase.auth.signInWithPassword({ email, password: pass }));
        } else {
          const username = (m.querySelector('#aUser').value || '').trim().replace(/\s+/g, '');
          const display = (m.querySelector('#aName').value || '').trim();
          ({ error } = await supabase.auth.signUp({ email, password: pass, options: { data: { username, display_name: display } } }));
        }
        if (error) { reset(); return toast(error.message, 'err'); }
        await loadMe();
        toast(mode === 'login' ? 'أهلاً بيك 👋' : 'تم إنشاء الحساب 🎉', 'ok');
        close();
        window.dispatchEvent(new CustomEvent('mashhad:auth'));
        if (mode === 'signup') location.hash = '#/settings?tab=channel';
      };

      m.querySelector('#otpVerify').onclick = async () => {
        const token = m.querySelector('#otpCode').value.trim();
        const email = m.querySelector('#aEmail').value.trim();
        if (!token || !email) return toast('اكتب البريد والكود', 'err');
        const { error } = await supabase.auth.verifyOtp({ email, token, type: 'email' });
        if (error) return toast(error.message, 'err');
        await loadMe();
        close();
        toast('تم الدخول ✅', 'ok');
        window.dispatchEvent(new CustomEvent('mashhad:auth'));
      };
    }
  });
}

export async function signOut() {
  await supabase.auth.signOut();
  state.me = null; state.session = null;
  toast('تم تسجيل الخروج', 'ok');
  window.dispatchEvent(new CustomEvent('mashhad:auth'));
  location.hash = '#/';
}

// ---------- upload ----------
export async function renderUpload(root) {
  if (!state.me) {
    root.innerHTML = emptyState('سجّل دخول الأول', 'لازم يكون عندك حساب عشان ترفع فيديو', 'تسجيل الدخول', '#/login', 'upload');
    return;
  }
  const params = new URLSearchParams(location.hash.split('?')[1] || '');
  root.innerHTML = `
    <h1 class="h1">رفع فيديو</h1>
    <div class="section-card" style="margin-bottom:18px">
      <h3>أضف فيديو يوتيوب</h3>
      <div class="sub">الصق لينك يوتيوب (فيديو عادي أو شورتس) — هيظهر بمشغل يوتيوب الرسمي جوه مشهد، من غير تحميل ولا رفع على التخزين.</div>
      <div class="row" style="gap:8px"><input class="input" id="ytLink" placeholder="https://www.youtube.com/watch?v=..."><button class="btn btn-primary" id="ytAdd">${icon('plus')} إضافة</button></div>
      <div class="tiny muted" id="ytHint" style="margin-top:8px"></div>
    </div>
    <div class="up-grid">
      <div>
        <div class="dropzone" id="drop">
          ${icon('upload')}
          <div style="font-weight:800;font-size:16px">اسحب الفيديو هنا أو اضغط للاختيار</div>
          <div class="muted small" style="margin-top:6px">MP4 / WebM / MOV — أقصى حجم 50 ميجا (حد الخطة المجانية) — فيديو رأسي أقل من دقيقة يتحول شورت تلقائي</div>
          <input type="file" accept="video/*" id="fileInput" hidden>
        </div>
        <div id="previewBox" hidden>
          <div class="up-preview"><video id="pv" controls playsinline></video></div>
          <div class="progress-line"><i id="upBar"></i></div>
          <div class="row spread small muted"><span id="upStatus">جاهز</span><span id="upPct">0%</span></div>
          <div class="up-steps"><div class="up-step" data-step="1"></div><div class="up-step" data-step="2"></div><div class="up-step" data-step="3"></div></div>
        </div>
      </div>
      <div>
        <div class="section-card">
          <h3>تفاصيل الفيديو</h3>
          <div class="row spread" style="margin-bottom:6px"><span class="tiny muted">اقتراحات الذكاء المحلي (من غير أي مفتاح API)</span><button type="button" class="btn btn-sm" id="suggestBtn">${icon('sparkles')} اقتراح تلقائي</button></div>
          <div class="field"><label>العنوان *</label><input class="input" id="tTitle" maxlength="200" placeholder="عنوان واضح وجذاب"></div>
          <div class="field"><label>الوصف</label><textarea class="input" id="tDesc" rows="4" placeholder="اشرح الفيديو..."></textarea></div>
          <div class="field"><label>الوسوم (بفاصلة)</label><input class="input" id="tTags" placeholder="تعليم, برمجة, مصر"></div>
          <div class="field"><label>التصنيف</label>
            <select class="input" id="tCat">${CATEGORIES.filter(c => c.id !== 'all').map(c => `<option value="${c.id}">${c.label}</option>`).join('')}</select>
          </div>
          <div class="field"><label>الخصوصية</label>
            <select class="input" id="tVis">
              <option value="public">عام — يظهر للكل وفي البحث</option>
              <option value="unlisted">غير مدرج — بالرابط بس</option>
              <option value="private">خاص — أنت بس</option>
            </select>
          </div>
          <div class="switch"><div><div class="switch-label">السماح بالتعليقات</div></div><button class="toggle on" id="tComments" data-on="1"></button></div>
          <div class="switch"><div><div class="switch-label">السماح بالتحميل</div><div class="switch-hint">لو قفلته، زرار التحميل يختفي</div></div><button class="toggle on" id="tDownload" data-on="1"></button></div>
          <button class="btn btn-primary btn-block" id="publishBtn" style="margin-top:16px" disabled>${icon('upload')} نشر الفيديو</button>
        </div>
      </div>
    </div>`;

  let file = null, duration = 0, width = 0, height = 0, thumbBlob = null;
  const drop = root.querySelector('#drop');
  const input = root.querySelector('#fileInput');
  const pv = root.querySelector('#pv');
  const bar = root.querySelector('#upBar');
  const pctEl = root.querySelector('#upPct');
  const statusEl = root.querySelector('#upStatus');
  const publishBtn = root.querySelector('#publishBtn');
  root.querySelector('#tDownload').onclick = e => {
    const b = e.currentTarget; b.dataset.on = b.dataset.on === '1' ? '0' : '1'; b.classList.toggle('on', b.dataset.on === '1');
  };
  root.querySelector('#tComments').onclick = e => {
    const b = e.currentTarget; b.dataset.on = b.dataset.on === '1' ? '0' : '1'; b.classList.toggle('on', b.dataset.on === '1');
  };

  root.querySelector('#suggestBtn').onclick = applySuggestions;

  const ytHint = root.querySelector('#ytHint');
  async function ytMeta(id) {
    const urls = [
      `https://www.youtube.com/oembed?url=${encodeURIComponent('https://www.youtube.com/watch?v=' + id)}&format=json`,
      `https://noembed.com/embed?url=${encodeURIComponent('https://www.youtube.com/watch?v=' + id)}`
    ];
    for (const u of urls) {
      try { const r = await fetch(u); if (!r.ok) continue; const j = await r.json(); if (j && j.title) return j; } catch {}
    }
    return null;
  }

  root.querySelector('#ytAdd').onclick = async () => {
    const link = root.querySelector('#ytLink').value.trim();
    const id = parseYoutubeId(link);
    if (!id) return toast('اللينك مش واضح — الصق لينك يوتيوب كامل', 'err');
    const btn = root.querySelector('#ytAdd');
    btn.disabled = true; ytHint.textContent = 'بقرا بيانات الفيديو من يوتيوب...';
    const meta = await ytMeta(id);
    const isShortLink = /\/shorts\//.test(link);
    const { data, error } = await supabase.from('videos').insert({
      owner: state.me.id,
      title: (meta?.title || 'فيديو يوتيوب ' + id).slice(0, 190),
      description: meta?.author_name ? `من قناة ${meta.author_name} على يوتيوب.` : '',
      tags: [], category: null, visibility: 'public',
      source: 'youtube', youtube_id: id,
      storage_path: null, thumbnail_path: null, duration_seconds: 0, size_bytes: 0,
      is_short: isShortLink, allow_downloads: false
    }).select('id').single();
    btn.disabled = false;
    if (error) { ytHint.textContent = ''; return toast(error.message, 'err'); }
    ytHint.textContent = meta?.title ? `تمت الإضافة: ${meta.title}` : 'تمت الإضافة';
    toast('تمت إضافة فيديو يوتيوب ✅', 'ok');
    invalidatePool();
    if (data?.id) setTimeout(() => location.hash = '#/watch/' + data.id, 700);
  };
  drop.onclick = () => input.click();
  drop.ondragover = e => { e.preventDefault(); drop.classList.add('drag'); };
  drop.ondragleave = () => drop.classList.remove('drag');
  drop.ondrop = e => { e.preventDefault(); drop.classList.remove('drag'); if (e.dataTransfer.files[0]) pick(e.dataTransfer.files[0]); };
  input.onchange = () => input.files[0] && pick(input.files[0]);

  async function pick(f) {
    if (!f.type.startsWith('video/')) return toast('اختار ملف فيديو', 'err');
    if (f.size > MAX_UPLOAD_BYTES) return toast(`الحجم ${(f.size / 1048576).toFixed(1)} ميجا — الحد ${MAX_UPLOAD_BYTES / 1048576} ميجا. اضغط الفيديو الأول (HandBrake أو أي ضاغط).`, 'err');
    file = f;
    const url = URL.createObjectURL(f);
    pv.src = url;
    root.querySelector('#previewBox').hidden = false;
    drop.hidden = true;
    await new Promise(res => { pv.onloadedmetadata = res; });
    duration = pv.duration || 0; width = pv.videoWidth; height = pv.videoHeight;
    if (!root.querySelector('#tTitle').value) root.querySelector('#tTitle').value = f.name.replace(/\.[^.]+$/, '').slice(0, 90);
    statusEl.textContent = `جاهز — ${fmtDur(duration)} • ${width}×${height} • ${(f.size / 1048576).toFixed(1)} ميجا${duration <= 61 && height > width ? ' • هيتحول لشورت' : ''}`;
    applySuggestions();
    publishBtn.disabled = false;
    thumbBlob = await captureThumb(pv, Math.min(2, duration / 3));
  }

  function applySuggestions() {
    if (!file) return;
    const sug = suggestMeta(file.name, { duration, isShort: duration > 0 && duration <= 61 && height > width, channel: state.me?.display_name || '' });
    root.querySelector('#tTitle').value = sug.title;
    root.querySelector('#tDesc').value = sug.description;
    root.querySelector('#tTags').value = sug.tags.join(', ');
    toast('تم توليد اقتراحات العنوان والوصف والوسوم', 'ok');
  }

  async function captureThumb(videoEl, at) {
    try {
      await new Promise((res, rej) => {
        const t = setTimeout(rej, 4000);
        videoEl.addEventListener('seeked', () => { clearTimeout(t); res(); }, { once: true });
        videoEl.currentTime = at;
      });
      const canvas = document.createElement('canvas');
      const w = Math.min(1280, videoEl.videoWidth);
      canvas.width = w; canvas.height = Math.round(w * videoEl.videoHeight / videoEl.videoWidth);
      canvas.getContext('2d').drawImage(videoEl, 0, 0, canvas.width, canvas.height);
      return await new Promise(r => canvas.toBlob(r, 'image/jpeg', 0.82));
    } catch { return null; }
  }

  function uploadWithProgress(path, blob, contentType) {
    return new Promise(async (resolve, reject) => {
      const { data: { session } } = await supabase.auth.getSession();
      const xhr = new XMLHttpRequest();
      xhr.open('POST', `${SUPABASE_URL}/storage/v1/object/videos/${path}`);
      xhr.setRequestHeader('Authorization', 'Bearer ' + session.access_token);
      xhr.setRequestHeader('apikey', SUPABASE_ANON);
      xhr.setRequestHeader('x-upsert', 'false');
      xhr.setRequestHeader('Content-Type', contentType || blob.type || 'video/mp4');
      xhr.upload.onprogress = e => {
        if (!e.lengthComputable) return;
        const p = Math.round((e.loaded / e.total) * 92);
        bar.style.width = p + '%'; pctEl.textContent = p + '%';
        statusEl.textContent = `جاري الرفع... ${(e.loaded / 1048576).toFixed(1)} / ${(e.total / 1048576).toFixed(1)} ميجا`;
      };
      xhr.onload = () => xhr.status < 300 ? resolve(xhr.responseText) : reject(new Error(xhr.responseText || xhr.status));
      xhr.onerror = () => reject(new Error('فشل الاتصال'));
      xhr.send(blob);
    });
  }

  publishBtn.onclick = async () => {
    const title = root.querySelector('#tTitle').value.trim();
    if (!title) return toast('اكتب عنوان الفيديو', 'err');
    if (!file) return toast('اختار فيديو الأول', 'err');
    publishBtn.disabled = true;
    const uid = state.me.id;
    const id = crypto.randomUUID();
    const ext = (file.name.split('.').pop() || 'mp4').toLowerCase().replace(/[^a-z0-9]/g, '') || 'mp4';
    const videoPath = `${uid}/${id}.${ext}`;
    let thumbPath = null;
    try {
      root.querySelector('[data-step="1"]').classList.add('active');
      await uploadWithProgress(videoPath, file);
      bar.style.width = '95%'; pctEl.textContent = '95%';
      root.querySelector('[data-step="1"]').classList.add('done');
      root.querySelector('[data-step="1"]').classList.remove('active');
      root.querySelector('[data-step="2"]').classList.add('active');
      statusEl.textContent = 'جاري تجهيز الصورة المصغرة...';
      if (thumbBlob) {
        thumbPath = `${uid}/thumbs/${id}.jpg`;
        const { error: te } = await supabase.storage.from('media').upload(thumbPath, thumbBlob, { contentType: 'image/jpeg', upsert: false });
        if (te) { console.warn(te); thumbPath = null; }
      }
      root.querySelector('[data-step="2"]').classList.add('done');
      root.querySelector('[data-step="2"]').classList.remove('active');
      root.querySelector('[data-step="3"]').classList.add('active');
      statusEl.textContent = 'جاري حفظ بيانات الفيديو...';
      const tags = root.querySelector('#tTags').value.split(',').map(t => t.trim()).filter(Boolean).slice(0, 12);
      const isShort = duration > 0 && duration <= 61 && height > width;
      const { error } = await supabase.from('videos').insert({
        id, owner: uid, title, description: root.querySelector('#tDesc').value.trim(),
        tags, category: root.querySelector('#tCat').value, visibility: root.querySelector('#tVis').value,
        storage_path: videoPath, thumbnail_path: thumbPath, duration_seconds: Math.round(duration),
        size_bytes: file.size, mime_type: file.type || 'video/mp4', width, height, is_short: isShort,
        allow_comments: root.querySelector('#tComments').dataset.on === '1',
        allow_downloads: root.querySelector('#tDownload').dataset.on === '1'
      });
      if (error) throw error;
      bar.style.width = '100%'; pctEl.textContent = '100%';
      root.querySelector('[data-step="3"]').classList.add('done');
      statusEl.textContent = 'تم النشر ✅';
      invalidatePool();
      toast('تم نشر الفيديو 🎉', 'ok');
      setTimeout(() => location.hash = '#/watch/' + id, 600);
    } catch (e) {
      console.error(e);
      statusEl.textContent = 'فشل الرفع';
      toast('مش قادر أرفع: ' + (e.message || 'خطأ غير معروف').slice(0, 140), 'err');
      publishBtn.disabled = false;
    }
  };
}

// ---------- studio ----------
export async function renderStudio(root) {
  if (!state.me) { root.innerHTML = emptyState('سجّل دخول', 'الاستوديو لصاحب القناة بس', 'تسجيل الدخول', '#/login', 'chart'); return; }
  const { data: rows } = await supabase.rpc('studio_overview', { p_days: 28 });
  const { data: cstats } = await supabase.rpc('channel_stats', { p_channel: state.me.id });
  const st = (cstats && cstats[0]) || { videos: 0, views: 0, subscribers: 0 };
  const videos = rows || [];
  const totalLikes = videos.reduce((a, v) => a + (v.likes || 0), 0);
  const totalComments = videos.reduce((a, v) => a + (v.comments_count || 0), 0);
  const watchMinutes = videos.reduce((a, v) => a + (Number(v.avg_seconds || 0) * Number(v.views || 0)) / 60, 0);
  const avgCompletion = videos.length ? videos.reduce((a, v) => a + Number(v.completion_rate || 0), 0) / videos.length : 0;
  const avgSkip = videos.length ? videos.reduce((a, v) => a + Number(v.skip_rate || 0), 0) / videos.length : 0;

  root.innerHTML = `
    <div class="row spread row-wrap" style="margin-bottom:6px">
      <h1 class="h1" style="margin:0">استوديو المنشئ</h1>
      <a class="btn btn-primary" href="#/upload">${icon('plus')} فيديو جديد</a>
    </div>
    <p class="muted small" style="margin:0 0 18px">أرقام حقيقية من قاعدة البيانات — بتتحدّث مع كل مشاهدة وإشارة.</p>
    <div class="stat-grid">
      <div class="stat"><div class="sval">${fmtNum(st.views)}</div><div class="slabel">إجمالي المشاهدات</div><div class="sdelta">${videos.length} فيديو منشور</div></div>
      <div class="stat"><div class="sval">${fmtNum(st.subscribers)}</div><div class="slabel">المشتركون</div><div class="sdelta">${fmtNum(totalLikes)} لايك</div></div>
      <div class="stat"><div class="sval">${Math.round(watchMinutes)}</div><div class="slabel">دقايق مشاهدة تقديرية</div><div class="sdelta">متوسط إكمال ${Math.round(avgCompletion * 100)}%</div></div>
      <div class="stat"><div class="sval">${Math.round(avgSkip * 100)}%</div><div class="slabel">متوسط التخطي</div><div class="sdelta">${fmtNum(totalComments)} تعليق</div></div>
    </div>
    <h2 class="h2">فيديوهاتي</h2>
    <div class="table-wrap"><table class="tbl">
      <thead><tr><th>الفيديو</th><th>الظهور</th><th>مشاهدات</th><th>لايكات</th><th>تعليقات</th><th>تحميلات</th><th>إكمال</th><th>تخطي</th><th>متوسط المشاهدة</th><th>النشر</th><th></th></tr></thead>
      <tbody>${videos.length ? videos.map(v => `<tr>
        <td style="max-width:280px"><a href="#/watch/${v.video_id}" style="font-weight:700">${esc(v.title)}</a>${v.source === 'youtube' ? ' <span class="tag-pill">يوتيوب</span>' : ''}</td>
        <td><span class="tag-pill ${v.visibility === 'public' ? 'pub' : v.visibility === 'unlisted' ? 'unl' : 'priv'}">${v.visibility === 'public' ? 'عام' : v.visibility === 'unlisted' ? 'غير مدرج' : 'خاص'}</span></td>
        <td>${fmtNum(v.views)}</td><td>${fmtNum(v.likes)}</td><td>${fmtNum(v.comments_count)}</td>
        <td>${fmtNum(v.downloads)}</td>
        <td><div class="row" style="gap:8px"><div class="bar"><i style="width:${Math.round(Number(v.completion_rate || 0) * 100)}%"></i></div><span class="tiny muted">${Math.round(Number(v.completion_rate || 0) * 100)}%</span></div></td>
        <td>${Math.round(Number(v.skip_rate || 0) * 100)}%</td>
        <td>${fmtDur(v.avg_seconds)}</td>
        <td class="tiny muted">${fmtDate(v.published_at)}</td>
        <td><button class="icon-btn" data-vedit="${v.video_id}">${icon('more')}</button></td>
      </tr>`).join('') : `<tr><td colspan="11" class="muted" style="text-align:center;padding:26px">مفيش فيديوهات لسه — ابدأ برفع واحد</td></tr>`}</tbody>
    </table></div>
    <div class="card" style="margin-top:18px">
      <h3 style="margin:0 0 8px">إزاي بتتحسب الأرقام؟</h3>
      <p class="muted small" style="margin:0">الإكمال = نسبة الجلسات اللي وصلت لآخر 8% من الفيديو. التخطي = جلسات سابت الفيديو قبل 10%. متوسط المشاهدة = متوسط الثواني المشاهدة لكل جلسة. كل دي إشارات بتغذي التوصيات (تقدر تعدّل أوزانها من لوحة التحكم).</p>
    </div>`;

  const map = new Map(videos.map(v => [v.video_id, v]));
  root.querySelectorAll('[data-vedit]').forEach(b => b.onclick = async () => {
    const { data: v } = await supabase.from('videos').select('*').eq('id', b.dataset.vedit).maybeSingle();
    if (!v) return;
    dropdownMenu(b, [
      { icon: 'eye', label: 'فتح الفيديو', onClick: () => location.hash = '#/watch/' + v.id },
      { icon: 'edit', label: 'تعديل البيانات', onClick: () => editVideoModal(v) },
      { icon: 'share', label: 'نسخ الرابط', onClick: () => copyText(location.origin + location.pathname + '#/watch/' + v.id).then(ok => toast(ok ? 'تم النسخ' : 'فشل', ok ? 'ok' : 'err')) },
      { sep: true },
      { icon: 'trash', label: 'حذف', onClick: () => deleteVideoFlow(v) }
    ]);
  });

  const editId = new URLSearchParams(location.hash.split('?')[1] || '').get('edit');
  if (editId) {
    const { data: v } = await supabase.from('videos').select('*').eq('id', editId).maybeSingle();
    if (v) editVideoModal(v);
  }
}

function editVideoModal(v) {
  openModal(`<h2>تعديل الفيديو</h2><p class="sub">${esc(v.title)}</p>
    <div class="field"><label>العنوان</label><input class="input" id="eTitle" value="${esc(v.title)}"></div>
    <div class="field"><label>الوصف</label><textarea class="input" id="eDesc" rows="4">${esc(v.description || '')}</textarea></div>
    <div class="field"><label>الوسوم (بفاصلة)</label><input class="input" id="eTags" value="${esc((v.tags || []).join(', '))}"></div>
    <div class="field"><label>التصنيف</label><select class="input" id="eCat">${CATEGORIES.filter(c => c.id !== 'all').map(c => `<option value="${c.id}" ${v.category === c.id ? 'selected' : ''}>${c.label}</option>`).join('')}</select></div>
    <div class="field"><label>الخصوصية</label><select class="input" id="eVis">
      ${[['public', 'عام'], ['unlisted', 'غير مدرج'], ['private', 'خاص']].map(([k, l]) => `<option value="${k}" ${v.visibility === k ? 'selected' : ''}>${l}</option>`).join('')}
    </select></div>
    <div class="switch"><div><div class="switch-label">السماح بالتعليقات</div></div><button class="toggle ${v.allow_comments ? 'on' : ''}" id="eComments" data-on="${v.allow_comments ? '1' : '0'}"></button></div>
    <div class="switch"><div><div class="switch-label">السماح بالتحميل</div></div><button class="toggle ${v.allow_downloads !== false ? 'on' : ''}" id="eDownload" data-on="${v.allow_downloads !== false ? '1' : '0'}"></button></div>
    <div class="modal-actions"><button class="btn btn-primary" id="eSave">حفظ</button><button class="btn" data-close>إلغاء</button></div>`, {
    onMount(m, close) {
      m.querySelector('#eDownload').onclick = e => {
        const b = e.currentTarget; b.dataset.on = b.dataset.on === '1' ? '0' : '1'; b.classList.toggle('on', b.dataset.on === '1');
      };
      m.querySelector('#eComments').onclick = e => {
        const b = e.currentTarget; b.dataset.on = b.dataset.on === '1' ? '0' : '1'; b.classList.toggle('on', b.dataset.on === '1');
      };
      m.querySelector('#eSave').onclick = async () => {
        const patch = {
          title: m.querySelector('#eTitle').value.trim(),
          description: m.querySelector('#eDesc').value.trim(),
          tags: m.querySelector('#eTags').value.split(',').map(t => t.trim()).filter(Boolean).slice(0, 12),
          category: m.querySelector('#eCat').value,
          visibility: m.querySelector('#eVis').value,
          allow_comments: m.querySelector('#eComments').dataset.on === '1',
          allow_downloads: m.querySelector('#eDownload').dataset.on === '1'
        };
        const { error } = await supabase.from('videos').update(patch).eq('id', v.id);
        if (error) return toast(error.message, 'err');
        toast('تم الحفظ', 'ok'); close(); location.reload();
      };
    }
  });
}

// ---------- library ----------
export async function renderLibrary(root, params) {
  if (!state.me) { root.innerHTML = emptyState('سجّل دخول', 'مكتبتك (سجل المشاهدة، المحفوظات، القوائم) بتتحفظ في حسابك', 'تسجيل الدخول', '#/login', 'library'); return; }
  const tab = params.get('tab') || 'history';
  const { data: playlists } = await supabase.from('playlists').select('*').eq('owner', state.me.id).order('created_at');
  const tabs = [['history', 'سجل المشاهدة'], ['watch_later', 'مشاهدة لاحقًا'], ['liked', 'أعجبني'], ['saved', 'المحفوظات'], ['offline', 'المنزّل'], ['playlists', 'قوائمي']];
  root.innerHTML = `
    <h1 class="h1">مكتبتي</h1>
    <div class="chip-row">${tabs.map(([k, l]) => `<a class="chip ${tab === k ? 'active' : ''}" href="#/library?tab=${k}">${l}</a>`).join('')}</div>
    <div id="libBody"></div>`;
  const body = root.querySelector('#libBody');

  if (tab === 'playlists') {
    body.innerHTML = `<div class="grid compact">${(playlists || []).map(p => `<a class="vcard" href="#/playlist/${p.id}">
      <div class="vthumb" style="display:grid;place-items:center;background:var(--surface-2);color:var(--muted)">${icon(p.kind === 'watch_later' ? 'clock' : p.kind === 'liked' ? 'like' : p.kind === 'saved' ? 'save' : 'playlist')}</div>
      <div class="vtitle">${esc(p.title)}</div><div class="vsub">${p.visibility === 'public' ? 'عامة' : 'خاصة'}</div></a>`).join('')}
      <button class="vcard" id="newPlaylist" style="border:1px dashed var(--line-strong);border-radius:14px;padding:24px;align-items:center;justify-content:center;gap:8px">
        ${icon('plus')}<span class="small" style="font-weight:700">قائمة جديدة</span></button></div>`;
    body.querySelector('#newPlaylist').onclick = () => openModal(`<h2>قائمة جديدة</h2>
      <div class="field"><label>الاسم</label><input class="input" id="plTitle" placeholder="مثلاً: كورسات برمجة"></div>
      <div class="field"><label>الخصوصية</label><select class="input" id="plVis"><option value="private">خاصة</option><option value="public">عامة</option></select></div>
      <div class="modal-actions"><button class="btn btn-primary" id="plCreate">إنشاء</button><button class="btn" data-close>إلغاء</button></div>`, {
      onMount(m, close) {
        m.querySelector('#plCreate').onclick = async () => {
          const title = m.querySelector('#plTitle').value.trim();
          if (!title) return;
          await supabase.from('playlists').insert({ owner: state.me.id, title, visibility: m.querySelector('#plVis').value });
          close(); location.reload();
        };
      }
    });
    return;
  }

  if (tab === 'offline') {
    const rows = await offlineList();
    const info = await storageInfo();
    const pct = info.limitBytes ? Math.min(100, info.offlineBytes / info.limitBytes * 100) : 0;
    body.innerHTML = `<div class="section-card">
      <div class="row" style="justify-content:space-between;align-items:center;flex-wrap:wrap;gap:10px">
        <div><h3 style="margin:0">المنزّل</h3><div class="sub">فيديوهات محفوظة جوه المتصفح — بتشتغل من غير نت</div></div>
        <div class="row" style="gap:8px">
          <button class="btn btn-sm" id="offPersist">تخزين دائم</button>
          <button class="btn btn-sm" id="offClear">مسح الكل</button>
        </div>
      </div>
      <div class="tiny muted" style="margin-top:10px">${offFmtBytes(info.offlineBytes)} من ${offFmtBytes(info.limitBytes)} • ${rows.length} فيديو</div>
      <div class="off-bar"><i style="width:${pct.toFixed(1)}%"></i></div>
      <div class="row" style="gap:10px;margin-top:12px;align-items:center;flex-wrap:wrap">
        <label class="tiny muted">أقصى مساحة (ميجا)</label>
        <input class="input" id="offLimit" type="number" min="50" step="50" value="${limitMB()}" style="max-width:130px">
        <button class="btn btn-sm" id="offSaveLimit">حفظ</button>
        <span class="tiny muted">لما توصل للحد، بمسح الأقدم لوحده.</span>
      </div>
    </div>
    <div id="offList"></div>`;
    const list = body.querySelector('#offList');
    if (!rows.length) {
      list.innerHTML = emptyState('مفيش حاجة منزّلة', 'اضغط «تنزيل للمشاهدة أوفلاين» في أي فيديو وهيظهر هنا', 'اتفرج على فيديو', '#/', 'download');
    } else {
      list.innerHTML = rows.map(r => {
        const poster = r.poster ? URL.createObjectURL(r.poster) : '';
        return `<div class="off-row">
          ${poster ? `<img src="${poster}" alt="">` : '<div style="width:104px;height:58px;border-radius:8px;background:#000"></div>'}
          <div class="grow">
            <a href="#/watch/${r.id}" style="font-weight:700;font-size:14px">${esc(r.title)}</a>
            <div class="tiny muted" style="margin-top:4px">${esc(r.channel || '')} • ${offFmtBytes(r.size)} • ${timeAgo(new Date(r.savedAt).toISOString())}</div>
          </div>
          <a class="btn btn-sm" href="#/watch/${r.id}">تشغيل</a>
          <button class="btn btn-sm" data-deloff="${r.id}">مسح</button>
        </div>`;
      }).join('');
      list.querySelectorAll('[data-deloff]').forEach(b => b.onclick = async () => {
        await offlineRemove(b.dataset.deloff);
        renderLibrary(root, params);
      });
    }
    body.querySelector('#offClear').onclick = async () => {
      if (!confirm('مسح كل الفيديوهات المنزّلة؟')) return;
      await offlineClear(); toast('اتمسح كله', 'ok'); renderLibrary(root, params);
    };
    body.querySelector('#offSaveLimit').onclick = () => {
      setLimitMB(Number(body.querySelector('#offLimit').value));
      toast('اتحفظ الحد', 'ok'); renderLibrary(root, params);
    };
    body.querySelector('#offPersist').onclick = async () => {
      const ok = await requestPersist();
      toast(ok ? 'المتصفح وافق على التخزين الدائم' : 'المتصفح مش سامح بالتخزين الدائم — التنزيل شغال برضه بس ممكن يتمسح لو المساحة قلت', ok ? 'ok' : 'err');
    };
    return;
  }

  if (tab === 'history') {
    const { data } = await supabase.from('watch_history').select('*, videos(*, profiles!videos_owner_fkey(id,username,display_name,avatar_url))').eq('user_id', state.me.id).order('last_watched_at', { ascending: false }).limit(60);
    const rows = (data || []).map(h => ({ ...h.videos, channel: h.videos?.profiles, _pos: h.position_seconds }));
    if (!rows.length) { body.innerHTML = emptyState('سجل المشاهدة فاضي', 'أي فيديو تشغله هيظهر هنا', 'اتفرج على حاجة', '#/', 'history'); return; }
    body.innerHTML = `<div class="row spread" style="margin-bottom:12px"><span class="muted small">${rows.length} فيديو</span>
      <button class="btn btn-sm" id="clearHist">${icon('trash')} مسح السجل</button></div>
      <div class="grid">${rows.map(v => `<div><div class="vsub" style="margin-bottom:4px">شوهد ${timeAgo(v.last_watched_at || v.published_at)}${v._pos ? ' • وقفت عند ' + fmtDur(v._pos) : ''}</div>${videoCard(v)}</div>`).join('')}</div>`;
    body.querySelector('#clearHist').onclick = async () => {
      if (!await confirmDialog('مسح السجل', 'هيتشال سجل المشاهدة كله (الإشارات المجهولة تفضل في الإحصائيات).', 'مسح', true)) return;
      await supabase.from('watch_history').delete().eq('user_id', state.me.id);
      location.reload();
    };
    return;
  }

  const kind = tab === 'liked' ? 'liked' : tab === 'saved' ? 'saved' : 'watch_later';
  const pl = (playlists || []).find(p => p.kind === kind);
  if (!pl) { body.innerHTML = emptyState('القائمة مش موجودة', 'جرّب تعمل حساب جديد؟'); return; }
  const { data: items } = await supabase.from('playlist_items').select('*, videos(*, profiles!videos_owner_fkey(id,username,display_name,avatar_url))').eq('playlist_id', pl.id).order('added_at', { ascending: false });
  let rows = (items || []).map(i => ({ ...i.videos, channel: i.videos?.profiles })).filter(Boolean);
  if (kind === 'liked' && !rows.length) {
    const { data: likes } = await supabase.from('video_likes').select('*, videos(*, profiles!videos_owner_fkey(id,username,display_name,avatar_url))').eq('user_id', state.me.id).eq('value', 1).order('created_at', { ascending: false });
    rows = (likes || []).map(l => ({ ...l.videos, channel: l.videos?.profiles })).filter(Boolean);
  }
  body.innerHTML = rows.length ? `<div class="grid">${rows.map(v => videoCard(v)).join('')}</div>`
    : emptyState(kind === 'liked' ? 'مفيش فيديوهات معجبة' : 'القائمة فاضية', 'الفيديوهات اللي تحفظها هتظهر هنا', 'استكشف', '#/');
}

export async function renderPlaylist(root, params) {
  const id = params.get('id');
  const { data: pl } = await supabase.from('playlists').select('*, profiles(username,display_name,avatar_url)').eq('id', id).maybeSingle();
  if (!pl) { root.innerHTML = emptyState('القائمة مش موجودة', 'يمكن اتحذفت أو خاصة'); return; }
  const { data: items } = await supabase.from('playlist_items').select('*, videos(*, profiles!videos_owner_fkey(id,username,display_name,avatar_url))').eq('playlist_id', id).order('position');
  let rows = (items || []).map(i => ({ ...i.videos, channel: i.videos?.profiles })).filter(Boolean);
  const mine = state.me?.id === pl.owner;
  root.innerHTML = `<h1 class="h1">${esc(pl.title)}</h1>
    <p class="muted small">${rows.length} فيديو • ${pl.visibility === 'public' ? 'قائمة عامة' : 'قائمة خاصة'} ${mine ? '• قائمتك' : ''}</p>
    <div class="grid">${rows.length ? rows.map(v => videoCard(v)).join('') : emptyState('القائمة فاضية', 'ضيف فيديوهات من صفحة المشاهدة')}</div>`;
}

// ---------- settings ----------
export async function renderSettings(root, params) {
  if (!state.me) { root.innerHTML = emptyState('سجّل دخول', 'إعدادات الحساب والقناة محتاجة تسجيل دخول', 'تسجيل الدخول', '#/login', 'settings'); return; }
  const tab = params.get('tab') || 'account';
  const me = state.me;
  const tabs = [['account', 'الحساب'], ['channel', 'القناة'], ['ai', 'الذكاء'], ['appearance', 'المظهر'], ['playback', 'التشغيل'], ['notifications', 'الإشعارات'], ['moderation', 'التعليقات']];
  root.innerHTML = `<h1 class="h1">الإعدادات</h1>
    <div class="settings-grid">
      <div class="settings-nav">${tabs.map(([k, l]) => `<a class="${tab === k ? 'active' : ''}" href="#/settings?tab=${k}">${l}</a>`).join('')}</div>
      <div id="setBody"></div>
    </div>`;
  const body = root.querySelector('#setBody');

  if (tab === 'account') {
    body.innerHTML = `<div class="section-card">
        <h3>بيانات الحساب</h3><div class="sub">بريدك وكلمة السر بتاعتك</div>
        <div class="field"><label>البريد الإلكتروني</label><input class="input" value="${esc(state.session?.user?.email || '')}" disabled></div>
        <div class="field"><label>الاسم الظاهر</label><input class="input" id="sName" value="${esc(me.display_name)}"></div>
        <div class="field"><label>اسم المستخدم (الرابط: #/c/اسمك)</label><input class="input" id="sUser" value="${esc(me.username)}"></div>
        <button class="btn btn-primary" id="saveAccount">حفظ</button>
      </div>
      <div class="section-card">
        <h3>كلمة السر</h3><div class="sub">غيّرها من وقت للتاني</div>
        <div class="field"><label>كلمة سر جديدة</label><input class="input" id="sPass" type="password" placeholder="6 حروف على الأقل"></div>
        <button class="btn" id="savePass">تغيير كلمة السر</button>
      </div>
      <div class="section-card">
        <h3>الجلسة</h3><div class="sub">تسجيل الخروج من الجهاز ده</div>
        <button class="btn btn-danger" id="signOutBtn">${icon('logout')} تسجيل الخروج</button>
      </div>`;
    body.querySelector('#saveAccount').onclick = async () => {
      const display_name = body.querySelector('#sName').value.trim();
      const username = body.querySelector('#sUser').value.trim().replace(/\s+/g, '');
      const { error } = await supabase.from('profiles').update({ display_name, username }).eq('id', me.id);
      if (error) return toast(error.message.includes('duplicate') ? 'اسم المستخدم محجوز' : error.message, 'err');
      await loadMe(); toast('تم الحفظ', 'ok');
    };
    body.querySelector('#savePass').onclick = async () => {
      const p = body.querySelector('#sPass').value;
      if (p.length < 6) return toast('6 حروف على الأقل', 'err');
      const { error } = await supabase.auth.updateUser({ password: p });
      toast(error ? error.message : 'تم تغيير كلمة السر', error ? 'err' : 'ok');
    };
    body.querySelector('#signOutBtn').onclick = signOut;
    return;
  }

  if (tab === 'channel') {
    body.innerHTML = `<div class="section-card">
        <h3>هوية القناة</h3><div class="sub">الصورة والبانر والوصف والروابط</div>
        <div class="row" style="gap:16px;margin-bottom:16px">
          ${avatarHtml(me, 76)}
          <div><label class="btn btn-sm">${icon('cam')} تغيير الصورة<input type="file" accept="image/*" id="avFile" hidden></label></div>
        </div>
        <div class="field"><label>بانر القناة</label>
          <div style="height:120px;border-radius:14px;overflow:hidden;background:var(--brand-grad);margin-bottom:8px">${me.banner_url ? `<img src="${esc(me.banner_url)}" style="width:100%;height:100%;object-fit:cover">` : ''}</div>
          <label class="btn btn-sm">${icon('cam')} تغيير البانر<input type="file" accept="image/*" id="bnFile" hidden></label>
        </div>
        <div class="field"><label>وصف القناة</label><textarea class="input" id="sBio" rows="3">${esc(me.bio || '')}</textarea></div>
        <div class="field"><label>روابط (اسم | رابط) — كل رابط في سطر</label>
          <textarea class="input" id="sLinks" rows="2" placeholder="تيك توك | https://tiktok.com/@me">${esc((me.links || []).map(l => `${l.label} | ${l.url}`).join('\n'))}</textarea></div>
        <button class="btn btn-primary" id="saveChannel">حفظ</button>
        <div class="divider"></div>
        <a class="btn btn-sm" href="#/c/${esc(me.username)}">${icon('eye')} عرض القناة</a>
      </div>`;
    const uploadImage = async (file, kind) => {
      if (!file) return null;
      if (file.size > 5 * 1024 * 1024) { toast('الصورة أكبر من 5 ميجا', 'err'); return null; }
      const path = `${me.id}/${kind}-${Date.now()}.${(file.name.split('.').pop() || 'jpg').toLowerCase()}`;
      const { error } = await supabase.storage.from('media').upload(path, file, { contentType: file.type, upsert: true });
      if (error) { toast(error.message, 'err'); return null; }
      return publicUrl('media', path);
    };
    body.querySelector('#avFile').onchange = async e => {
      const url = await uploadImage(e.target.files[0], 'avatar');
      if (!url) return;
      await supabase.from('profiles').update({ avatar_url: url }).eq('id', me.id);
      await loadMe(); toast('تم تغيير الصورة', 'ok'); renderSettings(root, params);
    };
    body.querySelector('#bnFile').onchange = async e => {
      const url = await uploadImage(e.target.files[0], 'banner');
      if (!url) return;
      await supabase.from('profiles').update({ banner_url: url }).eq('id', me.id);
      await loadMe(); toast('تم تغيير البانر', 'ok'); renderSettings(root, params);
    };
    body.querySelector('#saveChannel').onclick = async () => {
      const links = body.querySelector('#sLinks').value.split('\n').map(l => l.split('|')).filter(a => a.length === 2 && a[1].trim())
        .map(a => ({ label: a[0].trim(), url: a[1].trim() })).slice(0, 5);
      const { error } = await supabase.from('profiles').update({ bio: body.querySelector('#sBio').value.trim(), links }).eq('id', me.id);
      if (error) return toast(error.message, 'err');
      await loadMe(); toast('تم حفظ القناة', 'ok');
    };
    return;
  }

  if (tab === 'ai') {
    const pr = me.prefs || {};
    body.innerHTML = `<div class="section-card">
        <h3>ذكاء مشهد (شغال دلوقتي)</h3><div class="sub">كل ده بيشتغل جوه متصفحك من غير أي خدمة خارجية ومفيش أي مفتاح API</div>
        <ul class="muted small" style="line-height:2;padding-inline-start:18px;margin:0">
          <li>مساعد الشات اللي تحت على الشمال — بيفهم طلبك بالعربي ويجيب فيديوهات من الموقع.</li>
          <li>بحث بيفهم العربي: تشكيل، أ/إ/آ، ة/ه، ى/ي، مرادفات (موسيقى = أغاني)، ويتحمل غلطة حرف.</li>
          <li>اقتراح عنوان ووصف ووسوم تلقائي وقت الرفع من اسم الملف.</li>
          <li>فلترة تعليقات تلقائية (روابط مكررة، كلمات دعائية، تكرار حروف) — بتحوّلها للمراجعة.</li>
        </ul>
      </div>
      <div class="section-card">
        <h3>موديل كبير (اختياري، لسه مش مستخدم)</h3>
        <div class="sub">لو حبيت بعدين تربط موديل أقوى، تقدر تحط مفتاحه هنا. محفوظ في حسابك بس — والموقع شغال تمام دلوقتي من غير أي مفتاح.</div>
        <div class="field"><label>مفتاح الموديل (اختياري)</label>
          <input class="input" id="llmKey" type="password" placeholder="••••••••" value="${pr.llm_key ? '••••••••••••' : ''}">
          <span class="tiny muted">بيتخزن في صف حسابك. لو مش محتاجه سيبه فاضي.</span>
        </div>
        <div class="row" style="gap:8px"><button class="btn" id="saveLlm">حفظ المفتاح</button><button class="btn btn-sm" id="clearLlm">مسح</button></div>
      </div>`;
    body.querySelector('#saveLlm').onclick = async () => {
      const v = body.querySelector('#llmKey').value.trim();
      if (!v || v.startsWith('•')) return toast('اكتب مفتاح جديد أو استخدم مسح', 'err');
      await supabase.from('profiles').update({ prefs: { ...pr, llm_key: v } }).eq('id', me.id);
      await loadMe(); toast('تم الحفظ — لسه مش مستخدم في البحث', 'ok');
    };
    body.querySelector('#clearLlm').onclick = async () => {
      const next = { ...pr }; delete next.llm_key;
      await supabase.from('profiles').update({ prefs: next }).eq('id', me.id);
      await loadMe(); toast('تم المسح', 'ok'); renderSettings(root, params);
    };
    return;
  }

  if (tab === 'appearance') {
    body.innerHTML = `<div class="section-card"><h3>المظهر</h3><div class="sub">فاتح أو داكن — بيتحفظ على جهازك</div>
      <div class="row" style="gap:12px">
        <button class="btn ${state.theme === 'dark' ? 'btn-primary' : ''}" data-theme-btn="dark">${icon('moon')} داكن</button>
        <button class="btn ${state.theme === 'light' ? 'btn-primary' : ''}" data-theme-btn="light">${icon('sun')} فاتح</button>
      </div></div>`;
    body.querySelectorAll('[data-theme-btn]').forEach(b => b.onclick = async () => {
      applyTheme(b.dataset.themeBtn);
      await supabase.from('profiles').update({ theme: b.dataset.themeBtn }).eq('id', me.id);
      renderSettings(root, params);
    });
    return;
  }

  if (tab === 'playback') {
    const pb = me.playback || {};
    body.innerHTML = `<div class="section-card"><h3>التشغيل</h3><div class="sub">إعدادات المشغل الافتراضية</div>
      <div class="switch"><div><div class="switch-label">تشغيل تلقائي</div><div class="switch-hint">يشغّل الفيديو أول ما تفتح صفحته</div></div>
        <button class="toggle ${pb.autoplay !== false ? 'on' : ''}" id="pbAuto" data-on="${pb.autoplay !== false ? 1 : 0}"></button></div>
      <div class="field" style="margin-top:16px"><label>السرعة الافتراضية</label>
        <select class="input" id="pbSpeed">${[0.5, 0.75, 1, 1.25, 1.5, 2].map(s => `<option value="${s}" ${Number(pb.speed || 1) === s ? 'selected' : ''}>${s === 1 ? 'عادي' : s + '×'}</option>`).join('')}</select></div>
      <button class="btn btn-primary" id="savePb">حفظ</button></div>`;
    body.querySelector('#pbAuto').onclick = e => { const b = e.currentTarget; b.dataset.on = b.dataset.on === '1' ? '0' : '1'; b.classList.toggle('on', b.dataset.on === '1'); };
    body.querySelector('#savePb').onclick = async () => {
      const playback = { autoplay: body.querySelector('#pbAuto').dataset.on === '1', speed: Number(body.querySelector('#pbSpeed').value), quality: 'auto' };
      await supabase.from('profiles').update({ playback }).eq('id', me.id);
      await loadMe(); toast('تم الحفظ', 'ok');
    };
    return;
  }

  if (tab === 'notifications') {
    const pr = me.prefs || {};
    body.innerHTML = `<div class="section-card"><h3>الإشعارات</h3><div class="sub">إيه اللي يوصلك جوه مشهد</div>
      <div class="switch"><div><div class="switch-label">تعليقات جديدة على فيديوهاتي</div></div><button class="toggle ${pr.notify_comments !== false ? 'on' : ''}" id="nComm" data-on="${pr.notify_comments !== false ? 1 : 0}"></button></div>
      <div class="switch"><div><div class="switch-label">مشتركين جدد</div></div><button class="toggle ${pr.notify_subs !== false ? 'on' : ''}" id="nSubs" data-on="${pr.notify_subs !== false ? 1 : 0}"></button></div>
      <button class="btn btn-primary" style="margin-top:16px" id="saveN">حفظ</button>
      <p class="muted small" style="margin-top:12px">إشعارات البريد مش مفعّلة على الخطة المجانية — الإشعارات جوه الموقع بس.</p></div>`;
    body.querySelectorAll('.toggle').forEach(t => t.onclick = () => { t.dataset.on = t.dataset.on === '1' ? '0' : '1'; t.classList.toggle('on', t.dataset.on === '1'); });
    body.querySelector('#saveN').onclick = async () => {
      const prefs = { ...pr, notify_comments: body.querySelector('#nComm').dataset.on === '1', notify_subs: body.querySelector('#nSubs').dataset.on === '1' };
      await supabase.from('profiles').update({ prefs }).eq('id', me.id);
      await loadMe(); toast('تم الحفظ', 'ok');
    };
    return;
  }

  // moderation
  const pr = me.prefs || {};
  body.innerHTML = `<div class="section-card"><h3>إدارة التعليقات</h3><div class="sub">تحكم في اللي بيتنشر على فيديوهاتك</div>
    <div class="switch"><div><div class="switch-label">مراجعة قبل النشر</div><div class="switch-hint">كل تعليق جديد يفضل «بانتظار المراجعة» لحد ما توافق عليه</div></div>
      <button class="toggle ${pr.comment_review ? 'on' : ''}" id="mReview" data-on="${pr.comment_review ? 1 : 0}"></button></div>
    <button class="btn btn-primary" style="margin-top:16px" id="saveM">حفظ</button>
    <div class="divider"></div>
    <h3 style="font-size:15px">المكتومين على قناتك</h3>
    <div id="banList" class="muted small">جاري التحميل...</div></div>`;
  body.querySelector('#mReview').onclick = e => { const b = e.currentTarget; b.dataset.on = b.dataset.on === '1' ? '0' : '1'; b.classList.toggle('on', b.dataset.on === '1'); };
  body.querySelector('#saveM').onclick = async () => {
    const prefs = { ...pr, comment_review: body.querySelector('#mReview').dataset.on === '1' };
    await supabase.from('profiles').update({ prefs }).eq('id', me.id);
    await loadMe(); toast('تم الحفظ', 'ok');
  };
  const { data: bans } = await supabase.from('comment_bans').select('*, profiles!comment_bans_user_id_fkey(username,display_name)').eq('channel_id', me.id);
  const bl = body.querySelector('#banList');
  bl.innerHTML = (bans || []).length ? bans.map(b => `<div class="row spread" style="padding:6px 0"><span>${esc(b.profiles?.display_name || b.profiles?.username || 'مستخدم')}</span>
    <button class="btn btn-sm" data-unban="${b.user_id}">فك الكتم</button></div>`).join('') : 'مفيش حد مكتوم.';
  bl.querySelectorAll('[data-unban]').forEach(b => b.onclick = async () => {
    await supabase.from('comment_bans').delete().eq('channel_id', me.id).eq('user_id', b.dataset.unban);
    renderSettings(root, params);
  });
}

// ---------- admin ----------
export async function renderAdmin(root) {
  if (!state.me?.is_admin) { root.innerHTML = emptyState('مش مسموح', 'الصفحة دي للمشرفين بس', 'الرئيسية', '#/', 'lock'); return; }
  const { data: weights } = await supabase.from('algo_weights').select('*').order('key');
  const { data: pending } = await supabase.from('comments').select('*, profiles!comments_user_id_fkey(username,display_name), videos(title)').neq('status', 'published').order('created_at', { ascending: false }).limit(40);
  root.innerHTML = `<h1 class="h1">لوحة التحكم</h1>
    <div class="section-card">
      <h3>أوزان الخوارزمية</h3>
      <div class="sub">عدّل الأرقام واحفظ — التغيير بيأثر على ترتيب الصفحة الرئيسية والشورتس فورًا. جرّب وقارن.</div>
      <div style="display:grid;grid-template-columns:repeat(auto-fill,minmax(240px,1fr));gap:12px">
        ${(weights || []).map(w => `<div class="field" style="margin:0"><label>${esc(w.label_ar)} <span class="tiny muted">(${esc(w.key)})</span></label>
          <input class="input" type="number" step="0.1" data-w="${esc(w.key)}" value="${w.value}">
          <span class="tiny muted">${esc(w.hint_ar || '')}</span></div>`).join('')}
      </div>
      <div class="row" style="margin-top:16px;gap:10px"><button class="btn btn-primary" id="saveW">حفظ الأوزان</button>
        <button class="btn" id="resetW">استرجاع الافتراضي</button></div>
    </div>
    <div class="section-card">
      <h3>معاينة الترتيب الحالي</h3><div class="sub">أول 8 فيديوهات في صفحتك الرئيسية بالأوزان الحالية</div>
      <div id="preview" class="muted small">جاري...</div>
    </div>
    <div class="section-card" id="adsCard">
      <h3>الإعلانات</h3>
      <div class="sub">أماكن الإعلان بتتحدد هنا. أي مكان من غير zone أو متوقف → بيختفي من الصفحة خالص. مفيش إعلان فوق زرار التشغيل ولا popunder.</div>
      <div id="adsForm" class="muted small">جاري...</div>
    </div>
    <div class="section-card">
      <h3>الفيديوهات المخفية</h3><div class="sub">الفيديوهات اللي اتخفت مش بتظهر في الرئيسية ولا الشورتس ولا البحث ولا المساعد. اضغط «إظهار» لرجوعها.</div>
      <div id="hiddenList" class="muted small">جاري...</div>
    </div>
    <div class="section-card">
      <h3>تعليقات بانتظار المراجعة</h3><div class="sub">${(pending || []).length} تعليق</div>
      ${(pending || []).length ? pending.map(c => `<div class="comment"><div class="cbody">
        <div class="cmeta"><b>${esc(c.profiles?.display_name || 'مستخدم')}</b><span>${timeAgo(c.created_at)}</span><span class="pending-tag">${c.status}</span></div>
        <div class="ctext">${esc(c.body)}</div>
        <div class="cactions"><button data-ap="${c.id}">موافقة</button><button data-hd="${c.id}">إخفاء</button><button data-dl="${c.id}">حذف</button></div>
      </div></div>`).join('') : '<div class="muted small">مفيش تعليقات معلّقة.</div>'}
    </div>`;

  async function loadAdsForm() {
    const box = root.querySelector('#adsForm');
    if (!box) return;
    const cfg = await loadAds(true);
    const rows = [
      ['home_top', 'بانر أعلى الصفحة الرئيسية'],
      ['home_infeed', 'بانر بين صفوف الفيديوهات'],
      ['watch_side', 'بانر جنب المشغل'],
      ['watch_comments', 'إعلان بين التعليقات']
    ];
    box.innerHTML = `
      <div class="row" style="gap:14px;flex-wrap:wrap;align-items:center;margin-bottom:12px">
        <label class="row" style="gap:6px;align-items:center"><input type="checkbox" id="adsEnabled" ${cfg.enabled ? 'checked' : ''}> تشغيل الإعلانات</label>
        <label class="tiny muted">الشبكة:</label>
        <select class="input" id="adsProvider" style="max-width:180px">
          <option value="monetag" ${cfg.provider === 'monetag' ? 'selected' : ''}>Monetag</option>
          <option value="adsterra" ${cfg.provider === 'adsterra' ? 'selected' : ''}>Adsterra</option>
        </select>
      </div>
      ${rows.map(([k, label]) => `<div class="row" style="gap:10px;align-items:center;margin-bottom:8px;flex-wrap:wrap">
        <label class="row" style="gap:6px;align-items:center;min-width:230px"><input type="checkbox" data-on="${k}" ${cfg.placements[k].on ? 'checked' : ''}> ${label}</label>
        <input class="input" data-zone="${k}" placeholder="zone ID" value="${esc(cfg.placements[k].zone)}" style="max-width:280px">
      </div>`).join('')}
      <div class="row" style="gap:10px;align-items:center;margin-top:12px;flex-wrap:wrap">
        <label class="row" style="gap:6px;align-items:center"><input type="checkbox" id="interOn" ${cfg.interstitial.on ? 'checked' : ''}> Interstitial عند التنقل</label>
        <input class="input" id="interZone" placeholder="zone ID" value="${esc(cfg.interstitial.zone)}" style="max-width:220px">
        <label class="tiny muted">كل</label>
        <input class="input" id="interEvery" type="number" min="1" value="${cfg.interstitial.every}" style="max-width:90px">
        <span class="tiny muted">تنقّل</span>
      </div>
      <div class="row" style="margin-top:14px"><button class="btn btn-primary" id="adsSave">حفظ الإعدادات</button></div>`;
    box.querySelector('#adsSave').onclick = async () => {
      const next = {
        enabled: box.querySelector('#adsEnabled').checked,
        provider: box.querySelector('#adsProvider').value,
        placements: {},
        interstitial: {
          on: box.querySelector('#interOn').checked,
          zone: box.querySelector('#interZone').value.trim(),
          every: Number(box.querySelector('#interEvery').value) || 5
        }
      };
      rows.forEach(([k]) => {
        next.placements[k] = { on: box.querySelector(`[data-on="${k}"]`).checked, zone: box.querySelector(`[data-zone="${k}"]`).value.trim() };
      });
      const err = await saveAds(next);
      toast(err ? 'مش قادر أحفظ' : 'اتحفظت إعدادات الإعلانات', err ? 'err' : 'ok');
    };
  }
  loadAdsForm();

  async function loadHidden() {
    const box = root.querySelector('#hiddenList');
    if (!box) return;
    const { data } = await supabase.from('videos').select('id,title,archive_id,thumbnail_path,published_at')
      .eq('hidden', true).order('published_at', { ascending: false }).limit(60);
    if (!data || !data.length) { box.innerHTML = 'مفيش فيديوهات مخفية.'; return; }
    box.innerHTML = `<div class="grid" style="display:grid;grid-template-columns:repeat(auto-fill,minmax(200px,1fr));gap:12px">
      ${data.map(v => `<div class="section-card" style="padding:10px;margin:0">
        <div style="font-weight:700;font-size:13px;margin-bottom:6px">${esc(v.title || '')}</div>
        <div class="tiny muted" style="margin-bottom:8px">${timeAgo(v.published_at)}</div>
        <button class="btn btn-sm" data-unhide="${v.id}">إظهار</button>
      </div>`).join('')}</div>`;
    box.querySelectorAll('[data-unhide]').forEach(b => b.onclick = async () => {
      const { error } = await supabase.from('videos').update({ hidden: false }).eq('id', b.dataset.unhide);
      toast(error ? 'حصل خطأ' : 'رجعت الفيديو', error ? 'err' : 'ok');
      loadHidden();
    });
  }
  loadHidden();

  async function preview() {
    const { data } = await supabase.rpc('home_feed', { p_limit: 8, p_offset: 0, p_short: false });
    const rows = await hydrateChannels(data || []);
    document.querySelector('#preview').innerHTML = rows.length
      ? `<ol style="padding-inline-start:20px;margin:0">${rows.map(r => `<li style="margin-bottom:6px"><a href="#/watch/${r.id}">${esc(r.title)}</a> <span class="tiny muted">— ${esc(r.channel?.display_name || '')} • سكور ${Number(r.score).toFixed(2)}</span></li>`).join('')}</ol>`
      : 'مفيش فيديوهات لسه.';
  }
  preview();

  root.querySelector('#saveW').onclick = async () => {
    const inputs = [...root.querySelectorAll('[data-w]')];
    for (const i of inputs) {
      await supabase.from('algo_weights').update({ value: Number(i.value), updated_at: new Date().toISOString() }).eq('key', i.dataset.w);
    }
    toast('تم حفظ الأوزان', 'ok'); preview();
  };
  root.querySelector('#resetW').onclick = async () => {
    const defaults = { interest: 1, quality: 1.2, freshness: 0.9, explore: 0.7, seen_penalty: 6, skip_penalty: 1.5, half_life_days: 7, covisit: 1, tag_related: 1, max_per_channel: 2, daily_signal_cap: 400 };
    for (const [k, v] of Object.entries(defaults)) await supabase.from('algo_weights').update({ value: v }).eq('key', k);
    toast('تم الاسترجاع', 'ok'); renderAdmin(root);
  };
  root.querySelectorAll('[data-ap]').forEach(b => b.onclick = async () => { await supabase.from('comments').update({ status: 'published' }).eq('id', b.dataset.ap); renderAdmin(root); });
  root.querySelectorAll('[data-hd]').forEach(b => b.onclick = async () => { await supabase.from('comments').update({ status: 'hidden' }).eq('id', b.dataset.hd); renderAdmin(root); });
  root.querySelectorAll('[data-dl]').forEach(b => b.onclick = async () => { await supabase.from('comments').delete().eq('id', b.dataset.dl); renderAdmin(root); });
}

// ---------- notifications ----------
export async function renderNotifications(root) {
  if (!state.me) { root.innerHTML = emptyState('سجّل دخول', 'الإشعارات في حسابك', 'تسجيل الدخول', '#/login', 'bell'); return; }
  const { data } = await supabase.from('notifications').select('*, actor:profiles!notifications_actor_fkey(id,username,display_name,avatar_url), videos(title)').eq('user_id', state.me.id).order('created_at', { ascending: false }).limit(60);
  root.innerHTML = `<h1 class="h1">الإشعارات</h1>
    ${(data || []).length ? `<div class="table-wrap">${data.map(n => `<a class="notif-item ${n.read ? '' : 'unread'}" href="${n.video_id ? '#/watch/' + n.video_id : '#/'}" style="border-bottom:1px solid var(--line)">
      ${avatarHtml(n.actor, 36)}
      <div class="nt">${notifText(n)}<div class="tiny muted" style="margin-top:2px">${timeAgo(n.created_at)}</div></div>
    </a>`).join('')}</div>` : emptyState('مفيش إشعارات', 'لما حد يعلّق أو يشترك هتلاقي إشعار هنا', null, null, 'bell')}`;
  await supabase.from('notifications').update({ read: true }).eq('user_id', state.me.id).eq('read', false);
}

export function notifText(n) {
  const who = `<b>${esc(n.actor?.display_name || 'حد')}</b>`;
  if (n.kind === 'comment') return `${who} علّق على فيديوك: ${esc(n.body || '')}`;
  if (n.kind === 'reply') return `${who} رد عليك: ${esc(n.body || '')}`;
  if (n.kind === 'subscribe') return `${who} اشترك في قناتك`;
  if (n.kind === 'like') return `${who} عمل لايك على فيديوك`;
  return 'إشعار جديد';
}

export async function unreadCount() {
  if (!state.me) return 0;
  const { count } = await supabase.from('notifications').select('id', { count: 'exact', head: true }).eq('user_id', state.me.id).eq('read', false);
  return count || 0;
}

// ---------- about ----------
export function renderAbout(root) {
  root.innerHTML = `<div style="max-width:760px;margin:0 auto">
    <img src="assets/logo.svg" width="64" height="64" alt="مشهد">
    <h1 class="h1" style="margin-top:14px">مشهد</h1>
    <p class="muted">منصة فيديو عربية: ارفع، شوف، علّق، اشترك، وشورتس — بمحرك توصيات حقيقي بياخد في اعتباره إكمال المشاهدة، وقت المشاهدة، اللايكات، الاشتراكات، والتخطي السريع.</p>
    <div class="section-card" style="margin-top:20px">
      <h3>الحسابات والبيانات</h3>
      <p class="muted small">الحسابات بتشتغل على Supabase (بريد + كلمة سر). الفيديوهات بتتخزن على Supabase Storage. إشارات المشاهدة بتتخزن في جدول منفصل وبتستخدم في التوصيات بس.</p>
    </div>
    <div class="section-card">
      <h3>حدود الخطة المجانية</h3>
      <ul class="muted small" style="line-height:2;padding-inline-start:18px">
        <li>مساحة تخزين 1 جيجا للفيديوهات والصور (حد أقصى 50 ميجا للفيديو الواحد)</li>
        <li>5 جيجا نقل بيانات شهريًا — يعني مشاهدة محدودة في الشهر (تقريبًا ساعة فيديو 720p لكل 500–600 ميجا)</li>
        <li>المشروع بيتوقف مؤقتًا لو استهلكت الحدود، وبيرجع أول الشهر</li>
      </ul>
    </div>
  </div>`;
}
