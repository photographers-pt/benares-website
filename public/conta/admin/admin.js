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
        data = a; draw(); $('cl-panel').hidden = false;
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
  var get = function (i) { return i.type === 'checkbox' ? i.checked : i.value; };
  var put = function (i, v) { if (i.type === 'checkbox') i.checked = v; else i.value = v; };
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
    var a = document.activeElement, box = from.contains(a) && a.closest('details');
    return function () {
      var n = box && (to.querySelector('[data-f="' + a.dataset.f + '"]') || to.querySelector('[data-k="' + box.dataset.k + '"] summary'));
      if (n) n.focus();
    };
  }
  function row(f) {
    var old = rows[f.id], mine = function (x) { return x.film_id === f.id; };
    var key = JSON.stringify([f, data.grants.filter(mine), data.uploads.filter(mine)]);
    if (old && (old.key === key || (sending && sending.film === f.id))) return old.node;
    var node = f.review ? guest(f) : film(f);
    if (old) after.push(carry(old.node, node));
    rows[f.id] = { key: key, node: node };
    return node;
  }
  var after = [];

  function fill(box, list) {
    [].slice.call(box.children).forEach(function (n) { if (list.indexOf(n) < 0) n.remove(); });
    list.forEach(function (n, i) { if (box.children[i] !== n) box.insertBefore(n, box.children[i] || null); });
  }

  function draw() {
    var house = data.films.filter(function (f) { return !f.review; }), guests = data.films.filter(function (f) { return f.review; });
    guests.sort(function (a, b) { return (b.review === 'sent') - (a.review === 'sent'); });      // waiting ones first
    fill($('ad-films'), house.length ? house.map(row) : [el('p', { textContent: 'Ainda não há filmes.' })]);
    fill($('ad-guests'), guests.length ? guests.map(row) : [el('p', { textContent: 'Nenhum realizador enviou filmes.' })]);
    after.splice(0).forEach(function (fn) { fn(); });
    $('ad-users').replaceChildren.apply($('ad-users'), data.users.map(function (u) {
      var who = el('span', { translate: false, textContent: u.name ? u.name + ' (' + u.email + ')' : u.email });
      if (u.role === 'admin') return el('li', {}, [who, el('span', { textContent: 'Admin' })]);
      var s = el('select', { 'aria-label': 'Papel' }, [new Option('Membro', 'member'), new Option('Realizador', 'director')]);
      s.value = u.role;
      s.addEventListener('change', function () { act('admin/role', { id: u.id, role: s.value }).then(function (d) { if (d.error) s.value = u.role; }); });
      return el('li', {}, [who, s]);
    }));
  }

  function film(f) {
    var half = data.uploads.some(function (u) { return u.film_id === f.id; });
    var state = f.ready ? size(f.size) : half ? 'Envio por acabar: escolhe o mesmo ficheiro' : 'Sem ficheiro';
    var chosen = data.grants.filter(function (g) { return g.film_id === f.id && (!g.until || g.until > Date.now()); }).length;
    var seen = !f.ready ? 'Ninguém pode ver: falta o ficheiro' : !f.published ? 'Escondido: abre Editar e marca Visível'
      : f.access === 'members' ? 'Todos os membros podem ver' : chosen ? 'Só as pessoas escolhidas podem ver' : 'Ninguém pode ver: falta escolher pessoas';
    var upload = club.uploader('Ficheiro do filme (MP4)', function (chosen, ui) {
      if (sending) { say('Já há um envio a decorrer.'); ui.file.value = ''; return; }
      if (f.ready && !confirm(club.t('Trocar o ficheiro deste filme?'))) { ui.file.value = ''; return; }
      send(f, chosen, ui);
    });
    var title = keep('title', el('input', { type: 'text', value: f.title, maxLength: 120, required: true }));
    var year = keep('year', el('input', { type: 'text', value: f.year, maxLength: 4, inputMode: 'numeric' }));
    var access = el('select', {}, [new Option('Só pessoas escolhidas', 'private'), new Option('Todos os membros', 'members')]); access.value = f.access; keep('access', access);
    var published = keep('published', el('input', { type: 'checkbox', checked: !!f.published }));
    var rent = keep('rent', el('input', { type: 'text', inputMode: 'decimal', maxLength: 7, value: club.price(f.rent) })), buy = keep('buy', el('input', { type: 'text', inputMode: 'decimal', maxLength: 7, value: club.price(f.buy) }));
    var director = keep('director', el('input', { type: 'text', value: f.director, maxLength: 120 })), minutes = keep('minutes', el('input', { type: 'text', value: f.minutes || '', maxLength: 3, inputMode: 'numeric' }));
    var synopsis = keep('synopsis', el('textarea', { rows: 4, maxLength: 1200, value: f.synopsis }));
    var length = function (t) { t = t.trim(); return !t ? null : /^\d+$/.test(t) ? Number(t) : -1; };
    var poster = el('input', { type: 'file', accept: 'image/*' });
    poster.addEventListener('change', function () {
      if (!poster.files[0]) return;
      say('');
      club.sendPoster('admin', f.id, poster.files[0]).then(function (d) {
        poster.value = '';
        if (d.error) return say(club.text(d.error));
        return load().then(function () { say('Poster guardado.'); });
      });
    });
    var form = el('form', {}, [
      el('div', { className: 'cl-two' }, [field('Título', title), field('Ano', year)]),
      el('div', { className: 'cl-two' }, [field('Realização', director), field('Duração (minutos)', minutes)]), field('Sinopse', synopsis),
      el('div', { className: 'cl-poster-row' }, [f.poster ? el('img', { alt: '', className: 'cl-thumb', src: '/api/club/poster/' + f.id + '?v=' + f.poster.slice(-20, -4) }) : '', field('Poster (vertical, formato 2:3)', poster)]),
      field('Quem pode ver o filme', access),
      el('div', { className: 'cl-half' }, [field('Preço para alugar (€)', rent), field('Preço para comprar (€)', buy)]),
      el('small', { textContent: 'Mínimo 5 €. Vazio: sem essa opção.' }),
      el('label', { className: 'cl-check' }, [published, el('span', { textContent: 'Visível para quem tem acesso' })]),
      el('div', { className: 'cl-row' }, [el('button', { className: 'cl-btn ghost', textContent: 'Guardar' }), button('Apagar filme', 'cl-link', function () {
        if (sending) return say('Já há um envio a decorrer.');
        if (confirm(club.t('Apagar este filme e o seu ficheiro? Não dá para voltar atrás.'))) act('admin/delete-film', { id: f.id }, 'Apagado.');
      })])
    ]);
    submit(form, function () {
      // as the server will keep them, so the next save compares equal
      [title, year, director].forEach(function (i) { i.value = i.value.trim(); });
      synopsis.value = synopsis.value.replace(/\s+/g, ' ').trim();
      var fields = [].slice.call(form.querySelectorAll('[data-f]')), sent = fields.map(get);
      var now = { id: f.id, title: title.value, year: year.value, access: access.value, published: published.checked, rent: club.cents(rent.value), buy: club.cents(buy.value), director: director.value, synopsis: synopsis.value, minutes: length(minutes.value) };
      if (now.rent !== now.rent || now.buy !== now.buy) { say(club.text('invalid_price')); return Promise.resolve(); }
      now.was = { title: title.was, year: year.was, access: access.was, published: published.was, rent: club.cents(rent.was), buy: club.cents(buy.was), director: director.was, synopsis: synopsis.was, minutes: length(minutes.was) };
      return act('admin/film', now, '', function () { fields.forEach(function (i, n) { i.was = sent[n]; }); });
    });

    // unsaved typing would not be what goes public
    var typing = function () { return [].some.call(form.querySelectorAll('[data-f]'), function (i) { return get(i) !== i.was; }); };
    var approve = el('div', {}, f.listed ? [button('Tirar da Cinemateca', 'cl-link', function () { return act('admin/list', { id: f.id, ok: false }, 'Já não está na Cinemateca.'); })]
      : [button('Aprovar', 'cl-btn', function () {
        if (typing()) return say('Guarda primeiro as alterações.');
        return act('admin/list', { id: f.id, ok: true }, 'Aprovado. Aparece na Cinemateca dentro de um minuto.');
      }), el('small', { textContent: 'Todos passam a ver o título, os dados e o poster. O filme em si só o vê quem tem acesso.' })]);
    var kids = [el('strong', { textContent: f.title, translate: false }), el('small', { textContent: state }), el('small', { className: 'cl-seen', textContent: seen }), el('small', { className: 'cl-seen', textContent: f.listed ? STATE.live : STATE.sent }), approve].concat(upload,
      f.ready ? [button('Ver filme', 'cl-link', function () { club.player.open(f); })] : [], [el('details', { 'data-k': f.id + '/e' }, [el('summary', { textContent: 'Editar' }), form])]);
    if (f.access === 'private') kids.push(people(f));
    return el('div', { className: 'cl-item' }, kids);
  }

  /* a director's film: read it, watch it, then decide */
  var STATE = { sent: 'À espera de aprovação', live: 'Na Cinemateca', back: 'Devolvido ao realizador' };
  function euro(c) { return (c / 100).toLocaleString('pt-PT', { style: 'currency', currency: 'EUR' }); }
  function guest(f) {
    var note = keep('note', el('textarea', { rows: 3, maxLength: 1000 }));
    function decide(ok) {
      if (!ok && !note.value.trim()) { say('Escreve o que é preciso mudar.'); note.focus(); return; }
      return act('admin/review', { id: f.id, sent_at: f.sent_at, ok: ok, note: note.value }, ok ? 'Aprovado. Já está na Cinemateca.' : 'Devolvido ao realizador.');
    }
    var facts = [f.year, f.director, f.minutes && f.minutes + ' min'].filter(Boolean).join(' · ');
    var price = el('small', {}, [f.rent && el('span', { textContent: 'Alugar' }), f.rent && ' ' + euro(f.rent) + '  ', f.buy && el('span', { textContent: 'Comprar' }), f.buy && ' ' + euro(f.buy)].filter(Boolean));
    var kids = [el('div', { className: 'cl-guest' }, [
      f.poster ? el('img', { alt: '', src: '/api/club/poster/' + f.id + '?v=' + f.sent_at }) : '',
      el('div', {}, [el('strong', { textContent: f.title, translate: false }), el('small', { textContent: facts, translate: false }), el('small', { textContent: f.owner || '', translate: false }), price,
        el('small', { className: 'cl-seen', textContent: STATE[f.review] })])]),
      el('p', { textContent: f.synopsis, translate: false })];
    if (f.ready) kids.push(button('Ver filme', 'cl-btn ghost', function () { club.player.open(f); }));
    if (f.review === 'back') kids.push(el('p', { textContent: f.note, translate: false }), button('Apagar', 'cl-link', function () {
      if (confirm(club.t('Apagar este filme e o seu ficheiro? Não dá para voltar atrás.'))) return act('admin/delete-film', { id: f.id }, 'Apagado.');
    }));
    if (f.review === 'sent') kids.push(field('O que é preciso mudar (só se devolveres)', note), el('div', { className: 'cl-row' }, [button('Aprovar', 'cl-btn', function () { return decide(true); }), button('Devolver', 'cl-btn ghost', function () { return decide(false); })]));
    if (f.review === 'live') kids.push(el('details', { 'data-k': f.id + '/r' }, [el('summary', { textContent: 'Tirar da Cinemateca' }), field('Motivo, para o realizador', note), button('Tirar', 'cl-btn ghost', function () { return decide(false); })]));
    return el('div', { className: 'cl-item' }, kids);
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
    return el('details', { 'data-k': f.id + '/p' }, [el('summary', { textContent: 'Pessoas com acesso' }), list, form]);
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
    return act('admin/film', { title: f.title.value, year: f.year.value }, 'Criado. Falta aprovar para aparecer na Cinemateca.').then(function (d) { if (d.ok) f.reset(); });
  });
  load();
})();
