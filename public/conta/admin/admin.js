/* /conta/admin/: films, their files, who can watch, and people. The server checks the role on every call (src/club.js) */
(function () {
  'use strict';
  var $ = function (id) { return document.getElementById(id); }, call = club.call, el = club.el;
  var data = null, sending = null;                     // sending: { film, stop }. One upload at a time
  var rows = {};                                       // film id → { key, node }: only films that changed are drawn again
  function say(t) { $('cl-msg').textContent = t || ''; }
  var size = function (n) { return n >= 1e9 ? (n / 1e9).toFixed(2) + ' GB' : Math.max(1, Math.round(n / 1e6)) + ' MB'; };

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
  function act(path, body, done) {
    say('');
    return call(path, body).then(function (d) {
      if (d.error && ['log_in', 'no_access', 'changed'].indexOf(d.error) < 0) { say(club.text(d.error)); return d; }
      return load().then(function () { say(d.error ? club.text(d.error) : done || 'Guardado.'); return d; });
    });
  }
  function field(label, input) { return el('label', {}, [el('span', { textContent: label }), input]); }
  function button(text, cls, fn) { var b = el('button', { type: 'button', className: cls, textContent: text }); b.addEventListener('click', fn); return b; }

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
    var node = film(f);
    if (old) after.push(carry(old.node, node));
    rows[f.id] = { key: key, node: node };
    return node;
  }
  var after = [];

  function draw() {
    var box = $('ad-films'), list = data.films.length ? data.films.map(row) : [el('p', { textContent: 'Ainda não há filmes.' })];
    [].slice.call(box.children).forEach(function (n) { if (list.indexOf(n) < 0) n.remove(); });
    list.forEach(function (n, i) { if (box.children[i] !== n) box.insertBefore(n, box.children[i] || null); });
    after.splice(0).forEach(function (fn) { fn(); });
    $('ad-users').replaceChildren.apply($('ad-users'), data.users.map(function (u) {
      var who = el('span', { translate: false, textContent: u.name ? u.name + ' (' + u.email + ')' : u.email });
      if (u.role === 'admin') return el('li', {}, [who, el('span', { textContent: 'Admin' })]);
      var s = el('select', { 'aria-label': 'Papel' }, [new Option('Membro', 'member'), new Option('Realizador', 'director')]);
      s.value = u.role;
      s.addEventListener('change', function () { act('admin/role', { id: u.id, role: s.value }); });
      return el('li', {}, [who, s]);
    }));
  }

  function film(f) {
    var half = data.uploads.some(function (u) { return u.film_id === f.id; });
    var state = f.ready ? size(f.size) : half ? 'Envio por acabar: escolhe o mesmo ficheiro' : 'Sem ficheiro';
    var chosen = data.grants.filter(function (g) { return g.film_id === f.id && (!g.until || g.until > Date.now()); }).length;
    var seen = !f.ready ? 'Ninguém pode ver: falta o ficheiro' : !f.published ? 'Escondido: abre Editar e marca Visível'
      : f.access === 'members' ? 'Todos os membros podem ver' : chosen ? 'Só as pessoas escolhidas podem ver' : 'Ninguém pode ver: falta escolher pessoas';
    var file = el('input', { type: 'file', accept: 'video/mp4,.mp4' });
    var note = el('small', { role: 'status', textContent: '' }), bar = el('div', { className: 'cl-bar', hidden: true }, [el('i')]);
    var cancel = button('Parar', 'cl-link', function () { if (sending) sending.stop(); }); cancel.hidden = true;
    file.addEventListener('change', function () {
      var chosen = file.files[0]; if (!chosen) return;
      if (sending) { say('Já há um envio a decorrer.'); file.value = ''; return; }
      if (f.ready && !confirm(club.t('Trocar o ficheiro deste filme?'))) { file.value = ''; return; }
      send(f, chosen, { note: note, bar: bar, cancel: cancel, file: file });
    });

    var title = keep('title', el('input', { type: 'text', value: f.title, maxLength: 120, required: true }));
    var year = keep('year', el('input', { type: 'text', value: f.year, maxLength: 4, inputMode: 'numeric' }));
    var access = el('select', {}, [new Option('Só pessoas escolhidas', 'private'), new Option('Todos os membros', 'members')]); access.value = f.access; keep('access', access);
    var published = keep('published', el('input', { type: 'checkbox', checked: !!f.published }));
    var form = el('form', {}, [
      el('div', { className: 'cl-two' }, [field('Título', title), field('Ano', year)]), field('Quem pode ver', access),
      el('label', { className: 'cl-check' }, [published, el('span', { textContent: 'Visível para quem tem acesso' })]),
      el('div', { className: 'cl-row' }, [el('button', { className: 'cl-btn ghost', textContent: 'Guardar' }), button('Apagar filme', 'cl-link', function () {
        if (sending) return say('Já há um envio a decorrer.');
        if (confirm(club.t('Apagar este filme e o seu ficheiro? Não dá para voltar atrás.'))) act('admin/delete-film', { id: f.id }, 'Apagado.');
      })])
    ]);
    submit(form, function () {
      var now = { id: f.id, title: title.value, year: year.value, access: access.value, published: published.checked };
      now.was = { title: title.was, year: year.was, access: access.was, published: published.was };
      return act('admin/film', now).then(function (d) {
        if (d.ok) { title.was = now.title; year.was = now.year; access.was = now.access; published.was = now.published; }
      });
    });

    var kids = [el('strong', { textContent: f.title, translate: false }), el('small', { textContent: state }), el('small', { className: 'cl-seen', textContent: seen }), field('Ficheiro do filme (MP4)', file), bar, note, cancel,
      el('details', { 'data-k': f.id + '/e' }, [el('summary', { textContent: 'Editar' }), form])];
    if (f.access === 'private') kids.push(people(f));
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

  /* Sends the file in pieces, three at a time. A piece that fails is tried again, waiting longer each time.
     Choosing the same file after a stop goes on from the pieces that already arrived. */
  function send(f, file, ui) {
    var stopped = false, running = [], sent = {}, total = file.size, halt;
    var stopping = new Promise(function (ok, no) { halt = function () { stopped = true; running.slice().forEach(function (x) { x.abort(); }); no('stop'); }; });
    sending = { film: f.id, stop: halt };
    ui.file.disabled = true; ui.bar.hidden = false; ui.cancel.hidden = false; ui.note.textContent = 'A começar…'; say('');

    function progress() {
      var n = Object.keys(sent).reduce(function (a, k) { return a + sent[k]; }, 0);
      ui.bar.firstChild.style.width = (n / total * 100).toFixed(1) + '%';
      ui.note.textContent = Math.floor(n / total * 100) + '% · ' + size(n) + ' / ' + size(total);
    }
    function put(up, n) {
      var blob = file.slice((n - 1) * up.part, n * up.part);
      return new Promise(function (ok, no) {
        var x = new XMLHttpRequest(); running.push(x);
        x.open('PUT', '/api/club/admin/upload/part?upload=' + encodeURIComponent(up.upload) + '&n=' + n);
        x.setRequestHeader('Content-Type', 'application/octet-stream');
        x.upload.onprogress = function (e) { sent[n] = Math.min(e.loaded, blob.size); progress(); };
        x.onloadend = function () {
          running.splice(running.indexOf(x), 1);
          if (x.status === 200) { sent[n] = blob.size; progress(); return ok(); }
          sent[n] = 0; no(x.status);
        };
        x.send(blob);
      });
    }
    function piece(up, n, tries) {
      if (stopped) return Promise.reject('stop');
      return put(up, n).catch(function (status) {
        if (stopped) throw 'stop';
        if ((status >= 400 && status < 500 && status !== 429) || tries >= 6) throw status === 401 ? 'log_in' : 'network';
        return new Promise(function (r) { setTimeout(r, 1000 * Math.pow(2, tries)); }).then(function () { return piece(up, n, tries + 1); });
      });
    }
    var work = call('admin/upload/start', { film: f.id, size: total, mark: file.name + '|' + file.lastModified }).then(function (up) {
      if (up.error) throw up.error;
      if (stopped) throw 'stop';
      var todo = [], last = Math.ceil(total / up.part);
      for (var n = 1; n <= last; n++) { if (up.have.indexOf(n) < 0) todo.push(n); else sent[n] = Math.min(up.part, total - (n - 1) * up.part); }
      progress();
      function next() { return todo.length ? piece(up, todo.shift(), 0).then(next) : null; }
      return Promise.all([next(), next(), next()]).then(function () {
        ui.note.textContent = 'A terminar…'; ui.cancel.hidden = true;
        return call('admin/upload/finish', { upload: up.upload });
      }).then(function (d) {
        if (d.error !== 'network') return d;
        return call('admin/upload/finish', { upload: up.upload }).then(function (d) { return d.error === 'no_upload' ? { ok: true } : d; });   // the first one had worked
      });
    });
    Promise.race([work, stopping]).then(function (d) { if (d.error) throw d.error; return 'Filme enviado.'; }).catch(function (e) {
      stopped = true; running.slice().forEach(function (x) { x.abort(); });
      return e === 'stop' ? 'Envio parado. Escolhe o mesmo ficheiro para continuar.' : club.text(typeof e === 'string' ? e : 'other');
    }).then(function (result) {
      sending = null; if (rows[f.id]) rows[f.id].key = '';
      ui.file.disabled = false; ui.file.value = ''; ui.cancel.hidden = true; ui.bar.hidden = true; ui.note.textContent = '';
      return load().then(function () { say(result); });
    });
  }
  window.addEventListener('beforeunload', function (e) { if (sending) { e.preventDefault(); e.returnValue = ''; } });

  submit($('ad-new'), function () {
    var f = $('ad-new');
    return act('admin/film', { title: f.title.value, year: f.year.value }, 'Criado.').then(function (d) { if (d.ok) f.reset(); });
  });
  load();
})();
