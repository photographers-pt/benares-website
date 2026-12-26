/* The card, always there, and under it the ticket of the open event, with the code organisers read (src/pass.js).
   A ticket shows as soon as someone takes it; the code comes when the event opens. Free event: a ticket for everyone. It keeps itself up to date:
   every 5 seconds with an event open, every minute without. */
(function () {
  'use strict';
  var $ = function (id) { return document.getElementById(id); }, call = club.call, el = club.el;
  var KNOWN = ['Bebida grátis', 'Bilhete extra'];
  var OLD = 100e3;                                     // the server takes a code for two to three minutes
  var timer = 0, asking = false, got = 0, drawn = '', event = null;

  var time = function (at) { return new Date(at).toLocaleTimeString('pt-PT', { hour: '2-digit', minute: '2-digit' }); };

  // the drawing library didn't arrive: ask for it again. Meanwhile the number on the card is enough at the door
  var fetching = false;
  function library() {
    if (fetching) return;
    fetching = true;
    var s = el('script', { src: '/conta/vendor/qrcode.js' });
    s.onload = function () { fetching = false; load(); }; s.onerror = function () { fetching = false; s.remove(); };
    document.head.append(s);
  }
  function code(text) {
    if (text === drawn) return;
    if (text && !window.qrcode) { noCode('Sem ligação. Diz o número do cartão à entrada.'); return library(); }
    drawn = text;
    var box = $('ps-code'); box.classList.toggle('on', !!text);
    if (!text) return;
    var q = qrcode(0, 'M'); q.addData(location.origin + '/conta/porta/#' + text); q.make();
    var n = q.getModuleCount(), d = '';
    for (var r = 0; r < n; r++) for (var c = 0; c < n; c++) if (q.isDark(r, c)) d += 'M' + c + ' ' + r + 'h1v1h-1z';
    var ns = 'http://www.w3.org/2000/svg', svg = document.createElementNS(ns, 'svg'), path = document.createElementNS(ns, 'path');
    svg.setAttribute('viewBox', '-2 -2 ' + (n + 4) + ' ' + (n + 4)); svg.setAttribute('shape-rendering', 'crispEdges'); svg.setAttribute('role', 'img'); svg.setAttribute('aria-label', 'Código QR do bilhete');
    path.setAttribute('d', d); svg.append(path); box.replaceChildren(svg);
  }
  function noCode(text) { code(''); var now = $('ps-code').textContent; if (!now || $('ps-code').dataset.t !== text) $('ps-code').replaceChildren(el('span', { textContent: text })); $('ps-code').dataset.t = text; }
  function put(node, text) { if (node.dataset.t !== text) { node.dataset.t = text; node.textContent = text; } }

  // An offer is a stub with one circle for each: what was used is punched out
  function item(i) {
    var left = Math.max(0, i.total - i.used), holes = el('span', { className: 'tk-holes', 'aria-hidden': 'true' });
    for (var n = 0; n < Math.max(i.total, i.used); n++) holes.append(el('i', { className: n < i.used ? 'out' : '' }));
    return el('li', { className: 'tk-part' + (left ? '' : ' gone') }, [el('strong', { textContent: i.label, translate: KNOWN.indexOf(i.label) >= 0 }), holes,
      el('small', {}, left ? [el('span', { textContent: left === 1 ? 'Resta' : 'Restam' }), ' ' + left + '/' + i.total] : [el('span', { textContent: 'Já usado' })])]);
  }

  // Tickets for other days: on paper already, with the code to come
  function coming(list) {
    var box = $('tk-coming'), key = JSON.stringify(list);
    if (box.dataset.t === key) return;
    box.dataset.t = key;
    box.replaceChildren.apply(box, list.map(function (e) {
      var out = el('button', { type: 'button', className: 'cl-link', textContent: 'Já não vou' }), wrong = el('p', { className: 'cl-err' }); wrong.setAttribute('role', 'alert');
      out.addEventListener('click', function () {
        if (out.busy || !confirm(club.t('Largar este bilhete?'))) return;
        out.busy = true;
        call('ticket/drop', { event: e.id }, 10000).then(function (d) { out.busy = false; wrong.textContent = d.error ? club.text(d.error) : ''; if (!d.error) load(); });
      });
      return el('div', {}, [club.ticket(e, [el('p', { className: 'tk-later', textContent: 'O código QR aparece aqui quando o evento abrir.' })])].concat(club.renew(e), out, wrong));
    }));
  }

  function draw(d) {
    event = d.event;
    if (club.card) club.card(d.user);
    var ticket = !!event && d.ticket, next = d.coming || [];
    coming(next);
    $('tk-none').hidden = !event && next.length > 0;
    $('tk-buy').hidden = !event || ticket || !d.sale; if (event) $('tk-buy').href = '/conta/bilhete/#' + event.id;
    $('tk').hidden = !ticket;
    put($('tk-none'), ticket ? '' : event ? d.sale ? 'Este evento é pago.' : 'Este evento é pago. Aqui, o bilhete é só para subscritores.' : 'Ainda não tens bilhetes. Quando tiveres um, aparece aqui.');
    if (!ticket) { code(''); $('ps-code').replaceChildren(); $('ps-code').dataset.t = ''; put($('ps-hint'), ''); return; }
    put($('tk-no'), 'Nº ' + d.user.number);
    put($('ps-event').querySelector('strong'), event.title); put($('ps-event').querySelector('span'), club.when(event));
    if (d.code) { if (window.qrcode) $('ps-code').dataset.t = ''; code(d.code); } else noCode('Ainda não tens número. Fala connosco.');
    put($('ps-state'), event.entry === 'all' ? 'Entrada livre' : d.user.paid ? 'Subscritor' : d.bought ? 'Bilhete comprado' : 'Bilhete');
    var stamp = $('tk-stamp'), key = String(d.entered || '');
    if (stamp.dataset.t !== key) { stamp.dataset.t = key; stamp.replaceChildren(); if (d.entered) stamp.append(el('span', { textContent: 'Já entraste' }), el('b', { translate: false, textContent: time(d.entered) })); }
    key = JSON.stringify(d.items);
    if ($('ps-items').dataset.t !== key) { $('ps-items').dataset.t = key; $('ps-items').replaceChildren.apply($('ps-items'), d.items.map(item)); }
    put($('ps-hint'), d.items.length ? 'Mostra o bilhete à entrada e no bar. O código muda a cada minuto: uma captura de ecrã não serve.' : 'Mostra o bilhete à entrada. O código muda a cada minuto: uma captura de ecrã não serve.');
  }

  function load() {
    clearTimeout(timer);
    if (asking) return;
    asking = true;
    call('pass', undefined, 10000).then(function (d) {
      asking = false;
      var out = d.error === 'log_in';
      if (!d.error) { got = Date.now(); draw(d); }
      put($('ps-msg'), out ? 'Entra na tua conta para veres o teu cartão.' : d.error ? club.text(d.error) : '');
      $('ps-login').hidden = !out;
      if (out) $('ps-pass').hidden = true; else if (!d.error) $('ps-pass').hidden = false;
      if (d.error) stale();
      if (!out && !document.hidden) timer = setTimeout(load, d.error || event ? 5000 : 60000);
    });
  }
  // without a connection the code runs out: better none than one that is refused at the door
  function stale() { if (got && Date.now() - got > OLD && !$('tk').hidden) noCode('Sem ligação. O código volta assim que houver internet.'); }

  // the screen stays on while the pass is open
  var lock = null;
  function awake() { if (event && !lock && navigator.wakeLock && !document.hidden) navigator.wakeLock.request('screen').then(function (l) { lock = l; l.addEventListener('release', function () { lock = null; }); }, function () {}); }
  setInterval(function () { stale(); awake(); }, 5000);
  document.addEventListener('visibilitychange', function () { if (document.hidden) clearTimeout(timer); else { stale(); load(); } });
  addEventListener('online', load);
  load();
})();
