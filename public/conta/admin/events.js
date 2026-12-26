/* Events, in /conta/admin/: make one, say what each card gets, open and close it. The server side is src/pass.js */
(function () {
  'use strict';
  var el = club.el, rows = {}, fresh = null;
  var KNOWN = ['Bebida grátis', 'Bilhete extra'];      // translated on the pass; anything else shows as it was written
  var ENTRY = [['all', 'Grátis: bilhete para todos'], ['paid', 'Pago: subscritores grátis']];

  function field(label, input, cls) { return el('label', { className: cls || '' }, [el('span', { textContent: label }), input]); }
  function number(name, label, value) { return field(label, el('input', { type: 'number', name: name, min: 0, max: 20, step: 1, required: true, value: value, inputMode: 'numeric' })); }

  function offer(i, totals) {
    var out = el('button', { type: 'button', className: 'cl-link', textContent: 'Retirar' });
    var row = el('div', { className: 'ev-offer' }, [
      field('Oferta', el('input', { type: 'text', name: 'label', maxLength: 40, required: true, value: i.label })), number('metal', 'Quantidade', i.metal), out]);
    row.querySelector('[name=label]').setAttribute('list', 'ev-known');
    row.dataset.k = i.k || '';
    out.addEventListener('click', function () {
      if (i.k && totals && totals()[i.k] && !confirm(club.t('Já demos algumas destas ofertas. Retirar na mesma?'))) return;
      out.form.dirty = true; row.remove();
    });
    return row;
  }

  function editor(e, act, done, totals) {
    var get = function (n) { return form.querySelector('[name=' + n + ']'); };
    var entry = el('select', { name: 'entry' }, ENTRY.map(function (o) { return new Option(o[1], o[0]); }));
    entry.value = e.entry;
    var price = field('Preço (€)', el('input', { type: 'number', name: 'price', min: 1, max: 500, step: 0.01, inputMode: 'decimal', value: e.price ? e.price / 100 : '' }));
    function priced() { price.hidden = price.querySelector('input').disabled = entry.value !== 'paid'; }
    entry.addEventListener('change', priced); priced();
    function tick(name, label, on) { return el('label', { className: 'cl-check' }, [el('input', { type: 'checkbox', name: name, checked: !!on }), el('span', { textContent: label })]); }
    var offers = el('div', { className: 'ev-offers' }, e.items.map(function (i) { return offer(i, totals); }));
    var more = el('button', { type: 'button', className: 'cl-link', textContent: 'Juntar oferta' });
    more.addEventListener('click', function () { var r = offer({ label: '', metal: 1 }); offers.append(r); form.dirty = true; r.querySelector('input').focus(); });
    var form = el('form', {}, [
      field('Nome do evento', el('input', { type: 'text', name: 'title', maxLength: 120, required: true, value: e.title })),
      el('div', { className: 'ev-two' }, [field('Data', el('input', { type: 'date', name: 'day', required: true, value: e.day })), field('Hora', el('input', { type: 'time', name: 'time', value: e.time || '' })), field('Entrada', entry), price]),
      field('Local', el('input', { type: 'text', name: 'place', maxLength: 120, value: e.place })),
      tick('shown', 'Mostrar na página Eventos', e.shown),
      tick('test', 'Evento de teste: comprar não cobra nada', e.test),
      el('p', { className: 'ev-note', textContent: 'Ainda não há pagamentos no site. Um evento pago só se pode comprar se for de teste.' }),
      el('p', { className: 'ev-note', textContent: 'Ofertas: só para o cartão metálico. Quantas recebe cada pessoa neste evento.' }), offers, more,
      el('button', { className: 'cl-btn' + (e.id ? ' ghost' : ''), textContent: e.id ? 'Guardar' : 'Criar evento' })]);
    form.addEventListener('input', function () { form.dirty = true; });
    // Another admin changed this event: what was typed here and not saved goes on to the new form
    var FIELDS = ['title', 'day', 'time', 'entry', 'price', 'place', 'shown', 'test'], now = function (n) { var i = get(n); return i.type === 'checkbox' ? i.checked : i.value; }, first = {};
    FIELDS.forEach(function (n) { first[n] = now(n); });
    form.typed = function () { var t = {}; if (form.dirty) FIELDS.forEach(function (n) { if (now(n) !== first[n]) t[n] = now(n); }); return t; };
    form.type = function (t) { Object.keys(t).forEach(function (n) { var i = get(n); if (i.type === 'checkbox') i.checked = t[n]; else i.value = t[n]; form.dirty = true; }); priced(); };
    form.save = function (sure) {
      if (form.busy) return Promise.resolve({ error: 'busy' });
      form.busy = true;
      return act('admin/event', { id: e.id, sure: sure === true, title: get('title').value, day: get('day').value, place: get('place').value, entry: entry.value, time: get('time').value,
        price: entry.value === 'paid' && get('price').value ? Math.round(Number(get('price').value) * 100) : null, shown: get('shown').checked, test: get('test').checked,
        items: [].map.call(offers.children, function (r) { var v = function (n) { return r.querySelector('[name=' + n + ']').value; }; return { k: r.dataset.k, label: v('label'), metal: Number(v('metal')) }; }),
        was: e.id && { title: e.title, day: e.day, place: e.place, entry: e.entry, items: e.items, time: e.time, price: e.price, shown: e.shown, test: e.test }
      }, e.id ? 'Guardado.' : 'Criado.', done).then(function (d) {
        form.busy = false;
        if (d.error === 'tickets_lost' && confirm(club.t('Pessoas que ficam sem bilhete') + ': ' + d.n + '. ' + club.t('Guardar na mesma?'))) return form.save(true);
        return d;
      });
    };
    form.addEventListener('submit', function (ev) { ev.preventDefault(); form.save(); });
    return form;
  }

  function button(text, cls, fn) {
    var b = el('button', { type: 'button', className: cls, textContent: text });
    b.addEventListener('click', function () { if (b.busy) return; b.busy = true; Promise.resolve(fn()).then(function () { b.busy = false; }); });
    return b;
  }

  function draw(e, act, another, people) {
    var totals = e.totals, id = e.id, sold = e.tickets || 0; e = Object.assign({}, e, { totals: undefined, tickets: undefined });
    // The row and its form are kept apart: opening or closing an event doesn't touch what is being typed
    var saved = JSON.stringify([e.title, e.day, e.place, e.entry, e.items, e.time, e.price, e.shown, e.test]), key = JSON.stringify([e, another, !!sold]), old = rows[id], mine = old || (rows[id] = {});
    mine.totals = totals; mine.sold = e.open || e.day >= new Date(Date.now() - new Date().getTimezoneOffset() * 60e3).toISOString().slice(0, 10) ? sold : 0;      // nobody loses anything from a past event
    if (mine.saved !== saved) {
      var typed = mine.form ? mine.form.typed() : {};
      var edit = el('details', { className: 'ad-card' }, [el('summary', { textContent: 'Editar evento' }), mine.form = editor(e, act, function () { mine.form.dirty = false; }, function () { return mine.totals; }),
        button('Apagar evento', 'cl-link', function () { if (confirm((mine.sold ? club.t('Pessoas que ficam sem bilhete') + ': ' + mine.sold + '. ' : '') + club.t('Apagar este evento? Deixa de contar no historial de quem foi. Não dá para voltar atrás.'))) return act('admin/event-delete', { id: id }, 'Apagado.'); })]);
      mine.form.type(typed);
      if (mine.edit) edit.open = mine.edit.open;
      mine.edit = edit; mine.saved = saved; mine.key = '';
    }
    if (mine.key !== key) {
      mine.key = key;
      mine.node = el('div', { className: 'cl-item ev' + (e.open ? ' open' : '') }, [
        el('div', { className: 'ev-head' }, [
          el('div', { className: 'ad-person' }, [el('strong', { translate: false, textContent: e.title }), el('small', { translate: false, textContent: club.day(e.day) + (e.time ? ' · ' + e.time : '') + (e.price ? ' · ' + club.euros(e.price) : '') + (e.place ? ' · ' + e.place : '') }),
            el('small', {}, [el('span', { textContent: e.shown ? 'Na página Eventos' : e.open ? 'Fora da página Eventos, mas todos os membros o veem na conta' : sold ? 'Fora da página Eventos. Quem já tem bilhete continua a vê-lo.' : 'Só os admins veem, até o abrires' })].concat(e.test ? [' · ', el('span', { textContent: 'Teste' })] : [])), el('small', { className: 'ev-totals' })]),
          e.open ? el('span', { className: 'ev-on', textContent: 'Aberto agora' }) : '',
          e.open ? button('Fechar evento', 'cl-btn ghost', function () { return act('admin/event-open', { id: id, open: false }, 'Evento fechado.'); })
            : button('Abrir evento', 'cl-btn', function () {
              if (!e.shown && !confirm(club.t('Ao abrir, todos os membros veem este evento na conta. Abrir?'))) return;
              if (another && !confirm(club.t('Já há um evento aberto. Fechar esse e abrir este?'))) return;
              var open = function () { return act('admin/event-open', { id: id, open: true }, 'Evento aberto. Os códigos QR já aparecem.'); };
              if (!mine.form.dirty) return open();
              mine.edit.open = true;                     // changes not saved yet: save them first
              return mine.form.reportValidity() ? mine.form.save().then(function (d) { if (!d.error) return open(); }) : null;
            })]),
        mine.who = mine.who || el('details', { className: 'ad-card' }, [el('summary', {}, [el('span', { textContent: 'Quem foi' }), ' ', el('b', { className: 'cl-n' })]), el('ul', { className: 'cl-list ad-went' })]),
        mine.edit]);
    }
    var node = mine.node;
    mine.who.hidden = !people.length; mine.who.querySelector('b').textContent = people.length;
    mine.who.querySelector('ul').replaceChildren.apply(mine.who.querySelector('ul'), people.map(function (p) {
      return el('li', {}, [el('span', { translate: false, textContent: p.name + (p.number ? ' · ' + p.number : '') }), el('small', { translate: false, textContent: new Date(p.at).toLocaleTimeString('pt-PT', { hour: '2-digit', minute: '2-digit' }) })]);
    }));
    var line = node.querySelector('.ev-totals'), parts = [['Bilhetes', sold], ['Entraram', totals.in || 0]].concat(e.items.map(function (i) { return [i.label, totals[i.k] || 0]; }));
    line.replaceChildren();
    parts.forEach(function (p, n) { line.append(n ? ' · ' : '', el('span', { textContent: p[0], translate: n < 2 || KNOWN.indexOf(p[0]) >= 0 }), ': ' + p[1]); });
    return node;
  }

  club.events = function (box, list, act, went) {
    if (!fresh) {
      var today = new Date(Date.now() - new Date().getTimezoneOffset() * 60e3).toISOString().slice(0, 10), holder = el('details', { className: 'ad-card ev-new' });
      var start = function () { holder.replaceChildren(el('summary', { textContent: 'Novo evento' }), editor({ title: '', day: today, place: '', entry: 'all', items: [{ label: KNOWN[0], metal: 1 }] }, act, function () { holder.open = false; start(); })); };
      start(); fresh = holder;
      box.append(el('datalist', { id: 'ev-known' }, KNOWN.map(function (k) { return new Option(k, k); })), holder, el('div', {}));
    }
    var open = list.find(function (e) { return e.open; });
    box.lastElementChild.replaceChildren.apply(box.lastElementChild, list.map(function (e) { return draw(e, act, !!open && open.id !== e.id, went.event[e.id] || []); }));
  };
})();
