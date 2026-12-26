/* /conta/realizador/: a director's own films. A form being filled in is never drawn again behind
   the person's back: after a save, a poster or an upload only the small parts that changed are updated.
   The rules (who, when, what is missing) are checked again by the server: src/club.js */
(function () {
  'use strict';
  var $ = function (id) { return document.getElementById(id); }, call = club.call, el = club.el;
  var data = null, sending = null, me = '', mine = false;
  function say(t) { $('cl-msg').textContent = t || ''; }
  function euro(c) { return (c / 100).toLocaleString('pt-PT', { style: 'currency', currency: 'EUR' }); }
  // "3,50" → 350. Empty → null (not offered). Anything else → NaN
  function cents(t) { t = t.trim().replace('€', '').trim(); return !t ? null : /^\d{1,3}([.,]\d{1,2})?$/.test(t) ? Math.round(parseFloat(t.replace(',', '.')) * 100) : NaN; }
  function field(label, input, hint) { return el('label', {}, [el('span', { textContent: label }), input].concat(hint ? [el('small', { textContent: hint })] : [])); }
  function button(text, cls, fn) { var b = el('button', { type: 'button', className: cls, textContent: text }); b.addEventListener('click', function () { if (!b.busy) { b.busy = true; Promise.resolve(fn()).then(function () { b.busy = false; }); } }); return b; }

  // only: the film to draw again; the others may have text that isn't saved yet
  function load(only) {
    return call('me').then(function (d) {
      if (d.error) return say(club.text(d.error));
      var user = d.user, maker = !!user && user.role === 'director', ok = maker || (!!user && user.owns);
      $('cl-again').hidden = !(me && d.open && !user);
      if (me && d.open && !user) return say(club.text('log_in'));      // keep the page: there may be text that isn't saved
      $('di-new-box').hidden = document.querySelector('.cl-how').hidden = !maker;
      $('cl-closed').hidden = d.open; $('cl-enter').hidden = !d.open || !!user; $('cl-not').hidden = !user || ok;
      if (!ok || (me && me !== user.email)) { $('cl-panel').hidden = true; if (ok) location.reload(); return; }
      me = user.email; mine = maker;
      return call('director').then(function (a) {
        if (a.error) return say(club.text(a.error));
        data = a;
        var box = $('di-films'), old = {};
        [].forEach.call(box.children, function (n) { old[n.dataset.id] = n; });
        box.replaceChildren.apply(box, a.films.map(function (f) { return only && old[f.id] && only !== f.id ? old[f.id] : film(f); }));
        var again = only && [].filter.call(box.children, function (n) { return n.dataset.id === only; })[0];
        if (again) again.focus({ preventScroll: true });
        $('cl-panel').hidden = false;
      });
    });
  }
  function act(path, body, done, only) {
    say(''); body.as = me;
    return call(path, body).then(function (d) {
      if (d.error && ['log_in', 'no_access', 'other_account', 'not_editable'].indexOf(d.error) < 0) { say(club.text(d.error)); return d; }
      return load(only || d.id).then(function () { say(d.error ? club.text(d.error) : done); return d; });
    });
  }

  var STATE = { draft: 'Rascunho', sent: 'À espera de aprovação', back: 'Precisa de alterações', live: 'Na Cinemateca' };

  // Price fields with the split under them
  function prices(f, cut) {
    var show = function (c) { return c === null ? '' : (c / 100).toFixed(2).replace('.', ','); };
    var rent = el('input', { type: 'text', inputMode: 'decimal', maxLength: 7, value: show(f.rent) }), buy = el('input', { type: 'text', inputMode: 'decimal', maxLength: 7, value: show(f.buy) });
    var table = el('div', { className: 'cl-split' });
    function paint() {
      var lines = [['Alugar', cents(rent.value)], ['Comprar', cents(buy.value)]].filter(function (l) { return l[1]; });
      if (cut === null) { table.replaceChildren(el('p', { textContent: 'O club ainda não definiu a sua parte. Podes preparar tudo; envias quando estiver definida.' })); return; }
      table.replaceChildren.apply(table, lines.map(function (l) {
        var club_ = Math.round(l[1] * cut / 100);
        return el('div', {}, [el('span', { textContent: l[0] }), el('span', {}, [el('small', { textContent: 'Preço' }), euro(l[1])]),
          el('span', {}, [el('small', {}, [el('span', { textContent: 'Club' }), ' ' + cut + '%']), euro(club_)]),
          el('span', { className: 'you' }, [el('small', {}, [el('span', { textContent: 'Recebes' }), ' ' + (100 - cut) + '%']), euro(l[1] - club_)])]);
      }).concat(el('p', { textContent: 'O club paga as taxas de pagamento e o IVA com a sua parte. As vendas ainda não estão abertas.' })));
    }
    rent.addEventListener('input', paint); buy.addEventListener('input', paint); paint();
    return {
      nodes: [el('div', { className: 'cl-half' }, [field('Preço para alugar (€)', rent), field('Preço para comprar (€)', buy)]), el('small', { textContent: 'Podes deixar um vazio se não quiseres essa opção. Mínimo 0,50 €.' }), table],
      read: function () { return { rent: cents(rent.value), buy: cents(buy.value) }; }
    };
  }
  function goodPrices(p) { if (p.rent !== p.rent || p.buy !== p.buy) { say(club.text('invalid_price')); return false; } return true; }

  function film(f) {
    var head = el('strong', { textContent: f.title, translate: false }), top = el('div', { className: 'cl-row cl-head' }, [head, el('span', { className: 'cl-state ' + f.review, textContent: STATE[f.review] })]);
    var node = el('section', { className: 'cl-item', 'data-id': f.id, tabIndex: -1 }, [top]);
    if (f.review === 'back' && f.note) node.append(el('p', { className: 'cl-note' }, [el('small', { textContent: 'Mensagem do club' }), el('span', { textContent: f.note, translate: false })]));
    node.append.apply(node, f.review === 'sent' || f.review === 'live' ? done(f) : mine ? draft(f, head) : [remove(f)]);
    return node;
  }

  function remove(f) {
    return button('Apagar', 'cl-link', function () {
      if (sending) return say('Já há um envio a decorrer.');
      if (confirm(club.t('Apagar este filme e o seu ficheiro? Não dá para voltar atrás.'))) return act('director/delete', { id: f.id }, 'Apagado.', f.id);
    });
  }

  function done(f) {
    var p = prices(f, f.cut);
    return [button('Ver filme', 'cl-btn ghost', function () { club.player.open(f); })].concat(p.nodes, el('div', { className: 'cl-row' }, [
      !mine ? '' : button('Guardar preço', 'cl-btn', function () { var v = p.read(); if (!goodPrices(v)) return; return act('director/prices', { id: f.id, rent: v.rent, buy: v.buy }, 'Guardado.', f.id); }),
      button(f.review === 'live' ? 'Tirar da Cinemateca para alterar' : 'Cancelar envio para alterar', 'cl-link', function () {
        if (confirm(club.t('O filme volta a rascunho e tem de ser aprovado outra vez. Continuar?'))) return act('director/withdraw', { id: f.id }, 'Já podes alterar o filme.', f.id);
      })]));
  }

  function draft(f, head) {
    var cut = data.cut;                                // what this person sees and accepts, even if the club changes it meanwhile
    var busy = function () { if (sending) say('Já há um envio a decorrer.'); return !!sending; };
    var title = el('input', { type: 'text', value: f.title, maxLength: 120 }), year = el('input', { type: 'text', value: f.year, maxLength: 4, inputMode: 'numeric' });
    var director = el('input', { type: 'text', value: f.director, maxLength: 120 }), minutes = el('input', { type: 'text', value: f.minutes || '', maxLength: 3, inputMode: 'numeric' });
    var synopsis = el('textarea', { rows: 4, maxLength: 1200, value: f.synopsis }), p = prices(f, cut);
    function save() {
      var v = p.read(), m = minutes.value.trim();
      if (!goodPrices(v)) return Promise.resolve({ error: 'invalid_price' });
      return call('director/film', { id: f.id, as: me, title: title.value, year: year.value, director: director.value, synopsis: synopsis.value, minutes: !m ? null : /^\d+$/.test(m) ? Number(m) : -1, rent: v.rent, buy: v.buy })
        .then(function (d) {
          if (d.error) say(club.text(d.error)); else { $('cl-again').hidden = true; head.textContent = title.value.trim(); }
          return d;
        });
    }

    var poster = el('input', { type: 'file', accept: 'image/*' });
    var pic = el('img', { alt: '', className: 'cl-thumb', hidden: !f.poster });
    function showPoster() { pic.hidden = !f.poster; if (f.poster) pic.src = '/api/club/poster/' + f.id + '?v=' + f.poster.slice(-20, -4); }
    showPoster();
    poster.addEventListener('change', function () {
      var chosen = poster.files[0]; if (!chosen) return;
      say('');
      shrink(chosen).then(function (blob) {
        return fetch('/api/club/director/poster?film=' + f.id, { method: 'PUT', headers: { 'Content-Type': 'image/jpeg' }, body: blob }).then(function (r) { return r.json(); });
      }).catch(function (e) { return { error: e === 'image' ? 'invalid_poster' : 'network' }; }).then(function (d) {
        poster.value = '';
        if (d.error) return failed(d);
        return refresh().then(function () { say('Poster guardado.'); });
      });
    });

    var upload = club.uploader(f.ready ? 'Trocar o ficheiro (MP4)' : 'Filme (MP4, até 15 GB)', function (chosen, ui) {
      if (busy()) { ui.file.value = ''; return; }
      var job = club.send(f.id, chosen, ui);
      sending = { film: f.id }; ui.cancel.onclick = job.stop; say('');
      job.done.then(function (result) { sending = null; return refresh().then(function () { say(result); }); });
    });
    var state = el('div', { className: 'cl-row' });
    function showFile() {
      var half = data.uploads.some(function (u) { return u.film_id === f.id; });
      state.replaceChildren.apply(state, f.ready ? [el('small', {}, [el('span', { textContent: 'Filme enviado' }), ' · ' + club.size(f.size)]), button('Ver filme', 'cl-link', function () { club.player.open(f); })]
        : half ? [el('small', { textContent: 'Envio por acabar: escolhe o mesmo ficheiro' })] : []);
    }
    showFile();
    // What the server has now, without touching the fields
    function refresh() {
      return call('director').then(function (a) {
        if (a.error) return;
        data.uploads = a.uploads;
        var now = a.films.filter(function (x) { return x.id === f.id; })[0]; if (!now) return;
        f.ready = now.ready; f.size = now.size; f.poster = now.poster; showPoster(); showFile();
      });
    }
    function failed(d) {
      if (['log_in', 'not_editable', 'other_account', 'no_access'].indexOf(d.error) < 0) return say(club.text(d.error));
      return load(f.id).then(function () { say(club.text(d.error)); });
    }
    function saved(then) { say(''); return save().then(function (d) { return d.error ? d.error === 'invalid_price' ? null : failed(d) : then(); }); }

    var agree = el('input', { type: 'checkbox' });
    var terms = cut === null ? [] : [el('label', { className: 'cl-check' }, [agree, el('span', {}, [el('span', { textContent: 'Tenho os direitos deste filme e aceito que o club fique com' }), ' ' + cut + '%.'])])];
    var send = button('Enviar para aprovação', 'cl-btn', function () {
      if (busy()) return;
      return saved(function () {
        var v = p.read(), miss = [[!director.value.trim(), 'realização'], [!synopsis.value.trim(), 'sinopse'], [!f.poster, 'poster'], [!f.ready, 'filme'], [v.rent === null && v.buy === null, 'preço']].filter(function (m) { return m[0]; });
        if (miss.length) return say(club.t('Falta:') + ' ' + miss.map(function (m) { return club.t(m[1]); }).join(', ') + '.');
        if (cut === null) return call('director').then(function (a) { if (a.error || a.cut === null) return say(club.text('no_cut')); return load(f.id).then(function () { say(club.text('cut_changed')); }); });
        if (!agree.checked) { say('Confirma primeiro os direitos e a divisão.'); agree.focus(); return; }
        return act('director/submit', { id: f.id, agree: true, cut: cut }, 'Enviado. Avisamos-te por email.', f.id).then(function (d) { if (d.error === 'cut_changed') return load(f.id).then(function () { say(club.text(d.error)); }); });
      });
    });
    return [field('Título', title), el('div', { className: 'cl-half' }, [field('Ano', year), field('Duração (minutos)', minutes)]), field('Realização', director), field('Sinopse', synopsis),
      el('div', { className: 'cl-poster-row' }, [pic, field('Poster', poster, 'Vertical, formato 2:3')])].concat(upload, state, el('h3', { textContent: 'Preço' }), p.nodes, terms, el('div', { className: 'cl-row' }, [send,
      button('Guardar rascunho', 'cl-btn ghost', function () { return saved(function () { say('Guardado.'); }); }),
      remove(f)]));
  }

  // Smaller, and without the photo's hidden data (place, camera)
  function shrink(file) {
    return new Promise(function (ok, no) {
      var img = new Image(), url = URL.createObjectURL(file);
      img.onerror = function () { URL.revokeObjectURL(url); no('image'); };
      img.onload = function () {
        var k = Math.min(1, 1200 / img.naturalWidth, 1800 / img.naturalHeight), c = document.createElement('canvas');
        c.width = Math.max(1, Math.round(img.naturalWidth * k)); c.height = Math.max(1, Math.round(img.naturalHeight * k));
        var x = c.getContext('2d'); x.fillStyle = '#000'; x.fillRect(0, 0, c.width, c.height); x.drawImage(img, 0, 0, c.width, c.height);
        URL.revokeObjectURL(url);
        c.toBlob(function (b) { if (b) ok(b); else no('image'); }, 'image/jpeg', .88);
      };
      img.src = url;
    });
  }

  var fresh = $('di-new');
  fresh.addEventListener('submit', function (e) {
    e.preventDefault();
    if (fresh.busy) return;
    fresh.busy = true;
    act('director/film', { title: fresh.title.value }, 'Criado. Preenche os dados em cima.').then(function (d) { fresh.busy = false; if (d.ok) fresh.reset(); });
  });
  addEventListener('beforeunload', function (e) { if (sending) { e.preventDefault(); e.returnValue = ''; } });
  // back from logging in on another tab
  document.addEventListener('visibilitychange', function () {
    if (document.hidden || $('cl-again').hidden) return;
    call('me').then(function (d) { if (d.user && d.user.email === me) { $('cl-again').hidden = true; say(''); } });
  });
  load();
})();
