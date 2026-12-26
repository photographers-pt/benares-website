/* The door: reads passes with the camera (or a card number), lets people in and gives out what their card gets.
   For admins and whoever an admin marked "Pode ler bilhetes nos eventos". Every limit is checked by the server (src/pass.js) */
(function () {
  'use strict';
  var $ = function (id) { return document.getElementById(id); }, call = club.call, el = club.el;
  var KNOWN = ['Bebida grátis', 'Bilhete extra'];
  var CODE = /(?:^|\/conta\/porta\/#)(\d{4}-[0-9a-z]{1,8}-[0-9a-f]{20})$/;
  var event = null, now = null, just = '', busy = false, stream = null, looking = 0, read = null, starting = false, offline = false, given = 0;

  function say(t) { $('dr-msg').textContent = t || ''; }
  var time = function (at) { return new Date(at).toLocaleTimeString('pt-PT', { hour: '2-digit', minute: '2-digit' }); };
  var label = function (t) { return el('span', { textContent: t, translate: KNOWN.indexOf(t) >= 0 }); };

  function status(d) {
    if (now && (!d.event || d.event.id !== event.id)) next();        // that sheet was about another event
    event = d.event;
    $('dr-panel').hidden = !event; $('dr-open').hidden = !!event || !d.admin;
    if (!event) { stop(); say(d.admin ? 'Não há nenhum evento aberto.' : 'Não há nenhum evento aberto. Pede a um admin para o abrir.'); return; }
    $('dr-title').textContent = event.title;
    $('dr-totals').replaceChildren(el('span', { textContent: 'Entraram' }), ': ' + (d.totals.in || 0));
  }
  function refresh() {
    return call('door', undefined, 10000).then(function (d) {
      if (d.error) {
        var out = d.error === 'log_in';
        if (out || d.error === 'no_access') { event = null; $('dr-panel').hidden = true; stop(); }
        $('dr-login').hidden = !out; offline = d.error === 'network';
        say(out ? 'Entra na tua conta para continuar.' : club.text(d.error));
        return false;
      }
      $('dr-login').hidden = true;
      if (offline || !event) say('');
      offline = false; status(d);
      return !!event;
    });
  }

  /* one person */
  function draw(d) {
    now = d.person; event = d.event;
    $('dr-totals').replaceChildren(el('span', { textContent: 'Entraram' }), ': ' + (d.totals.in || 0));
    $('dr-name').textContent = now.name || 'Sem nome'; if (now.name) $('dr-name').setAttribute('translate', 'no'); else $('dr-name').removeAttribute('translate');
    $('dr-no').textContent = now.number;
    $('dr-kind').textContent = now.paid ? 'Cartão metálico' : 'Cartão preto'; $('dr-kind').classList.toggle('metal', now.paid);
    var v = $('dr-verdict');
    v.className = 'dr-verdict' + (now.entered ? (just === 'in' ? ' yes' : '') : now.free ? ' yes' : ' no');
    if (now.entered && just !== 'in') v.replaceChildren(el('span', { textContent: 'Já entrou' }), ' · ' + time(now.entered));
    else v.textContent = now.entered ? 'Entrada registada' : now.free ? 'Pode entrar' : 'Precisa de bilhete';
    var rows = [row('in', el('span', { textContent: 'Entrada' }), 1, now.entered ? 1 : 0, now.entered, now.free ? 'Deixar entrar' : 'Tem bilhete')]
      .concat(now.items.map(function (i) { return row(i.k, label(i.label), i.total, i.used, i.at, 'Dar'); }));
    $('dr-items').replaceChildren.apply($('dr-items'), rows);
    $('dr-scan').hidden = true; $('dr-person').hidden = false;
  }
  function row(k, name, total, used, at, text) {
    var left = Math.max(0, total - used), info = el('small', {});
    if (k !== 'in') info.append(el('span', { textContent: left === 1 ? 'Resta' : 'Restam' }), ' ' + left + '/' + total);
    if (at) info.append(info.childNodes.length ? ' · ' : '', el('span', { textContent: 'Última vez:' }), ' ' + time(at));
    var side = el('span', {});
    // it appears where the other button was: a second tap must not undo what was just given
    if (used) side.append(button('Anular', 'cl-link', function () { if (Date.now() - given > 1500) change('door/undo', k, used); }, k));
    if (left) side.append(button(text, 'cl-btn', function () { return change('door/give', k, used); }, k));
    return el('li', {}, [el('span', {}, [name, info]), side]);
  }
  function button(text, cls, fn, k) { var b = el('button', { type: 'button', className: cls, textContent: text }); b.dataset.k = k; b.addEventListener('click', fn); return b; }

  function change(path, k, had) {
    if (busy) return;
    var number = now.number;
    busy = true; say(''); $('dr-person').classList.add('busy');
    return call(path, { event: event.id, number: number, item: k, had: had }, 10000).then(function (d) {
      busy = false; $('dr-person').classList.remove('busy');
      if (d.person && now && now.number === number) { if (path === 'door/give') given = Date.now(); just = d.ok && path === 'door/give' ? k : ''; draw(d); $('dr-person').focus({ preventScroll: true }); }
      if (d.error) { say(d.error === 'network' ? 'Sem resposta. Vê outra vez o cartão antes de repetir.' : club.text(d.error)); if (d.error === 'no_open_event' || d.error === 'log_in' || d.error === 'no_access') { next(); refresh(); } }
    });
  }

  function look(body) {
    if (busy) return Promise.resolve();
    busy = true; say('A verificar…');
    return call('door/read', body, 10000).then(function (d) {
      busy = false; say('');
      if (d.error) {
        if (d.error === 'no_open_event' || d.error === 'log_in' || d.error === 'no_access') return refresh();
        return say(club.text(d.error));
      }
      just = ''; pause(); draw(d); $('dr-number').value = '';
      if (navigator.vibrate) navigator.vibrate(60);
      $('dr-person').focus({ preventScroll: true }); $('dr-person').scrollIntoView({ block: 'nearest' });
    });
  }
  function next() {
    now = null; $('dr-person').hidden = true; $('dr-scan').hidden = false;
    if (stream) { $('dr-video').play().catch(function () {}); scan(); }
  }
  $('dr-next').addEventListener('click', function () { if (!busy) { say(''); next(); } });
  $('dr-form').addEventListener('submit', function (e) { e.preventDefault(); look({ number: $('dr-number').value.trim() }); });

  /* the camera. Some phones can read codes by themselves; for the others there is jsQR */
  function reader() {
    if (read) return Promise.resolve(read);
    var own = window.BarcodeDetector ? BarcodeDetector.getSupportedFormats().then(function (f) { return f.indexOf('qr_code') >= 0 && new BarcodeDetector({ formats: ['qr_code'] }); }).catch(function () { return false; }) : Promise.resolve(false);
    return own.then(function (det) {
      if (det) return read = function (v) { return det.detect(v).then(function (r) { return r.length ? r[0].rawValue : ''; }); };
      return new Promise(function (ok, no) { var s = el('script', { src: '/conta/vendor/jsQR.js' }); s.onload = ok; s.onerror = function () { s.remove(); no(new Error('reader')); }; document.head.append(s); }).then(function () {
        var c = document.createElement('canvas'), g = c.getContext('2d', { willReadFrequently: true });
        return read = function (v) {
          var s = Math.min(v.videoWidth, v.videoHeight), n = Math.min(640, s);
          if (!s) return Promise.resolve('');
          c.width = c.height = n; g.drawImage(v, (v.videoWidth - s) / 2, (v.videoHeight - s) / 2, s, s, 0, 0, n, n);
          var r = jsQR(g.getImageData(0, 0, n, n).data, n, n, { inversionAttempts: 'dontInvert' });
          return Promise.resolve(r ? r.data : '');
        };
      });
    });
  }
  var refused = '', refusedAt = 0;
  function scan() {
    clearTimeout(looking);
    if (!stream || !$('dr-person').hidden || document.hidden) return;
    var again = function () { looking = setTimeout(scan, 120); };
    read($('dr-video')).then(function (text) {
      if (!text || (text === refused && Date.now() - refusedAt < 4000)) return again();
      if (!$('dr-person').hidden || !stream) return;     // a number was typed meanwhile
      refused = text; refusedAt = Date.now();             // if it is not accepted, don't ask again on every frame
      var m = CODE.exec(text);
      if (!m) { say(club.text('not_a_pass')); return again(); }
      look({ code: m[1] }).then(function () { if ($('dr-person').hidden) again(); });
    }, again);
  }
  function pause() { clearTimeout(looking); $('dr-video').pause(); refused = ''; }
  function stop() { clearTimeout(looking); if (stream) stream.getTracks().forEach(function (t) { t.stop(); }); stream = null; $('dr-video').srcObject = null; $('dr-cam').classList.remove('on'); }
  function start() {
    if (stream || starting) return;
    starting = true; say('');
    reader().then(function () { return navigator.mediaDevices.getUserMedia({ audio: false, video: { facingMode: { ideal: 'environment' }, width: { ideal: 1280 }, height: { ideal: 720 } } }); }).then(function (s) {
      starting = false; stream = s; $('dr-video').srcObject = s; $('dr-cam').classList.add('on');
      return $('dr-video').play().then(scan);
    }).catch(function () { starting = false; stop(); say('Não conseguimos abrir a câmara. Autoriza-a no telemóvel, ou escreve o número do cartão.'); });
  }
  $('dr-start').addEventListener('click', start);
  // in a pocket the camera is off; back again, it goes on where it was
  var was = false;
  document.addEventListener('visibilitychange', function () {
    if (document.hidden) { was = !!stream; stop(); } else refresh().then(function () { if (event && was) start(); });
  });
  setInterval(function () { if (!document.hidden && !busy && !now) refresh(); }, 15000);

  // a pass read with the phone's own camera app opens this page with the code in the address
  function fromAddress() {
    var m = /^#(\d{4}-[0-9a-z]{1,8}-[0-9a-f]{20})$/.exec(location.hash);
    if (m) history.replaceState(null, '', location.pathname);
    return m && m[1];
  }
  var first = fromAddress();
  refresh().then(function (open) { if (open && first) look({ code: first }); });
  addEventListener('hashchange', function () { var c = fromAddress(); if (c && event) look({ code: c }); });
})();
