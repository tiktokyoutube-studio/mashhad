// ===== مشهد — player with signal tracking =====
import { supabase, state, icon, esc, fmtDur, toast, publicUrl } from './lib.js?v=28';

export function createPlayer(mount, opts) {
  const { video, autoplay = true, startAt = 0, source = 'watch', showTitle = false, compact = false, onEnded } = opts;
  const src = publicUrl('videos', video.storage_path);
  const poster = video.thumbnail_path ? publicUrl('media', video.thumbnail_path) : '';

  mount.innerHTML = `
    <div class="player-wrap paused" data-pw>
      ${showTitle ? `<div class="pc-title-bar">${esc(video.title)}</div>` : ''}
      <video playsinline preload="metadata" ${poster ? `poster="${esc(poster)}"` : ''} src="${esc(src)}"></video>
      <div class="big-play"><button data-bigplay aria-label="تشغيل">${icon('play')}</button></div>
      <div class="player-controls">
        <div class="progress" data-progress>
          <div class="progress-track"><div class="progress-buf" data-buf></div><div class="progress-fill" data-fill></div></div>
          <div class="progress-knob" data-knob></div>
        </div>
        <div class="pc-row">
          <button class="pc-btn" data-play aria-label="تشغيل/إيقاف">${icon('play')}</button>
          <button class="pc-btn" data-mute aria-label="الصوت">${icon('volume')}</button>
          <div class="pc-time"><span data-cur>0:00</span> / <span data-dur>0:00</span></div>
          <div class="pc-spacer"></div>
          <button class="pc-btn" data-pip aria-label="صورة في صورة">${icon('pip')}</button>
          <button class="pc-btn" data-settings aria-label="إعدادات">${icon('settings')}</button>
          <button class="pc-btn" data-fs aria-label="ملء الشاشة">${icon('fullscreen')}</button>
        </div>
      </div>
      <div class="pc-menu" data-menu>
        <div data-panel="main">
          <div class="pc-menu-item" data-open="speed"><span>السرعة</span><span data-cur-speed>عادي</span></div>
          <div class="pc-menu-item" data-open="quality"><span>الجودة</span><span>تلقائي</span></div>
          <div class="pc-menu-item" data-toggle-mute><span>الصوت</span><span data-vol-label>مفتوح</span></div>
        </div>
        <div data-panel="speed" hidden>
          ${[0.5, 0.75, 1, 1.25, 1.5, 1.75, 2].map(s => `<div class="pc-menu-item" data-speed="${s}"><span>${s === 1 ? 'عادي' : s + '×'}</span>${s === 1 ? icon('check') : ''}</div>`).join('')}
        </div>
        <div data-panel="quality" hidden>
          <div class="pc-menu-item active"><span>تلقائي (المصدر الأصلي)</span>${icon('check')}</div>
          <div class="pc-menu-item" style="opacity:.6;font-size:12px"><span>نسخة واحدة مرفوعة — الضغط بيتم وقت الرفع</span></div>
        </div>
      </div>
    </div>`;

  const wrap = mount.querySelector('[data-pw]');
  const vid = wrap.querySelector('video');
  const fill = wrap.querySelector('[data-fill]');
  const buf = wrap.querySelector('[data-buf]');
  const knob = wrap.querySelector('[data-knob]');
  const curEl = wrap.querySelector('[data-cur]');
  const durEl = wrap.querySelector('[data-dur]');
  const playBtn = wrap.querySelector('[data-play]');
  const muteBtn = wrap.querySelector('[data-mute]');
  const menu = wrap.querySelector('[data-menu]');
  const bigPlay = wrap.querySelector('.big-play');
  const prog = wrap.querySelector('[data-progress]');

  let watched = 0, lastTick = 0, counted = false, completed = false, killed = false, lastSent = 0;
  const speedPref = Number(state.me?.playback?.speed || 1) || 1;
  vid.playbackRate = speedPref;
  wrap.querySelector('[data-cur-speed]').textContent = speedPref === 1 ? 'عادي' : speedPref + '×';

  if (startAt > 2) { vid.addEventListener('loadedmetadata', () => { vid.currentTime = Math.min(startAt, vid.duration - 2); }, { once: true }); }

  async function recordView() {
    if (counted) return;
    counted = true;
    try { await supabase.rpc('record_view', { p_video: video.id, p_session: state.sessionId, p_source: source }); } catch (e) { console.warn(e); }
  }

  function sendProgress(force = false) {
    const now = Date.now();
    if (!force && now - lastSent < 15000) return;
    lastSent = now;
    const pos = vid.currentTime || 0;
    const dur = vid.duration || video.duration_seconds || 0;
    const pct = dur ? pos / dur : 0;
    if (pct < 0.02 && watched < 3) return;
    supabase.from('watch_events').insert({
      user_id: state.me?.id || null, anon_session: state.sessionId, video_id: video.id,
      event: pct >= 0.92 ? 'complete' : 'progress', seconds: Math.round(watched), position: Math.round(pos), source
    }).then(({ error }) => { if (error) console.warn('signal', error.message); });
    if (state.me) {
      supabase.from('watch_history').upsert({
        user_id: state.me.id, video_id: video.id, position_seconds: Math.round(pos),
        watched_seconds: Math.round(watched), completed: pct >= 0.92, last_watched_at: new Date().toISOString()
      }, { onConflict: 'user_id,video_id' }).then(() => {});
    }
  }

  function syncUI() {
    const d = vid.duration || 0;
    const p = d ? (vid.currentTime / d) * 100 : 0;
    fill.style.width = p + '%';
    knob.style.insetInlineEnd = `calc(${p}% - 6px)`;
    curEl.textContent = fmtDur(vid.currentTime);
    durEl.textContent = fmtDur(d || video.duration_seconds);
    if (vid.buffered.length) {
      try { buf.style.width = (vid.buffered.end(vid.buffered.length - 1) / d) * 100 + '%'; } catch {}
    }
    const playing = !vid.paused;
    wrap.classList.toggle('paused', !playing);
    playBtn.innerHTML = icon(playing ? 'pause' : 'play');
    bigPlay.hidden = playing;
    muteBtn.innerHTML = icon(vid.muted || vid.volume === 0 ? 'mute' : 'volume');
  }

  const onTime = () => {
    if (!vid.paused) watched += Math.max(0, vid.currentTime - lastTick);
    lastTick = vid.currentTime;
    syncUI();
    sendProgress();
  };
  vid.addEventListener('timeupdate', onTime);
  vid.addEventListener('loadedmetadata', syncUI);
  vid.addEventListener('progress', syncUI);
  vid.addEventListener('play', () => { recordView(); lastTick = vid.currentTime; syncUI(); });
  vid.addEventListener('pause', () => { syncUI(); sendProgress(true); });
  vid.addEventListener('ended', () => {
    completed = true; syncUI(); sendProgress(true);
    onEnded?.();
  });
  vid.addEventListener('click', togglePlay);

  function togglePlay() {
    if (vid.paused) vid.play().catch(() => toast('المتصفح منع التشغيل التلقائي، اضغط تشغيل', 'err'));
    else vid.pause();
  }
  playBtn.onclick = e => { e.stopPropagation(); togglePlay(); };
  bigPlay.querySelector('button').onclick = e => { e.stopPropagation(); togglePlay(); };

  muteBtn.onclick = e => { e.stopPropagation(); vid.muted = !vid.muted; syncUI(); };

  // progress seeking
  function seekFromEvent(e) {
    const r = prog.getBoundingClientRect();
    const ratio = Math.min(1, Math.max(0, (r.right - e.clientX) / r.width)); // RTL: right edge = 0
    if (vid.duration) vid.currentTime = ratio * vid.duration;
    syncUI();
  }
  let dragging = false;
  prog.addEventListener('pointerdown', e => { dragging = true; prog.setPointerCapture(e.pointerId); seekFromEvent(e); });
  prog.addEventListener('pointermove', e => { if (dragging) seekFromEvent(e); });
  prog.addEventListener('pointerup', e => { dragging = false; sendProgress(true); });

  // settings menu
  wrap.querySelector('[data-settings]').onclick = e => {
    e.stopPropagation();
    menu.classList.toggle('open');
    wrap.querySelectorAll('[data-panel]').forEach(p => { p.hidden = p.dataset.panel !== 'main'; });
  };
  menu.addEventListener('click', e => {
    e.stopPropagation();
    const open = e.target.closest('[data-open]');
    if (open) { wrap.querySelectorAll('[data-panel]').forEach(p => { p.hidden = p.dataset.panel !== open.dataset.open; }); return; }
    const sp = e.target.closest('[data-speed]');
    if (sp) { vid.playbackRate = Number(sp.dataset.speed); wrap.querySelector('[data-cur-speed]').textContent = sp.dataset.speed === '1' ? 'عادي' : sp.dataset.speed + '×'; menu.classList.remove('open'); return; }
    const tm = e.target.closest('[data-toggle-mute]');
    if (tm) { vid.muted = !vid.muted; wrap.querySelector('[data-vol-label]').textContent = vid.muted ? 'مكتوم' : 'مفتوح'; syncUI(); }
  });
  document.addEventListener('click', () => menu.classList.remove('open'));

  wrap.querySelector('[data-fs]').onclick = e => {
    e.stopPropagation();
    if (document.fullscreenElement) document.exitFullscreen();
    else wrap.requestFullscreen?.().catch(() => {});
  };
  document.addEventListener('fullscreenchange', () => {
    wrap.querySelector('[data-fs]').innerHTML = icon(document.fullscreenElement ? 'exitfs' : 'fullscreen');
  });
  wrap.querySelector('[data-pip]').onclick = async e => {
    e.stopPropagation();
    try {
      if (document.pictureInPictureElement) await document.exitPictureInPicture();
      else await vid.requestPictureInPicture();
    } catch { toast('الصورة في صورة مش مدعومة هنا', 'err'); }
  };

  // keyboard
  const keyHandler = e => {
    if (['INPUT', 'TEXTAREA'].includes(document.activeElement?.tagName)) return;
    if (e.code === 'Space') { e.preventDefault(); togglePlay(); }
    else if (e.code === 'ArrowLeft') vid.currentTime += 5;
    else if (e.code === 'ArrowRight') vid.currentTime -= 5;
    else if (e.key === 'm') vid.muted = !vid.muted;
    else if (e.key === 'f') wrap.requestFullscreen?.();
    syncUI();
  };
  if (source === 'watch') document.addEventListener('keydown', keyHandler);

  if (autoplay) {
    vid.addEventListener('canplay', () => { vid.play().catch(() => {}); }, { once: true });
  }

  syncUI();

  return {
    video: vid,
    destroy() {
      killed = true;
      const dur = vid.duration || video.duration_seconds || 0;
      const pct = dur ? vid.currentTime / dur : 0;
      if (!completed && pct < 0.1 && watched > 2 && dur > 8) {
        supabase.from('watch_events').insert({
          user_id: state.me?.id || null, anon_session: state.sessionId, video_id: video.id,
          event: 'skip', seconds: Math.round(watched), position: Math.round(vid.currentTime), source
        }).then(() => {});
      } else {
        sendProgress(true);
      }
      document.removeEventListener('keydown', keyHandler);
      vid.pause(); vid.removeAttribute('src'); vid.load();
      mount.innerHTML = '';
    }
  };
}
