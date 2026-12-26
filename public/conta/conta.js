/* /conta/: log in with a code sent by email or with a password, then the person's films. The server side is src/club.js */
(function () {
  'use strict';
  var $ = function (id) { return document.getElementById(id); }, call = club.call, el = club.el;
  var email = '', shown = null;                        // shown: the account on the page
  var STEPS = ['cl-closed', 'cl-down', 'cl-ask', 'cl-check', 'cl-hello'], at = '';
  var mouse = matchMedia('(hover: hover)').matches;    // on a phone, focusing would throw the keyboard over the page

  // Messages go next to what they are about: under the field of the step in view, or at the top of the account
  function say(text, good, where) {
    var box = at === 'cl-home' ? $('cl-msg') : at && $(at).querySelector('.cl-err');
    if (!box) return;
    box.textContent = text || '';
    box.classList.toggle('good', !!good);
    if (at === 'cl-home') return;
    var all = $(at).querySelectorAll('input:not(.cl-user)');
    [].forEach.call(all, function (i) { i.setAttribute('aria-invalid', String(!!text && !good && i === (where || all[0]))); });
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
  var asked = new URLSearchParams(location.search), isNew = false;
  var go = { cartao: '/conta/cartao/', porta: '/conta/porta/', bilhete: '/conta/bilhete/#' + (/^[0-9a-f-]{36}$/.exec(asked.get('e')) || '') }[asked.get('ir')];
  function home() { if (go) location.replace(go); else show('cl-home'); }

  function load() {
    return call('me').then(function (d) {
      if (d.error) {
        if (!at || at === 'cl-down') show('cl-down');
        return say(club.text(d.error));
      }
      if (shown !== (d.user ? d.user.email : null)) {       // someone else, or nobody: nothing half-typed stays in the page
        ['cl-old', 'cl-new-pw', 'cl-first-pw'].forEach(function (id) { $(id).value = ''; hide($(id)); }); $('cl-secret').open = false;
      }
      shown = d.user ? d.user.email : null;
      try { if (shown) localStorage.setItem('club-in', '1'); else localStorage.removeItem('club-in'); } catch (e) { /* private mode */ }
      var word = document.querySelector('.account-btn span'); if (word) word.textContent = shown ? 'Conta' : 'Entrar';
      if (!d.open) return show('cl-closed');
      if (!d.user) {
        var p = pending();
        if (p) { email = p.email; return check(p.at); }
        if (at === 'cl-home') { $('cl-email').value = email = ''; club.player.forget(); }     // just logged out: maybe a shared computer
        way(false); show('cl-ask');
        if (mouse) $('cl-email').focus({ preventScroll: true });
        return;
      }
      $('cl-who').textContent = d.user.email; secret(d.user);
      [].forEach.call(document.querySelectorAll('.cl-user'), function (i) { i.value = d.user.email; });
      $('pr-adm').hidden = d.user.role !== 'admin'; as = painted = ''; turns++; marks();
      $('cl-name').value = d.user.name;
      $('cl-due').hidden = !d.waiting;
      if (d.waiting) $('cl-due').replaceChildren(d.waiting === 1 ? '1 ' : d.waiting + ' ', el('span', { textContent: d.waiting === 1 ? 'filme à espera de aprovação' : 'filmes à espera de aprovação' }));
      paint(d);
      if (isNew) show('cl-home'); else home();
    });
  }
  // Everything that depends on who is looking. An admin can also paint it as a member or a subscriber has it
  function paint(d) {
    club.card(d.user); hi(d.user.name);
    $('cl-director').hidden = d.user.role !== 'director' && !d.user.owns;
    $('cl-offer').hidden = d.user.role !== 'member';
    $('cl-door').hidden = !d.user.door || d.user.role === 'admin';         // admins have it in their box
    $('cl-none').hidden = d.films.length > 0; $('cl-more').hidden = !d.films.length;
    $('cl-films').replaceChildren.apply($('cl-films'), d.films.map(film));
    news(d);
  }
  // What can change while the page is open
  function news(d) {
    var paid = d.user.paid;
    $('cl-tonight').hidden = !d.tonight; $('cl-tonight').querySelector('strong').textContent = d.tonight || '';
    $('pr-plan').classList.toggle('on', paid);
    $('pr-plan-t').textContent = paid ? 'És subscritor' : 'Passa a subscritor';
    $('pr-until').hidden = !d.user.until; $('pr-day').textContent = d.user.until ? club.day(d.user.until) : '';
    $('pr-cost').hidden = $('pr-soon').hidden = paid || !d.month; $('pr-month').textContent = club.euros(d.month || 0);
    var have = (d.coming || []).slice(), all = d.events || [];        // || []: this page a moment before its server
    if (d.now && d.now.ticket) have.unshift(d.now);
    $('pr-no-tk').hidden = have.length > 0;
    $('pr-tks').replaceChildren.apply($('pr-tks'), have.map(function (e) {
      return el('a', { className: 'pr-tk', href: '/conta/cartao/' }, [club.ticket(e, e === d.now
        ? [el('p', { className: 'bt-price small', textContent: 'Abrir código QR' })] : [el('p', { className: 'tk-later', textContent: 'O código QR aparece aqui quando o evento abrir.' })])].concat(club.renew(e)));
    }));
    var next = all.filter(function (e) { return !e.mine && !have.some(function (x) { return x.id === e.id && !x.ended; }); });
    $('pr-no-ev').hidden = next.length > 0; $('pr-evs').hidden = !next.length;
    $('pr-no-ev').textContent = all.length && have.length ? 'Já tens bilhete para todos.' : 'Ainda não há eventos marcados.';
    $('pr-evs').replaceChildren.apply($('pr-evs'), next.map(row));
    went(d);
  }
  function row(e) {
    var free = e.entry === 'all' || e.included, word = free ? 'Obter bilhete' : 'Comprar bilhete';
    var cost = e.entry === 'all' ? el('span', { textContent: 'Entrada livre' }) : e.included ? el('span', { textContent: 'Incluído no teu cartão' }) : el('span', { translate: false, textContent: e.price ? club.euros(e.price) : '' });
    cost.className = 'pr-price';
    return el('li', {}, [
      el('div', {}, [el('strong', { translate: false, textContent: e.title }), el('small', { translate: false, textContent: club.when(e) })].concat(e.test ? [el('small', { textContent: 'Evento de teste' })] : [])),
      cost,
      free || e.sale ? el('a', { className: 'cl-btn', href: '/conta/bilhete/#' + e.id, textContent: word })
        : el('span', { className: 'cl-btn ghost bt-soon', 'aria-disabled': 'true' }, [el('span', { textContent: word }), el('small', { textContent: 'brevemente' })])]);
  }

  /* Admins: "Ver a página como". The server answers what that person would get; nothing can be done from there */
  var as = '', painted = '', turns = 0;
  function marks() {
    $('pr-page').classList.toggle('as', !!as);
    $('pr-why').textContent = as === 'membro' ? 'É isto que um membro vê. Aqui os botões não funcionam.' : as ? 'É isto que um subscritor vê. Aqui os botões não funcionam.'
      : 'Mais ninguém vê esta caixa. O que é só para admins está sempre a amarelo.';
    [].forEach.call(document.querySelectorAll('.pr-as button'), function (b) { b.setAttribute('aria-pressed', String(b.dataset.as === as)); });
  }
  var mePath = function () { return as ? 'me?como=' + as : 'me'; };
  [].forEach.call(document.querySelectorAll('.pr-as button'), function (b) {
    b.addEventListener('click', function () {
      var turn = ++turns;
      as = b.dataset.as; marks(); say('');
      call(mePath()).then(function (d) {
        if (turn !== turns) return;
        if (d.error) { as = painted; marks(); return say(club.text(d.error)); }
        if (!d.user || d.user.email !== shown) return load();
        painted = as; paint(d);
      });
    });
  });
  ['click', 'submit'].forEach(function (n) {
    $('pr-page').addEventListener(n, function (e) {
      if (!as || (n === 'click' && (!e.target.closest('a, button') || e.target.closest('.pr-jump')))) return;
      e.preventDefault(); e.stopPropagation(); say('Estás só a ver. Escolhe “Eu” para usares a página.');
    }, true);
  });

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
    var has = (pending() || {}).has;
    $('cl-instead').hidden = !has; $('cl-none-yet').hidden = has !== false;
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
  function ask(has) {                                 // has: the account has a password
    return call('code', { email: email, lang: window.i18n ? i18n.lang() : 'pt' }).then(function (d) {
      if (d.error) { say(club.text(d.error)); return false; }
      var now = Date.now();
      pending({ email: email, at: now, has: has }); check(now);
      return true;
    });
  }
  /* The email first. If the account has a password the page asks for it; if not, the code goes out at once */
  var byPassword = false, pw = $('cl-pw');
  function way(on, unsure) {                          // unsure: too many questions, so the page can't tell
    if (!on && byPassword) { pw.value = ''; hide(pw); }             // otherwise keep what the browser filled in
    byPassword = on;
    $('cl-pw-row').hidden = $('cl-way').hidden = !on; $('cl-by-mail').hidden = on && !unsure; $('cl-by-pw').hidden = !on || !!unsure;
    $('cl-send').textContent = on ? 'Entrar' : 'Continuar';
    $('cl-email').autocomplete = on ? 'username' : 'email';
    say('');
  }
  function hide(input) { var b = input.nextElementSibling; input.type = 'password'; b.textContent = 'Mostrar'; b.setAttribute('aria-pressed', 'false'); }
  [].forEach.call(document.querySelectorAll('.cl-eye'), function (b) {
    b.addEventListener('click', function () {
      var input = b.previousElementSibling, on = input.type === 'password';
      if (!on) return hide(input);
      input.type = 'text'; b.textContent = 'Esconder'; b.setAttribute('aria-pressed', 'true');
    });
  });
  // A code instead: the one already on its way, or a new one
  $('cl-way').addEventListener('click', function () {
    if ($('cl-ask').busy) return;
    var p = pending(), typed = $('cl-email').value.trim();
    if (p && p.email === typed) { email = p.email; return check(p.at); }
    if (!typed || !$('cl-email').validity.valid) { say(club.text('invalid_email')); return $('cl-email').focus(); }
    email = typed; wantCode = true; $('cl-ask').requestSubmit();
  });
  var wantCode = false, again = false;
  $('cl-instead').addEventListener('click', function () {
    if ($('cl-check').busy || again) return;
    clearInterval(timer); way(true); show('cl-ask'); $('cl-email').value = email; pw.focus();
  });
  // Another email typed: ask again. A password manager changing both fields is not typing
  $('cl-email').addEventListener('input', function (e) { if (byPassword && e.inputType && this.value.trim() !== email) way(false); });
  pw.addEventListener('input', function () { say(''); });
  function enter() {
    if (!pw.value) { say('Escreve a tua palavra-passe.', false, pw); pw.focus(); return Promise.resolve(); }
    return call('password-login', { email: email, password: pw.value }).then(function (d) {
      if (d.error) { say(club.text(d.error), false, d.error === 'invalid_email' ? $('cl-email') : pw); if (d.error !== 'network') pw.select(); return; }
      way(false); pending(null);
      return load();
    });
  }

  form('cl-ask', function () {
    email = $('cl-email').value.trim();
    if (!email || !$('cl-email').validity.valid) {
      say(email ? club.text('invalid_email') : 'Escreve o teu email.'); $('cl-email').focus();
      return Promise.resolve();
    }
    if (wantCode) { wantCode = false; return ask(true); }
    if (byPassword) return enter();
    return call('how', { email: email }).then(function (d) {
      if (d.password || d.error === 'too_many') { way(true, !d.password); return pw.focus(); }
      if (d.error === 'network' || d.error === 'invalid_email') return say(club.text(d.error));
      return ask(false);
    });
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
      return load().then(function () { isNew = false; if (d.first && at === 'cl-home') { show('cl-hello'); $('cl-first').value = $('cl-first-pw').value = ''; $('cl-first').focus({ preventScroll: true }); } });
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
  $('cl-back').addEventListener('click', function () { if (again) return; pending(null); clearInterval(timer); way(false); show('cl-ask'); $('cl-email').value = email; $('cl-email').focus(); });
  $('cl-again').addEventListener('click', function () {
    if (again || this.getAttribute('aria-disabled') === 'true') return;
    again = true;
    ask((pending() || {}).has).then(function (ok) { again = false; if (ok) say('Enviámos um código novo. O anterior já não serve.', true); });
  });
  $('cl-retry').addEventListener('click', load);
  form('cl-hello', function () {
    var name = $('cl-first').value.trim(), first = $('cl-first-pw');
    return (first.value ? call('password', { password: first.value, as: shown }) : Promise.resolve({})).then(function (d) {
      if (d.error) { say(club.text(d.error), false, first); return first.focus(); }
      if (d.password) { secret({ password: true, proved: true }); first.value = ''; hide(first); }
      if (!name) return home();
      return call('name', { name: name, as: shown }).then(function (d) {
        if (d.error) return say(club.text(d.error));
        hi(d.name); $('cl-name').value = d.name; home();
      });
    });
  });
  $('cl-skip').addEventListener('click', function () { $('cl-first-pw').value = ''; hide($('cl-first-pw')); home(); });

  form('cl-data', function () {
    return call('name', { name: $('cl-name').value, as: shown }).then(function (d) {
      if (!d.error) { hi(d.name); return say('Guardado.'); }
      if (d.error !== 'log_in' && d.error !== 'other_account') return say(club.text(d.error));
      return load().then(function () { say(club.text(d.error)); });
    });
  });
  // The password, in the account. The current one is asked for unless this person logged in with a code in the last hour
  function secret(u) {
    $('cl-secret-do').textContent = u.password ? 'Mudar palavra-passe' : 'Criar palavra-passe';
    $('cl-new-why').hidden = !!u.password; $('cl-no-pw').hidden = !u.password; $('cl-old-row').hidden = !u.password || !!u.proved;
  }
  function change(body) {
    var old = $('cl-old'), next = $('cl-new-pw');
    if (!$('cl-old-row').hidden && !old.value) { say(club.text('need_current')); old.focus(); return Promise.resolve(); }
    body.current = old.value; body.as = shown;
    return call('password', body).then(function (d) {
      if (d.error === 'need_current') { $('cl-old-row').hidden = false; old.focus(); }
      if (d.error === 'log_in' || d.error === 'other_account') return load().then(function () { say(club.text(d.error)); });
      if (d.error) return say(club.text(d.error));
      old.value = next.value = ''; hide(old); hide(next); $('cl-secret').open = false;
      return call('me').then(function (m) {
        secret(m.user || { password: d.password });
        say(!d.password ? 'Palavra-passe retirada. Entras com um código por email.' : d.changed ? 'Palavra-passe mudada. Os outros aparelhos saíram da conta.' : 'Palavra-passe criada.');
      });
    });
  }
  form('cl-new', function () { return change({ password: $('cl-new-pw').value }); });
  $('cl-no-pw').addEventListener('click', function () {
    var f = $('cl-new');
    if (f.busy || !confirm(club.t('Retirar a palavra-passe? Passas a entrar só com um código por email.'))) return;
    f.busy = true; say(''); change({ remove: true }).then(function () { f.busy = false; });
  });
  function leave(path, body) { say(''); body.as = shown; call(path, body).then(function (d) { load().then(function () { if (d.error) say(club.text(d.error)); }); }); }
  $('cl-out').addEventListener('click', function () { leave('logout', {}); });
  $('cl-out-all').addEventListener('click', function () { leave('logout', { all: true }); });
  $('cl-delete').addEventListener('click', function () {
    if (confirm(club.t('Apagar a tua conta e o acesso aos teus filmes? Não dá para voltar atrás.'))) leave('delete-account', {});
  });
  // back from another tab: is it still the same person?
  function fresh() {
    if (document.hidden || !shown) return;
    var turn = turns;
    call(mePath()).then(function (d) {
      if (d.error || turn !== turns) return;
      if ((d.user ? d.user.email : null) !== shown) { club.player.close(); load(); } else if (d.user) { club.card(d.user); news(d); }
    });
  }
  document.addEventListener('visibilitychange', fresh);
  addEventListener('pageshow', function (e) { if (e.persisted) fresh(); });      // back from getting a ticket
  load();
})();
