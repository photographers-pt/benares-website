/* /conta/: log in with a code sent by email, then the person's films. The server side is src/club.js */
(function () {
  'use strict';
  var $ = function (id) { return document.getElementById(id); }, call = club.call, el = club.el;
  var email = '', shown = null;                        // shown: the account on the page
  function say(t) { $('cl-msg').textContent = t || ''; }
  function show(id) { ['cl-closed', 'cl-in', 'cl-home'].forEach(function (x) { $(x).hidden = x !== id; }); }
  function step(check) { $('cl-ask').hidden = check; $('cl-check').hidden = !check; }

  // One request at a time per form; the button waits
  function form(id, work) {
    $(id).addEventListener('submit', function (e) {
      e.preventDefault();
      var b = this.querySelector('button:not([type=button])');
      if (b.disabled) return;
      b.disabled = true; say('');
      work().then(function () { b.disabled = false; });
    });
  }

  function load() {
    return call('me').then(function (d) {
      if (d.error) return say(club.text(d.error));
      shown = d.user ? d.user.email : null;
      if (!d.open) return show('cl-closed');
      if (!d.user) { step(false); return show('cl-in'); }
      $('cl-who').textContent = d.user.email;
      $('cl-admin').hidden = d.user.role !== 'admin';
      $('cl-name').value = d.user.name;
      $('cl-none').hidden = d.films.length > 0;
      $('cl-films').replaceChildren.apply($('cl-films'), d.films.map(film));
      show('cl-home');
    });
  }

  function film(f) {
    var box = el('span', { className: 'cl-poster' });
    var img = el('img', { alt: '', src: '/media/cinemateca/posters-small/' + f.id + '.jpg' });
    img.onerror = function () { box.textContent = f.title; box.setAttribute('translate', 'no'); };
    box.append(img);
    var kids = [box, el('strong', { textContent: f.title, translate: false })];
    if (f.year) kids.push(el('small', { textContent: f.year }));
    if (f.until) kids.push(el('small', {}, [el('span', { textContent: 'Disponível até' }), ' ' + new Date(f.until).toLocaleDateString('pt-PT')]));
    var b = el('button', { type: 'button', className: 'cl-film' }, kids);
    b.addEventListener('click', function () { play(f); });
    return el('li', {}, [b]);
  }

  /* player */
  var box = $('cl-player'), video = $('cl-video');
  function play(f) {
    $('cl-video-msg').textContent = '';
    video.src = '/api/club/film/' + f.id;
    box.hidden = false;
    clubModal.opened(box, stop, { focus: $('cl-close') });
    var p = video.play(); if (p) p.catch(function () { /* the visitor presses play */ });
  }
  function stop() {
    if (box.hidden) return;
    box.hidden = true; video.pause(); video.removeAttribute('src'); video.load();
    clubModal.closed(box);
  }
  video.addEventListener('error', function () {
    var src = video.getAttribute('src'); if (!src) return;
    $('cl-video-msg').textContent = 'Não foi possível abrir o filme.';
    call('me').then(function (d) {                     // is it the session, the access, or the film?
      if (d.error || video.getAttribute('src') !== src) return;
      var why = !d.user ? 'log_in' : d.films.some(function (f) { return src === '/api/club/film/' + f.id; }) ? '' : 'no_access';
      if (why) { stop(); load().then(function () { say(club.text(why)); }); }
    });
  });
  $('cl-close').addEventListener('click', stop);
  document.addEventListener('keydown', function (e) { if (e.key === 'Escape' && !box.hidden && !document.fullscreenElement) stop(); });

  form('cl-ask', function () {
    email = $('cl-email').value.trim();
    return call('code', { email: email, lang: window.i18n ? i18n.lang() : 'pt' }).then(function (d) {
      if (d.error) return say(club.text(d.error));
      $('cl-to').textContent = email; $('cl-code').value = ''; step(true); $('cl-code').focus();
    });
  });
  form('cl-check', function () {
    return call('login', { email: email, code: $('cl-code').value }).then(function (d) {
      if (d.error) { say(club.text(d.error)); $('cl-code').select(); return; }
      return load();
    });
  });
  $('cl-back').addEventListener('click', function () { say(''); step(false); $('cl-email').focus(); });
  form('cl-data', function () {
    return call('name', { name: $('cl-name').value, as: shown }).then(function (d) {
      say(d.error ? club.text(d.error) : 'Guardado.');
      if (d.error === 'log_in' || d.error === 'other_account') load();
    });
  });
  function leave(path, body) { say(''); body.as = shown; call(path, body).then(function (d) { load().then(function () { if (d.error) say(club.text(d.error)); }); }); }
  $('cl-out').addEventListener('click', function () { leave('logout', {}); });
  $('cl-out-all').addEventListener('click', function () { leave('logout', { all: true }); });
  $('cl-delete').addEventListener('click', function () {
    if (confirm(club.t('Apagar a tua conta e o acesso aos teus filmes? Não dá para voltar atrás.'))) leave('delete-account', {});
  });
  // back from another tab: is it still the same person?
  document.addEventListener('visibilitychange', function () {
    if (document.hidden || !shown) return;
    call('me').then(function (d) { if (!d.error && (d.user ? d.user.email : null) !== shown) { stop(); load(); } });
  });
  load();
})();
