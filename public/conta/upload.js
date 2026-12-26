/* club.send(film id, file, { file, bar, note, cancel }) → { stop, done }. Shared by the admin's and the directors' pages.
   `done` gives the sentence to show, also when it failed. */
(function () {
  'use strict';
  var call = club.call;
  var size = club.size = function (n) { return n >= 1e9 ? (n / 1e9).toFixed(2) + ' GB' : Math.max(1, Math.round(n / 1e6)) + ' MB'; };

  /* Sends the file in pieces, three at a time. A piece that fails is tried again, waiting longer each time.
     Choosing the same file after a stop goes on from the pieces that already arrived. */
  club.send = function (id, file, ui) {
    var stopped = false, running = [], sent = {}, total = file.size, halt;
    var stopping = new Promise(function (ok, no) { halt = function () { stopped = true; running.slice().forEach(function (x) { x.abort(); }); no('stop'); }; });
    ui.file.disabled = true; ui.bar.hidden = false; ui.cancel.hidden = false; ui.note.textContent = 'A começar…';

    function progress() {
      var n = Object.keys(sent).reduce(function (a, k) { return a + sent[k]; }, 0);
      ui.bar.firstChild.style.width = (n / total * 100).toFixed(1) + '%';
      ui.note.textContent = Math.floor(n / total * 100) + '% · ' + size(n) + ' / ' + size(total);
    }
    function put(up, n) {
      var blob = file.slice((n - 1) * up.part, n * up.part);
      return new Promise(function (ok, no) {
        var x = new XMLHttpRequest(); running.push(x);
        x.open('PUT', '/api/club/upload/part?upload=' + encodeURIComponent(up.upload) + '&n=' + n);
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
    var work = call('upload/start', { film: id, size: total, mark: file.name + '|' + file.lastModified }).then(function (up) {
      if (up.error) throw up.error;
      if (stopped) throw 'stop';
      var todo = [], last = Math.ceil(total / up.part);
      for (var n = 1; n <= last; n++) { if (up.have.indexOf(n) < 0) todo.push(n); else sent[n] = Math.min(up.part, total - (n - 1) * up.part); }
      progress();
      function next() { return todo.length ? piece(up, todo.shift(), 0).then(next) : null; }
      return Promise.all([next(), next(), next()]).then(function () {
        ui.note.textContent = 'A terminar…'; ui.cancel.hidden = true;
        return call('upload/finish', { upload: up.upload });
      }).then(function (d) {
        if (d.error !== 'network') return d;
        return call('upload/finish', { upload: up.upload }).then(function (d) { return d.error === 'no_upload' ? { ok: true } : d; });   // the first one had worked
      });
    });
    var done = Promise.race([work, stopping]).then(function (d) { if (d.error) throw d.error; return 'Filme enviado.'; }).catch(function (e) {
      stopped = true; running.slice().forEach(function (x) { x.abort(); });
      return e === 'stop' ? 'Envio parado. Escolhe o mesmo ficheiro para continuar.' : club.text(typeof e === 'string' ? e : 'other');
    }).then(function (result) {
      ui.file.disabled = false; ui.file.value = ''; ui.cancel.hidden = true; ui.bar.hidden = true; ui.note.textContent = '';
      return result;
    });
    return { stop: halt, done: done };
  };
  // One row for the page: the file field, the progress bar and "stop"
  club.uploader = function (label, start) {
    var file = club.el('input', { type: 'file', accept: 'video/mp4,.mp4' });
    var bar = club.el('div', { className: 'cl-bar', hidden: true }, [club.el('i')]), note = club.el('small', { role: 'status' });
    var cancel = club.el('button', { type: 'button', className: 'cl-link', textContent: 'Parar', hidden: true });
    file.addEventListener('change', function () { if (file.files[0]) start(file.files[0], { file: file, bar: bar, note: note, cancel: cancel }); });
    return [club.el('label', { className: 'sh-file' }, [club.el('span', { textContent: label }), file, club.el('b', { textContent: 'Escolher ficheiro' })]), bar, note, cancel];
  };
  // Prices: "5,50" → 550. Empty → null (not offered). Anything else → NaN. And back
  club.cents = function (t) { t = t.trim().replace('€', '').trim(); return !t ? null : /^\d{1,3}([.,]\d{1,2})?$/.test(t) ? Math.round(parseFloat(t.replace(',', '.')) * 100) : NaN; };
  club.price = function (c) { return c === null ? '' : (c / 100).toFixed(2).replace('.', ','); };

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
  // who: 'director' or 'admin'
  club.sendPoster = function (who, id, file) {
    return shrink(file).then(function (blob) {
      return fetch('/api/club/' + who + '/poster?film=' + id, { method: 'PUT', headers: { 'Content-Type': 'image/jpeg' }, body: blob }).then(function (r) { return r.json(); });
    }).catch(function (e) { return { error: e === 'image' ? 'invalid_poster' : 'network' }; });
  };
})();
