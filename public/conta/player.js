/* The film player: club.player.open({ id, title }, onfail). Used by /conta/, /conta/admin/ and /conta/realizador/.
   It remembers where the person stopped, on this device only. Keys: space, arrows, F, M, Escape. */
(function () {
  'use strict';
  var el = club.el, film = null, onfail = null, hide = 0, saved = 0, dragging = false, last = 0, tip = 0, loud = 1;
  var ICON = {
    play: '<path d="M7 4.5v15l12.5-7.5z" fill="currentColor" stroke="none"/>', pause: '<path d="M8 5v14M16 5v14" stroke-width="3"/>',
    back: '<path d="M4 5v5h5M4.6 10a8 8 0 1 1-.6 4"/>', fwd: '<path d="M20 5v5h-5M19.4 10a8 8 0 1 0 .6 4"/>',
    sound: '<path d="M4 9.5v5h3.5L12 18.5v-13L7.5 9.5zM15.5 9a4.2 4.2 0 0 1 0 6M18 6.5a8 8 0 0 1 0 11"/>', mute: '<path d="M4 9.5v5h3.5L12 18.5v-13L7.5 9.5zM16 9.5l5 5M21 9.5l-5 5"/>',
    full: '<path d="M4 9V4h5M15 4h5v5M20 15v5h-5M9 20H4v-5"/>', small: '<path d="M9 4v5H4M20 9h-5V4M15 20v-5h5M4 15h5v5"/>', close: '<path d="M6 6l12 12M18 6L6 18"/>'
  };
  function draw(b, name) { b.innerHTML = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + ICON[name] + '</svg>'; }
  function button(id, name, label, fn) {
    var b = el('button', { type: 'button', id: id, 'aria-label': label });
    draw(b, name); b.addEventListener('click', fn);
    return b;
  }
  function time(s) {
    s = Math.max(0, Math.floor(s || 0));
    var h = Math.floor(s / 3600), m = Math.floor(s / 60) % 60, x = ('0' + s % 60).slice(-2);
    return h ? h + ':' + ('0' + m).slice(-2) + ':' + x : m + ':' + x;
  }

  var video = el('video', { id: 'cl-video', playsInline: true, preload: 'metadata' });
  var title = el('strong', { translate: false }), msg = el('p', { id: 'cl-video-msg', role: 'status' });
  var close = button('cl-close', 'close', 'Fechar', function () { stop(); });
  var toggle = button('pl-play', 'play', 'Reproduzir', playPause);
  var bar = el('input', { type: 'range', id: 'pl-bar', min: 0, max: 1000, value: 0, step: 1, 'aria-label': 'Posição no filme' });
  var clock = el('span', { className: 'pl-clock', translate: false });
  var mute = button('pl-mute', 'sound', 'Som', silence);
  var volume = el('input', { type: 'range', id: 'pl-vol', min: 0, max: 100, value: 100, 'aria-label': 'Volume' });
  var full = button('pl-full', 'full', 'Ecrã inteiro', fullscreen);
  var again = el('button', { type: 'button', className: 'pl-again', textContent: 'Ver do início', hidden: true });
  var box = el('div', { id: 'cl-player', className: 'pl', role: 'dialog', 'aria-modal': 'true', 'aria-label': 'Filme', tabIndex: -1, hidden: true }, [
    video, el('div', { className: 'pl-wait', 'aria-hidden': 'true' }), msg,
    el('div', { className: 'pl-top' }, [title, close]),
    el('div', { className: 'pl-low' }, [again, bar, el('div', { className: 'pl-row' }, [
      toggle, button('pl-back', 'back', 'Recuar 10 segundos', function () { jump(-10); }), button('pl-fwd', 'fwd', 'Avançar 10 segundos', function () { jump(10); }),
      clock, el('span', { className: 'pl-gap' }), mute, volume, full])])
  ]);
  document.body.append(box);

  function silence() {
    if (video.muted || !video.volume) { video.muted = false; if (!video.volume) video.volume = loud; } else video.muted = true;
  }
  function begin() { box.classList.add('loading'); msg.textContent = ''; video.src = '/api/club/film/' + film.id; }
  function playPause() {
    if (video.error) begin();                          // after an error a video never plays again: load it anew, same place
    if (video.paused) { var p = video.play(); if (p) p.catch(function () { /* the visitor presses play */ }); } else video.pause();
  }
  function jump(s) { if (video.duration) { video.currentTime = Math.min(video.duration, Math.max(0, video.currentTime + s)); paint(); } }
  function isFull() { return document.fullscreenElement === box; }
  function fullscreen() {
    if (isFull()) document.exitFullscreen();
    else if (box.requestFullscreen) { var p = box.requestFullscreen(); if (p) p.catch(function () { /* refused */ }); }
    else if (video.webkitEnterFullscreen) video.webkitEnterFullscreen();        // iPhone: only the phone's own full screen exists
  }
  function paint() {
    var d = video.duration || 0, t = dragging ? bar.value / 1000 * d : video.currentTime, b = 0;
    for (var i = 0; i < video.buffered.length; i++) if (video.buffered.start(i) <= t + 1) b = Math.max(b, video.buffered.end(i));
    if (!dragging) bar.value = d ? t / d * 1000 : 0;
    bar.style.setProperty('--p', (d ? t / d * 100 : 0) + '%'); bar.style.setProperty('--b', (d ? b / d * 100 : 0) + '%');
    bar.setAttribute('aria-valuetext', time(t) + ' / ' + time(d));
    clock.textContent = time(t) + ' / ' + time(d);
  }
  // Controls go away while the film plays and nothing moves
  function wake() {
    box.classList.remove('still'); clearTimeout(hide);
    hide = setTimeout(function () { if (!video.paused && !dragging) box.classList.add('still'); }, 2800);
  }

  function places(change) {
    try {
      var all = JSON.parse(localStorage.getItem('club-place')) || {};
      if (change) { change(all); localStorage.setItem('club-place', JSON.stringify(all)); }
      return all;
    } catch (e) { return {}; }
  }
  function remember() {
    if (!film || !video.duration) return;
    var t = video.currentTime, id = film.id, keep = video.duration > 120 && t > 15 && t < video.duration - 30;
    saved = Date.now();
    places(function (all) { if (keep) all[id] = Math.floor(t); else delete all[id]; });
  }

  function open(f, fail) {
    film = f; onfail = fail; dragging = false;
    title.textContent = f.title; again.hidden = true; last = 0; clearTimeout(tip);
    box.hidden = false; begin();
    clubModal.opened(box, stop, { focus: toggle });
    wake(); playPause();
  }
  function stop() {
    if (box.hidden) return;
    remember(); clearTimeout(hide); clearTimeout(tip);
    if (isFull()) document.exitFullscreen();
    film = null; box.hidden = true; video.pause(); video.removeAttribute('src'); video.load();
    clubModal.closed(box);
  }

  video.addEventListener('loadedmetadata', function () {
    var at = film && places()[film.id];
    if (last) video.currentTime = last;
    else if (at && at < video.duration - 30) {
      video.currentTime = at; again.hidden = false;
      clearTimeout(tip); tip = setTimeout(function () { again.hidden = true; }, 8000);
    }
    paint();
  });
  again.addEventListener('click', function () { video.currentTime = 0; again.hidden = true; toggle.focus(); });
  ['play', 'pause'].forEach(function (n) { video.addEventListener(n, function () {
    draw(toggle, video.paused ? 'play' : 'pause'); toggle.setAttribute('aria-label', video.paused ? 'Reproduzir' : 'Pausa'); wake();
  }); });
  ['waiting', 'seeking'].forEach(function (n) { video.addEventListener(n, function () { box.classList.add('loading'); }); });
  ['playing', 'canplay', 'seeked', 'error'].forEach(function (n) { video.addEventListener(n, function () { box.classList.remove('loading'); }); });
  video.addEventListener('timeupdate', function () { if (!video.error && video.currentTime) last = video.currentTime; paint(); if (Date.now() - saved > 5000) remember(); });
  video.addEventListener('progress', paint);
  video.addEventListener('ended', function () { remember(); wake(); });
  video.addEventListener('volumechange', function () {
    var v = video.muted ? 0 : video.volume * 100;
    volume.value = v; volume.style.setProperty('--p', v + '%'); draw(mute, v ? 'sound' : 'mute'); mute.setAttribute('aria-pressed', String(video.muted));
  });
  volume.style.setProperty('--p', '100%');
  volume.addEventListener('input', function () { video.muted = false; video.volume = volume.value / 100; loud = video.volume || loud; });
  bar.addEventListener('input', function () { dragging = true; paint(); wake(); });
  function drop() { if (!dragging) return; dragging = false; if (video.duration) video.currentTime = bar.value / 1000 * video.duration; wake(); }
  // `change` doesn't come when the bar is let go where it started
  ['change', 'pointerup', 'pointercancel', 'blur'].forEach(function (n) { bar.addEventListener(n, function () { setTimeout(drop, 0); }); });
  video.addEventListener('error', function () {
    if (!film || !video.getAttribute('src')) return;
    msg.textContent = 'Não foi possível abrir o filme.'; wake();
    if (onfail) onfail(film);
  });
  // Mouse: click plays or stops. Finger: the first touch only brings the controls
  var finger = false, still = false;                   // still: before this touch, because focusing also wakes the controls
  box.addEventListener('pointerdown', function (e) { finger = e.pointerType === 'touch'; still = box.classList.contains('still'); }, true);
  video.addEventListener('click', function () {
    if (!finger) return playPause();
    if (still || video.paused) wake(); else box.classList.add('still');
  });
  video.addEventListener('dblclick', function () { if (!finger) fullscreen(); });
  box.addEventListener('pointermove', function (e) { if (e.pointerType !== 'touch') wake(); });
  box.addEventListener('focusin', wake);
  document.addEventListener('fullscreenchange', function () { draw(full, isFull() ? 'small' : 'full'); });
  document.addEventListener('keydown', function (e) {
    if (box.hidden || e.ctrlKey || e.metaKey || e.altKey) return;
    var k = e.key, on = document.activeElement;
    if (k === 'Escape') { if (!document.fullscreenElement) stop(); return; }
    if ((k === ' ' || k === 'Enter') && on && on.tagName === 'BUTTON') return wake();   // the button itself answers
    if (on === volume && /^Arrow/.test(k)) return wake();
    if (k === ' ' || k === 'k') playPause();
    else if (k === 'ArrowLeft') jump(-10);
    else if (k === 'ArrowRight') jump(10);
    else if (k === 'f' || k === 'F') fullscreen();
    else if (k === 'm' || k === 'M') silence();
    else return;
    e.preventDefault(); wake();
  });
  addEventListener('pagehide', remember);
  club.player = { open: open, close: stop, forget: function () { try { localStorage.removeItem('club-place'); } catch (e) { /* private mode */ } } };
})();
