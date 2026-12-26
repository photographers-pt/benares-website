/* /conta/admin/: films, their files, who can watch, and people. The server checks the role on every call (src/club.js) */
(function () {
  'use strict';
  var $ = function (id) { return document.getElementById(id); }, call = club.call, el = club.el;
  var data = null, sending = null;                     // sending: { film, stop }. One upload at a time
  var rows = {};                                       // film id → { key, node }: only films that changed are drawn again
  function say(t) { $('cl-msg').textContent = t || ''; }
  var size = club.size;

  function load() {
    return call('me').then(function (d) {
      if (d.error) return say(club.text(d.error));
      $('cl-closed').hidden = d.open;
      $('cl-enter').hidden = !d.open || !!d.user;
      if (!d.open || !d.user) { $('cl-panel').hidden = true; return; }
      return call('admin').then(function (a) {
        if (a.error) { $('cl-panel').hidden = true; return say(club.text(a.error)); }
        var first = !data; data = a; draw(); $('cl-panel').hidden = false;
        var at = first && /^#[a-z]+$/.test(location.hash) && $(location.hash.slice(1));      // it was hidden until now
        if (at) at.scrollIntoView();
      });
    });
  }
  // Do something, tell how it went, and show the new state
  function act(path, body, done, saved) {
    say('');
    return call(path, body).then(function (d) {
      if (d.error && ['log_in', 'no_access', 'changed'].indexOf(d.error) < 0) { say(club.text(d.error)); return d; }
      if (saved && !d.error) saved();                  // before the redraw, which keeps only what is still unsaved
      return load().then(function () { say(d.error ? club.text(d.error) : done || 'Guardado.'); return d; });
    });
  }
  function field(label, input) { return el('label', {}, [el('span', { textContent: label }), input]); }
  function button(text, cls, fn) { var b = el('button', { type: 'button', className: cls, textContent: text }); b.addEventListener('click', function () { if (!b.busy) { b.busy = true; Promise.resolve(fn()).then(function () { b.busy = false; }); } }); return b; }

  // One request at a time per form
  function submit(form, work) {
    form.addEventListener('submit', function (e) {
      e.preventDefault();
      if (form.busy) return;
      form.busy = true;                                // not `disabled`: that would lose the keyboard focus
      work().then(function () { form.busy = false; });
    });
  }
  // Fields remember what the server had, so what the admin typed and didn't save survives a redraw
  // (a fieldset is a group of radio buttons)
  var get = function (i) { return i.tagName === 'FIELDSET' ? i.querySelector(':checked').value : i.value; };
  var put = function (i, v) { if (i.tagName === 'FIELDSET') i.querySelector('[value="' + v + '"]').checked = true; else i.value = v; };
  function keep(name, input) { input.dataset.f = name; input.was = get(input); return input; }
  function carry(from, to) {
    from.querySelectorAll('[data-f]').forEach(function (i) {
      var n = to.querySelector('[data-f="' + i.dataset.f + '"]');
      if (n && get(i) !== i.was) put(n, get(i));
    });
    from.querySelectorAll('details').forEach(function (d) {
      var n = to.querySelector('[data-k="' + d.dataset.k + '"]');
      if (n) n.open = d.open;
    });
    var a = document.activeElement, here = from.contains(a), box = here && a.closest('details');
    return function () {
      var n = box && (to.querySelector('[data-f="' + a.dataset.f + '"]') || (a.hasAttribute('form') && to.querySelector('button[form]')) || to.querySelector('[data-k="' + box.dataset.k + '"] summary'));
      if (n || here) (n || to).focus({ preventScroll: true });
    };
  }
  function row(f) {
    var old = rows[f.id], mine = function (x) { return x.film_id === f.id; };
    var key = JSON.stringify([f, data.grants.filter(mine), data.uploads.filter(mine)]);
    if (old && old.key === key) return old.node;
    var node = f.review ? guest(f) : film(f);
    // the running upload writes in the old row's elements: they move to the new one
    if (old && old.node.up && node.up && sending && sending.film === f.id) { node.up.replaceWith(old.node.up); node.up = old.node.up; }
    if (old) after.push(carry(old.node, node), function () { if (node.check) node.check(); });
    rows[f.id] = { key: key, node: node };
    return node;
  }
  var after = [];

  function fill(box, list) {
    [].slice.call(box.children).forEach(function (n) { if (list.indexOf(n) < 0) n.remove(); });
    list.forEach(function (n, i) { if (box.children[i] !== n) box.insertBefore(n, box.children[i] || null); });
  }

  function draw() {
    var groups = { wait: [], live: [], out: [], back: [] };
    data.films.forEach(function (f) { groups[f.review === 'back' ? 'back' : f.review === 'live' || (!f.review && f.listed) ? 'live' : !f.review && f.kept ? 'out' : 'wait'].push(row(f)); });
    Object.keys(groups).forEach(function (k) {
      var box = $('ad-' + k), list = groups[k];
      box.hidden = !list.length; box.querySelector('h2 b').textContent = list.length;
      fill(box.lastElementChild, list);
    });
    $('ad-none').hidden = data.films.length > 0;
    after.splice(0).forEach(function (fn) { fn(); });
    $('ad-seen').replaceChildren.apply($('ad-seen'), data.interest.map(function (f) {
      return el('tr', {}, [el('th', { scope: 'row', textContent: f.title, translate: false })].concat([f.open, f.play, f.cart].map(function (n) { return el('td', { textContent: n === null ? '–' : n }); })));
    }));
    club.events($('ad-events'), data.events, act, went());
    drawPeople();
  }

  // Everyone with an account: found by name or email, a page at a time
  var PAGE = 50, shownPeople = PAGE;
  var plain = function (t) { return t.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, ''); };
  // Attendance, by event and by person
  function went() {
    var by = { event: {}, user: {} }, users = {}, events = {};
    data.users.forEach(function (u) { users[u.id] = u; }); data.events.forEach(function (e) { events[e.id] = e; });
    (data.attendance || []).forEach(function (a) {
      var u = users[a.user], e = events[a.event];
      if (u) (by.event[a.event] = by.event[a.event] || []).push({ name: u.name || u.email, number: u.number, at: a.at });
      if (e) (by.user[a.user] = by.user[a.user] || []).push({ title: e.title, day: e.day });
    });
    return by;
  }
  function drawPeople() {
    var been = went().user;
    var words = plain($('ad-find').value).split(/\s+/).filter(Boolean), access = {};
    data.grants.forEach(function (g) {
      if (g.until && g.until <= Date.now()) return;
      var f = data.films.find(function (f) { return f.id === g.film_id; }), list = access[g.email] = access[g.email] || [];
      if (f && list.indexOf(f.title) < 0) list.push(f.title);
    });
    var found = data.users.filter(function (u) { var t = plain(u.name + ' ' + u.email + ' ' + u.number); return words.every(function (w) { return t.indexOf(w) >= 0; }); });
    if ($('ad-order').value === 'went') found.sort(function (a, b) { return (been[b.id] || []).length - (been[a.id] || []).length; });
    var focus = document.activeElement && document.activeElement.dataset.user;
    $('ad-count').textContent = data.people;
    $('ad-users').replaceChildren.apply($('ad-users'), found.slice(0, shownPeople).map(function (u) { return person(u, access[u.email] || [], been[u.id] || []); }));
    $('ad-nobody').textContent = found.length ? '' : 'Ninguém encontrado.';
    $('ad-more').hidden = found.length <= shownPeople;
    if (focus) { var s = document.querySelector('[data-user="' + focus + '"]'); if (s) s.focus({ preventScroll: true }); }
  }
  var people_ = {};                                    // user id → { key, node }: what is being typed in one row survives changes in another
  function person(u, films, been) {
    var key = JSON.stringify([u, films, been]), old = people_[u.id];
    if (old && old.key === key) return old.node;
    var who = el('div', { className: 'ad-person' }, [el('strong', { translate: false, textContent: u.name || u.email })]);
    if (u.name) who.append(el('span', { translate: false, textContent: u.email }));
    who.append(el('small', {}, [el('span', { textContent: 'Cartão' }), ' ', el('span', { translate: false, textContent: u.number || '–' }), ' · ', el('span', { textContent: 'Desde' }), ' ', el('span', { translate: false, textContent: new Date(u.created_at).toLocaleDateString('pt-PT') })]));
    if (u.paid) who.append(el('small', { className: u.metal ? 'ad-metal' : '' }, [el('span', { textContent: u.metal ? 'Cartão metálico' : 'Subscrição acabada' }), u.paid_until ? ' · ' : '', u.paid_until ? el('span', { translate: false, textContent: club.day(u.paid_until) }) : '']));
    if (u.door && u.role !== 'admin') who.append(el('small', { textContent: 'Lê bilhetes nos eventos' }));
    if (films.length) who.append(el('small', {}, [el('span', { textContent: 'Acesso a:' }), ' ', el('span', { translate: false, textContent: films.join(', ') })]));
    var side = el('span', { className: 'cl-tag', translate: false, textContent: 'Admin' });
    if (u.role !== 'admin') {
      side = el('select', { 'aria-label': 'Papel' }, [new Option('Membro', 'member'), new Option('Realizador', 'director')]);
      side.value = u.role; side.dataset.user = u.id;
      side.addEventListener('change', function () { act('admin/role', { id: u.id, role: side.value }).then(function (d) { if (d.error) side.value = u.role; }); });
    }
    var tick = function (text, on) { var i = el('input', { type: 'checkbox', checked: !!on }); return { i: i, row: el('label', { className: 'cl-check' }, [i, el('span', { textContent: text })]) }; };
    var metal = tick('Cartão metálico: paga a subscrição', u.paid), door = tick('Pode ler bilhetes nos eventos', u.door);
    var until = el('input', { type: 'date', value: u.paid_until || '' }), last = field('Último dia (vazio: sem fim)', until);
    last.hidden = !u.paid; metal.i.addEventListener('change', function () { last.hidden = !metal.i.checked; });
    var form = el('form', {}, [metal.row, last, u.role === 'admin' ? '' : door.row, el('button', { className: 'cl-btn ghost', textContent: 'Guardar' })]);
    submit(form, function () { return act('admin/card', { id: u.id, paid: metal.i.checked, until: until.value, door: door.i.checked, was: { paid: u.paid, until: u.paid_until, door: u.door } }, '', function () { people_[u.id].was = people_[u.id].now(); }); });
    var box = el('details', { className: 'ad-card ad-form' }, [el('summary', { textContent: 'Cartão e porta' }), form]);
    if (old) box.open = old.node.querySelector('.ad-form').open;
    var past = !been.length ? '' : el('details', { className: 'ad-card ad-past', open: !!old && !!old.node.querySelector('.ad-past[open]') }, [
      el('summary', {}, [el('span', { textContent: 'Eventos' }), ' ', el('b', { className: 'cl-n', textContent: been.length })]),
      el('ul', { className: 'cl-list ad-went' }, been.map(function (e) { return el('li', {}, [el('span', { translate: false, textContent: e.title }), el('small', { translate: false, textContent: club.day(e.day) })]); }))]);
    var now = function () { return [metal.i.checked, until.value, door.i.checked]; }, was = now();
    if (old) old.now().forEach(function (v, i) { if (v !== old.was[i]) { if (i === 1) until.value = v; else (i ? door : metal).i.checked = v; } });      // typed and not saved yet
    last.hidden = !metal.i.checked;
    var node = el('li', {}, [who, side, past, box]);
    people_[u.id] = { key: key, node: node, now: now, was: was };
    return node;
  }
  $('ad-find').addEventListener('input', function () { shownPeople = PAGE; if (data) drawPeople(); });
  $('ad-order').addEventListener('change', function () { shownPeople = PAGE; if (data) drawPeople(); });
  $('ad-more').addEventListener('click', function () {
    var n = shownPeople; shownPeople += PAGE; drawPeople();
    var next = $('ad-users').children[n]; if (next) { next.tabIndex = -1; next.focus({ preventScroll: true }); }
  });

  // A closed row: picture, title and where it stands
  function head(f, state, notes) {
    var facts = [f.year, f.director, f.minutes && f.minutes + ' min'].filter(Boolean).join(' · ');
    return [club.cover(f, !f.review), el('span', { className: 'ad-name' }, [el('strong', { textContent: f.title, translate: false }), facts ? el('small', { textContent: facts, translate: false }) : ''].concat(notes)), club.chip(state)];
  }
  function missing(f) {
    var page = club.PAGE[f.id], list = [[!f.ready, 'filme'], [!f.poster && !page, 'poster'], [!f.director && !page, 'realização'], [!f.synopsis && !page, 'sinopse'], [f.rent === null && f.buy === null, 'preço']].filter(function (m) { return m[0]; });
    if (!list.length) return '';
    var line = el('small', { className: 'ad-miss' }, [el('span', { textContent: 'Falta:' }), ' ']);
    list.forEach(function (m, i) { line.append(el('span', { textContent: m[1] }), i < list.length - 1 ? ', ' : ''); });
    return line;
  }

  function film(f) {
    var half = data.uploads.some(function (u) { return u.film_id === f.id; });
    var chosen = data.grants.filter(function (g) { return g.film_id === f.id && (!g.until || g.until > Date.now()); }).length;
    var seen = !f.ready ? 'Ninguém pode ver: falta o ficheiro' : !f.published ? 'Só os admins podem ver'
      : f.access === 'members' ? 'Todos os membros o veem grátis' : chosen ? 'Só as pessoas escolhidas o veem grátis' : 'Ninguém pode ver: falta escolher pessoas';
    var upload = club.uploader('Ficheiro do filme (MP4)', function (chosen, ui) {
      if (sending) { say('Já há um envio a decorrer.'); ui.file.value = ''; return; }
      if (f.ready && !confirm(club.t('Trocar o ficheiro deste filme?'))) { ui.file.value = ''; return; }
      send(f, chosen, ui);
    });
    var sheet = club.sheet(f, function (picked) {
      say('');
      club.sendPoster('admin', f.id, picked).then(function (d) {
        if (d.error) return say(club.text(d.error));
        return load().then(function () { say('Poster guardado.'); });
      });
    }, true);
    // the Cinemateca page already has this film, with its own texts and poster
    var page = club.PAGE[f.id], onpage = page ? el('p', { className: 'ad-page', textContent: page === 'free' ? 'Este filme já está na Cinemateca e é grátis. O que mudares aqui não aparece lá.'
      : 'Este filme já está na página da Cinemateca, com os seus textos e poster. Daqui só entra o preço.' }) : '';
    var price = club.prices(f), who = audience(f), T = sheet;
    ['title', 'year', 'director', 'minutes', 'synopsis'].forEach(function (k) { keep(k, T[k]); });
    keep('rent', price.rent); keep('buy', price.buy); keep('who', who);

    var up = el('div', {}, upload), file = el('div', { className: 'cl-part' }, [el('h3', { textContent: 'Filme' })].concat(
      el('div', { className: 'cl-row' }, f.ready ? [el('small', { textContent: size(f.size) }), button('Ver filme', 'cl-btn ghost small', function () { club.player.open(f); })] : half && !(sending && sending.film === f.id) ? [el('small', { textContent: 'Envio por acabar: escolhe o mesmo ficheiro' })] : []), up));
    var guardar = el('button', { className: 'cl-btn ghost', textContent: 'Guardar' }), id = 'ad-f-' + f.id;
    guardar.setAttribute('form', id);
    var bar = el('div', { className: 'ad-save' }, [guardar, el('small', { textContent: 'Tens alterações por guardar.' })]);
    var more = el('div', { className: 'cl-row ad-more' }, [button('Apagar filme', 'cl-link', function () {
      if (sending) return say('Já há um envio a decorrer.');
      if (confirm(club.t('Apagar este filme e o seu ficheiro? Não dá para voltar atrás.'))) return act('admin/delete-film', { id: f.id }, 'Apagado.');
    })]);
    var form = el('form', { id: id }, [onpage, T.node, file,
      el('div', { className: 'cl-part' }, [el('h3', { textContent: 'Preço' }), price.node]),
      el('div', { className: 'cl-part' }, [who])]);
    var guests = people(f), fields = [].slice.call(form.querySelectorAll('[data-f]'));
    var typing = function () { return fields.some(function (i) { return get(i) !== i.was; }); };
    function check() { bar.classList.toggle('due', typing()); guests.hidden = get(who) !== 'private'; }
    form.addEventListener('input', check);

    // what `access` and `published` are for each choice. Hidden keeps the other one as it was
    function rule(v) { return v === 'none' ? { access: f.access, published: false } : { access: v, published: true }; }
    function save() {
      T.tidy();
      if (!form.checkValidity()) { box.open = true; form.reportValidity(); say(club.text('invalid_film')); return Promise.resolve({ error: 'invalid_film' }); }
      var sent = fields.map(get), now = rule(get(who)), was = rule(who.was);
      var all = function (o, v) { ['title', 'year', 'director', 'synopsis'].forEach(function (k) { o[k] = v(T[k]); }); o.minutes = T.length(v(T.minutes)); o.rent = club.cents(v(price.rent)); o.buy = club.cents(v(price.buy)); return o; };
      all(now, get); all(was, function (i) { return i.was; });
      if (now.rent !== now.rent || now.buy !== now.buy) { say(club.text('invalid_price')); return Promise.resolve({ error: 'invalid_price' }); }
      now.id = f.id; now.was = was;
      return act('admin/film', now, '', function () { fields.forEach(function (i, n) { i.was = sent[n]; }); check(); });
    }
    submit(form, save);

    var approve = f.listed ? '' : el('div', { className: 'ad-ok' }, [button(f.kept ? 'Pôr na Cinemateca' : 'Aprovar', f.kept ? 'cl-btn ghost' : 'cl-btn adm', function () {
      // what goes public is what is written here
      return (typing() ? save() : Promise.resolve({ ok: true })).then(function (d) {
        if (d.ok) return act('admin/list', { id: f.id, ok: true }, 'Aprovado. Aparece na Cinemateca dentro de um minuto.');
      });
    }), el('small', { textContent: 'Mostra a página do filme a toda a gente: título, dados, poster e preço. O vídeo não.' })]);
    if (f.listed) more.prepend(button('Tirar da Cinemateca', 'cl-link', function () { return act('admin/list', { id: f.id, ok: false }, 'Já não está na Cinemateca.'); }));
    else if (!f.kept) more.prepend(button('Deixar fora da Cinemateca', 'cl-link', function () { return act('admin/list', { id: f.id, ok: false }, 'Fica fora da Cinemateca. Não falta fazer mais nada.'); }));

    var box = el('details', { 'data-k': f.id + '/e' }, [el('summary', {}, head(f, f.listed ? 'live' : f.kept ? 'out' : 'sent', [el('small', { textContent: seen }), f.listed ? '' : missing(f)])), el('div', { className: 'ad-open' }, [form, guests, bar, more])]);
    var node = el('div', { className: 'cl-item', 'data-who': 'house', 'data-id': f.id, tabIndex: -1 }, [box, approve]);
    node.check = check; node.up = up; check();
    return node;
  }

  // Who can watch the film: three choices in plain words
  function audience(f) {
    var now = !f.published ? 'none' : f.access;
    return el('fieldset', { className: 'ad-who' }, [el('legend', { textContent: 'Quem vê o filme grátis' })].concat([
      ['none', 'Ninguém', 'Só os admins o conseguem ver.'], ['private', 'Só pessoas escolhidas', 'Escolhe-as em baixo. Usa esta para filmes à venda.'], ['members', 'Todos os membros', 'Qualquer pessoa com conta, sem pagar.']
    ].map(function (o) {
      var radio = el('input', { type: 'radio', name: 'who-' + f.id, value: o[0] }); radio.checked = now === o[0];
      return el('label', {}, [radio, el('span', {}, [el('strong', { textContent: o[1] }), el('small', { textContent: o[2] })])]);
    })));
  }

  /* a director's film: read it, watch it, then decide */
  function euro(c) { return (c / 100).toLocaleString('pt-PT', { style: 'currency', currency: 'EUR' }); }
  function guest(f) {
    var note = keep('note', el('textarea', { rows: 3, maxLength: 1000 }));
    function decide(ok) {
      if (!ok && !note.value.trim()) { say('Escreve o que é preciso mudar.'); note.focus(); return; }
      return act('admin/review', { id: f.id, sent_at: f.sent_at, ok: ok, note: note.value }, ok ? 'Aprovado. Já está na Cinemateca.' : 'Devolvido ao realizador.');
    }
    var price = f.rent || f.buy ? el('small', {}, [f.rent && el('span', { textContent: 'Alugar' }), f.rent && ' ' + euro(f.rent) + '  ', f.buy && el('span', { textContent: 'Comprar' }), f.buy && ' ' + euro(f.buy)].filter(Boolean)) : '';
    var kids = [el('div', { className: 'ad-head' }, head(f, f.review, [el('small', {}, [el('span', { textContent: 'Enviado por' }), ' ', el('span', { textContent: f.owner || '', translate: false })]), price])),
      el('p', { textContent: f.synopsis, translate: false })];
    if (f.ready) kids.push(button('Ver filme', 'cl-btn ghost', function () { club.player.open(f); }));
    if (f.review === 'back') kids.push(el('p', { textContent: f.note, translate: false }), button('Apagar', 'cl-link', function () {
      if (confirm(club.t('Apagar este filme e o seu ficheiro? Não dá para voltar atrás.'))) return act('admin/delete-film', { id: f.id }, 'Apagado.');
    }));
    if (f.review === 'sent') kids.push(field('O que é preciso mudar (só se devolveres)', note), el('div', { className: 'cl-row' }, [button('Aprovar', 'cl-btn adm', function () { return decide(true); }), button('Devolver', 'cl-btn ghost', function () { return decide(false); })]));
    if (f.review === 'live') kids.push(el('details', { 'data-k': f.id + '/r' }, [el('summary', { textContent: 'Tirar da Cinemateca' }), field('Motivo, para o realizador', note), button('Tirar', 'cl-btn ghost', function () { return decide(false); })]));
    return el('div', { className: 'cl-item ad-guest', 'data-who': 'guest', 'data-id': f.id, tabIndex: -1 }, kids);
  }

  function people(f) {
    var list = el('ul', { className: 'cl-list' }, data.grants.filter(function (g) { return g.film_id === f.id; }).map(function (g) {
      var who = el('span', { translate: false, textContent: g.email + (g.until ? ' · ' + new Date(g.until).toLocaleDateString('pt-PT') : '') });
      return el('li', {}, [who, button('Retirar', 'cl-link', function () { act('admin/grant', { film: f.id, email: g.email, remove: true }); })]);
    }));
    var mail = keep('mail', el('input', { type: 'email', required: true, maxLength: 254 })), days = keep('days', el('input', { type: 'number', min: 1, max: 3650 }));
    var form = el('form', {}, [el('div', { className: 'cl-two' }, [field('Email da pessoa', mail), field('Dias (vazio: sempre)', days)]), el('button', { className: 'cl-btn ghost', textContent: 'Dar acesso' })]);
    submit(form, function () {
      var typed = mail.value;
      return act('admin/grant', { film: f.id, email: typed, days: Number(days.value) || 0 }).then(function (d) {
        var now = rows[f.id] && rows[f.id].node.querySelector('[data-f=mail]');
        if (d.ok && now && now.value === typed) now.form.reset();
      });
    });
    return el('div', { className: 'cl-part ad-people' }, [el('h3', { textContent: 'Pessoas com acesso' }), list, form]);
  }

  function send(f, chosen, ui) {
    var job = club.send(f.id, chosen, ui);
    sending = { film: f.id, stop: job.stop }; ui.cancel.onclick = job.stop; say('');
    job.done.then(function (result) {
      sending = null; if (rows[f.id]) rows[f.id].key = '';
      return load().then(function () { say(result); });
    });
  }
  window.addEventListener('beforeunload', function (e) { if (sending) { e.preventDefault(); e.returnValue = ''; } });

  submit($('ad-new'), function () {
    var f = $('ad-new');
    return act('admin/film', { title: f.title.value, year: f.year.value }, 'Criado. Falta aprovar para aparecer na Cinemateca.').then(function (d) {
      if (!d.ok) return;
      f.reset();
      var node = rows[d.id] && rows[d.id].node; if (!node) return;
      node.querySelector('details').open = true; node.scrollIntoView({ block: 'start', behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
    });
  });
  load();
})();
