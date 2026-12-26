/* The pass: the card, and under it the code organisers read on event nights (src/pass.js). It keeps itself up to date:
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
    svg.setAttribute('viewBox', '-2 -2 ' + (n + 4) + ' ' + (n + 4)); svg.setAttribute('shape-rendering', 'crispEdges'); svg.setAttribute('role', 'img'); svg.setAttribute('aria-label', 'Código QR do passe');
    path.setAttribute('d', d); svg.append(path); box.replaceChildren(svg);
  }
  function noCode(text) { code(''); var now = $('ps-code').textContent; if (!now || $('ps-code').dataset.t !== text) $('ps-code').replaceChildren(el('span', { textContent: text })); $('ps-code').dataset.t = text; }
  function put(node, text) { if (node.dataset.t !== text) { node.dataset.t = text; node.textContent = text; } }

  function item(i) {
    var left = Math.max(0, i.total - i.used);
    return el('li', { className: left ? '' : 'gone' }, [el('span', { textContent: i.label, translate: KNOWN.indexOf(i.label) >= 0 }),
      el('b', {}, left ? [el('span', { textContent: left === 1 ? 'Resta' : 'Restam' }), ' ' + left + '/' + i.total] : [el('span', { textContent: 'Já usado' })])]);
  }

  function draw(d) {
    event = d.event;
    if (club.card) club.card(d.user);
    $('ps-event').hidden = !event;
    if (!event) {
      noCode('O código aparece aqui nos dias de evento.');
      put($('ps-state'), ''); put($('ps-hint'), ''); $('ps-items').replaceChildren(); $('ps-items').dataset.t = '';
      return;
    }
    put($('ps-event').querySelector('strong'), event.title); put($('ps-event').querySelector('span'), club.day(event.day) + (event.place ? ' · ' + event.place : ''));
    if (d.code) { if (window.qrcode) $('ps-code').dataset.t = ''; code(d.code); } else noCode('Ainda não tens número. Fala connosco.');
    var state = $('ps-state'), key = String(d.entered) + d.free;
    if (state.dataset.t !== key) {
      state.dataset.t = key;
      if (d.entered) state.replaceChildren(el('span', { textContent: 'Já entraste' }), ' · ' + time(d.entered)); else state.textContent = d.free ? 'Entrada livre' : 'Entrada com bilhete';
    }
    key = JSON.stringify(d.items);
    if ($('ps-items').dataset.t !== key) { $('ps-items').dataset.t = key; $('ps-items').replaceChildren.apply($('ps-items'), d.items.map(item)); }
    put($('ps-hint'), d.items.length ? 'Mostra este código à entrada e no bar. Muda a cada minuto: uma captura de ecrã não serve.' : 'Mostra este código à entrada. Muda a cada minuto: uma captura de ecrã não serve.');
  }

  function load() {
    clearTimeout(timer);
    if (asking) return;
    asking = true;
    call('pass', undefined, 10000).then(function (d) {
      asking = false;
      var out = d.error === 'log_in';
      if (!d.error) { got = Date.now(); draw(d); }
      put($('ps-msg'), out ? 'Entra na tua conta para veres o teu passe.' : d.error ? club.text(d.error) : '');
      $('ps-login').hidden = !out;
      if (out) $('ps-pass').hidden = true; else if (!d.error) $('ps-pass').hidden = false;
      if (d.error) stale();
      if (!out && !document.hidden) timer = setTimeout(load, d.error || event ? 5000 : 60000);
    });
  }
  // without a connection the code runs out: better none than one that is refused at the door
  function stale() { if (got && Date.now() - got > OLD && event) noCode('Sem ligação. O código volta assim que houver internet.'); }

  // the screen stays on while the pass is open
  var lock = null;
  function awake() { if (event && !lock && navigator.wakeLock && !document.hidden) navigator.wakeLock.request('screen').then(function (l) { lock = l; l.addEventListener('release', function () { lock = null; }); }, function () {}); }
  setInterval(function () { stale(); awake(); }, 5000);
  document.addEventListener('visibilitychange', function () { if (document.hidden) clearTimeout(timer); else { stale(); load(); } });
  addEventListener('online', load);
  load();
})();
