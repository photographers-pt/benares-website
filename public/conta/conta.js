/* /conta/: log in with a code sent by email, then the person's films. The server side is src/club.js */
(function () {
  'use strict';
  var $ = function (id) { return document.getElementById(id); }, call = club.call, el = club.el;
  var email = '', shown = null;                        // shown: the account on the page
  var STEPS = ['cl-closed', 'cl-down', 'cl-ask', 'cl-check', 'cl-hello'], at = '';
  var mouse = matchMedia('(hover: hover)').matches;    // on a phone, focusing would throw the keyboard over the page

  // Messages go next to what they are about: under the field of the step in view, or at the top of the account
  function say(text, good) {
    var box = at === 'cl-home' ? $('cl-msg') : at && $(at).querySelector('.cl-err');
    if (!box) return;
    box.textContent = text || '';
    box.classList.toggle('good', !!good);
    var input = at !== 'cl-home' && $(at).querySelector('input');
    if (input) input.setAttribute('aria-invalid', String(!!text && !good));
  }
  function show(id) {
    at = id;
    $('cl-wait').hidden = true;
    $('cl-home').hidden = id !== 'cl-home';
    $('cl-gate').hidden = id === 'cl-home';
    STEPS.forEach(function (x) { $(x).hidden = x !== id; });
    say('');
  }

  // One request at a time per form
  function form(id, work) {
    var f = $(id);
    f.addEventListener('submit', function (e) {
      e.preventDefault();
      if (f.busy) return;
      f.busy = true; f.classList.add('busy'); say('');
      work().then(function () { f.busy = false; f.classList.remove('busy'); });
    });
  }

  /* The code step survives leaving for the mail app: phones often reload the page on the way back */
  function pending(value) {
    try {
      if (value === undefined) {
        var p = JSON.parse(sessionStorage.getItem('club-code'));
        return p && Date.now() - p.at < 10 * 60e3 ? p : null;
      }
      if (value) sessionStorage.setItem('club-code', JSON.stringify(value)); else sessionStorage.removeItem('club-code');
    } catch (e) { /* private mode */ }
    return null;
  }

  // /conta/?ir=cartao: whoever came here to log in goes back to where they were going
  var go = { cartao: '/conta/cartao/', porta: '/conta/porta/' }[new URLSearchParams(location.search).get('ir')], isNew = false;
  function home() { if (go) location.replace(go); else show('cl-home'); }

  function load() {
    return call('me').then(function (d) {
      if (d.error) {
        if (!at || at === 'cl-down') show('cl-down');
        return say(club.text(d.error));
      }
      shown = d.user ? d.user.email : null;
      try { if (shown) localStorage.setItem('club-in', '1'); else localStorage.removeItem('club-in'); } catch (e) { /* private mode */ }
      var word = document.querySelector('.account-btn span'); if (word) word.textContent = shown ? 'Conta' : 'Entrar';
      if (!d.open) return show('cl-closed');
      if (!d.user) {
        var p = pending();
        if (p) { email = p.email; return check(p.at); }
        if (at === 'cl-home') { $('cl-email').value = email = ''; club.player.forget(); }     // just logged out: maybe a shared computer
        show('cl-ask');
        if (mouse) $('cl-email').focus({ preventScroll: true });
        return;
      }
      $('cl-who').textContent = d.user.email;
      club.card(d.user); hi(d.user.name);
      $('cl-admin').hidden = d.user.role !== 'admin';
      $('cl-due').hidden = !d.waiting;
      if (d.waiting) $('cl-due').replaceChildren(d.waiting === 1 ? '1 ' : d.waiting + ' ', el('span', { textContent: d.waiting === 1 ? 'filme à espera de aprovação' : 'filmes à espera de aprovação' }));
      $('cl-director').hidden = d.user.role !== 'director' && !d.user.owns;
      $('cl-offer').hidden = d.user.role !== 'member';
      $('cl-door').hidden = !d.user.door;
      $('cl-tonight').hidden = !d.tonight; $('cl-tonight').querySelector('strong').textContent = d.tonight || '';
      $('cl-name').value = d.user.name;
      went(d);
      $('cl-none').hidden = d.films.length > 0; $('cl-more').hidden = !d.films.length;
      $('cl-films').replaceChildren.apply($('cl-films'), d.films.map(film));
      if (isNew) show('cl-home'); else home();
    });
  }
  function went(d) {
    var list = d.attended || [];
    $('cl-went-n').textContent = list.length || ''; $('cl-went-none').hidden = list.length > 0;
    $('cl-went').replaceChildren.apply($('cl-went'), list.map(function (e) {
      return el('li', {}, [el('strong', { translate: false, textContent: e.title }), el('small', { translate: false, textContent: club.day(e.day) + (e.place ? ' · ' + e.place : '') })]);
    }));
  }
  function hi(name) { $('cl-hi').textContent = name ? ', ' + name.split(' ')[0] : ''; club.card({ name: name }); }

  function film(f) {
    var box = el('span', { className: 'cl-poster' });
    var page = '/media/cinemateca/posters-small/' + f.id + '.jpg', own = f.poster && '/api/club/poster/' + f.id + '?v=' + f.poster.slice(-20, -4);
    var img = el('img', { alt: '', src: own || page });
    img.onerror = function () { if (own) { own = ''; img.src = page; return; } box.textContent = f.title; box.setAttribute('translate', 'no'); };
    box.append(img);
    var kids = [box, el('strong', { textContent: f.title, translate: false })];
    if (f.year) kids.push(el('small', { textContent: f.year }));
    if (f.hidden) kids.push(el('small', { className: 'cl-only', textContent: 'Escondido: só os admins veem' }));
    if (f.until) kids.push(el('small', {}, [el('span', { textContent: 'Disponível até' }), ' ' + new Date(f.until).toLocaleDateString('pt-PT')]));
    var b = el('button', { type: 'button', className: 'cl-film' }, kids);
    b.addEventListener('click', function () { play(f); });
    return el('li', {}, [b]);
  }

  function play(f) {
    club.player.open(f, function (f) {                  // is it the session, the access, or the film?
      call('me').then(function (d) {
        if (d.error) return;
        var why = !d.user ? 'log_in' : d.films.some(function (x) { return x.id === f.id; }) ? '' : 'no_access';
        if (why) { club.player.close(); load().then(function () { say(club.text(why)); }); }
      });
    });
  }

  /* log in: email, code, and the name the first time */
  var code = $('cl-code'), timer = 0;
  function cells() {
    var v = code.value;
    [].forEach.call($('cl-cells').children, function (c, i) { c.textContent = v[i] || ''; c.className = i === Math.min(v.length, 5) ? 'on' : ''; });
  }
  function check(since) {
    $('cl-to').textContent = email;
    code.value = ''; cells(); show('cl-check'); code.focus({ preventScroll: true });
    clearInterval(timer);
    function tick() {
      var left = Math.ceil(30 - (Date.now() - since) / 1000);
      $('cl-count').textContent = left > 0 ? '(' + left + ')' : '';
      $('cl-again').setAttribute('aria-disabled', String(left > 0));
      if (left <= 0) clearInterval(timer);
    }
    timer = setInterval(tick, 1000); tick();
  }
  function ask() {
    return call('code', { email: email, lang: window.i18n ? i18n.lang() : 'pt' }).then(function (d) {
      if (d.error) { say(club.text(d.error)); return false; }
      var now = Date.now();
      pending({ email: email, at: now }); check(now);
      return true;
    });
  }
  form('cl-ask', function () {
    email = $('cl-email').value.trim();
    if (!email || !$('cl-email').validity.valid) {
      say(email ? club.text('invalid_email') : 'Escreve o teu email.'); $('cl-email').focus();
      return Promise.resolve();
    }
    return ask();
  });
  form('cl-check', function () {
    if (code.value.length < 6) { say('Faltam números.'); code.focus(); return Promise.resolve(); }
    return call('login', { email: email, code: code.value }).then(function (d) {
      if (d.error) {
        say(club.text(d.error));
        if (d.error !== 'network') code.value = '';
        cells(); code.focus();
        if (d.error === 'code_over') { clearInterval(timer); $('cl-count').textContent = ''; $('cl-again').setAttribute('aria-disabled', 'false'); }
        return;
      }
      pending(null); clearInterval(timer);
      isNew = !!d.first;
      return load().then(function () { isNew = false; if (d.first && at === 'cl-home') { show('cl-hello'); $('cl-first').value = ''; $('cl-first').focus({ preventScroll: true }); } });
    });
  });
  code.addEventListener('input', function () {
    code.value = code.value.replace(/\D/g, '').slice(0, 6);
    cells(); say('');
    if (code.value.length === 6) $('cl-check').requestSubmit();
  });
  // the boxes always fill from the left, so typing goes at the end
  ['focus', 'click', 'keyup'].forEach(function (n) { code.addEventListener(n, function () { code.setSelectionRange(code.value.length, code.value.length); }); });
  $('cl-email').addEventListener('input', function () { say(''); });
  $('cl-back').addEventListener('click', function () { pending(null); clearInterval(timer); show('cl-ask'); $('cl-email').value = email; $('cl-email').focus(); });
  var again = false;
  $('cl-again').addEventListener('click', function () {
    if (again || this.getAttribute('aria-disabled') === 'true') return;
    again = true;
    ask().then(function (ok) { again = false; if (ok) say('Enviámos um código novo. O anterior já não serve.', true); });
  });
  $('cl-retry').addEventListener('click', load);
  form('cl-hello', function () {
    var name = $('cl-first').value.trim();
    if (!name) { home(); return Promise.resolve(); }
    return call('name', { name: name, as: shown }).then(function (d) {
      if (d.error) return say(club.text(d.error));
      hi(d.name); $('cl-name').value = d.name; home();
    });
  });
  $('cl-skip').addEventListener('click', home);

  form('cl-data', function () {
    return call('name', { name: $('cl-name').value, as: shown }).then(function (d) {
      if (!d.error) { hi(d.name); return say('Guardado.'); }
      if (d.error !== 'log_in' && d.error !== 'other_account') return say(club.text(d.error));
      return load().then(function () { say(club.text(d.error)); });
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
    call('me').then(function (d) {
      if (d.error) return;
      if ((d.user ? d.user.email : null) !== shown) { club.player.close(); load(); } else if (d.user) went(d);
    });
  });
  load();
})();
