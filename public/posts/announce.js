/*
  /posts/, tab "Anúncio": choose an event, write when and where, save. One post, one image over three posts, or a story.

  PRESETS  logo   the event's own lettering, white on transparent, in /posts/presets/ (null: the title is typed)
           wide   its width on a 1080 px post
           bg     background used until someone chooses a photo;  cx, cy: which part shows when it is cropped
           line   what "Frase" says at first
  To add one: put the two files in /posts/presets/, add it here, and add its button in index.html (#an-preset).
  All logos come from the club's own images: Night Lounge and MashUp (the lettering of #2) from photos where they were projected.

  The layout is the club's poster: logo with name, event logo, small line on a dark label, then date and place.
  The partner's logo goes bottom right. Everything stays in this browser, like the rest of /posts/.
*/
(function () {
  'use strict';
  var T = window.postsTool, W = T.W, $ = function (id) { return document.getElementById(id); };
  var PRESETS = {
    night: { name: 'Night Lounge', logo: '/posts/presets/night-lounge.png', wide: 960, bg: '/posts/presets/night-lounge-bg.jpg', cx: .5, cy: 1, line: 'Noite de Curtas-Metragens' },
    battle: { name: 'Battle Royale', logo: '/posts/presets/battle-royale.png', wide: 860, bg: '/posts/presets/battle-royale-bg.jpg', cx: .42, cy: .5, line: '' },
    mashup: { name: 'MashUp', logo: '/posts/presets/mashup.png', wide: 940, bg: '/posts/presets/mashup-bg.jpg', cx: .5, cy: .7, line: '' },
    text: { name: '', logo: null, bg: null, line: '' }
  };
  var SHAPES = { one: { parts: 1, h: 1440, edge: 0 }, three: { parts: 3, h: 1440, edge: 45 }, story: { parts: 1, h: 1920, edge: 0 } };
  var STORE = 'posts-ad';
  var ad = { preset: 'night', shape: 'one', title: '', when: '', where: '', line: { night: PRESETS.night.line, battle: '', mashup: '', text: '' } };
  var photo = null, at = { cx: .5, cy: .5 };           // the visitor's own background, and which part of it shows
  var pics = {};                                       // address -> loaded image
  var ready = null, busy = false;

  try {
    var was = JSON.parse(localStorage.getItem(STORE)) || {};
    if (PRESETS[was.preset]) ad.preset = was.preset;
    if (SHAPES[was.shape]) ad.shape = was.shape;
    ['title', 'when', 'where'].forEach(function (k) { if (typeof was[k] === 'string') ad[k] = was[k]; });
    Object.keys(ad.line).forEach(function (k) { if (was.line && typeof was.line[k] === 'string') ad.line[k] = was.line[k]; });
  } catch (e) { /* first visit or private mode */ }
  function remember() { try { localStorage.setItem(STORE, JSON.stringify(ad)); } catch (e) {} }

  function need(src) {
    if (!src || pics[src]) return Promise.resolve();
    return T.loadImage(src).then(function (i) { pics[src] = i; });
  }
  function needs() { var p = PRESETS[ad.preset]; return Promise.all([T.assets, need(p.logo), photo ? null : need(p.bg)]); }

  function fit(x, text, font, size, min, max, maxLines) {
    for (var lines; ; size = Math.floor(size * .94)) {
      x.font = font(size); lines = T.wrap(x, text, max, size <= min);
      if ((lines.length <= maxLines && T.widest(x, lines) <= max) || size <= min) return { lines: lines, size: size, font: x.font };
    }
  }
  var club = function (n) { return n + 'px "Extenda30Deca", "Montserrat", sans-serif'; };
  var plain = function (n) { return '600 ' + n + 'px "Montserrat", sans-serif'; };

  // The whole picture, one or three posts wide
  function paint(canvas, px) {
    var s = SHAPES[ad.shape], p = PRESETS[ad.preset], wide = W * s.parts, H = s.h, k = px / wide, mid = wide / 2;
    canvas.width = Math.round(px); canvas.height = Math.round(H * k);
    var x = canvas.getContext('2d');
    x.setTransform(k, 0, 0, k, 0, 0); x.imageSmoothingQuality = 'high';
    x.fillStyle = '#000'; x.fillRect(0, 0, wide, H);

    var bg = photo || pics[p.bg], high = H - s.edge * 2;
    if (bg) {
      var r = T.place(bg.width, bg.height, wide, high, { fit: 'cover', zoom: 1, cx: photo ? at.cx : p.cx, cy: photo ? at.cy : p.cy });
      x.save(); x.beginPath(); x.rect(0, s.edge, wide, high); x.clip();
      x.drawImage(bg, r.x, s.edge + r.y, r.w, r.h);
      if (photo) { x.fillStyle = 'rgba(0,0,0,.5)'; x.fillRect(0, s.edge, wide, high); }   // so white text reads on any photo
      x.restore();
      T.grey(x, wide, H);
    }

    // the blocks, from top to bottom: { h, gap (space before), draw(y) }
    var blocks = [], max = W - 130, add = function (h, gap, draw) { blocks.push({ h: h, gap: blocks.length ? gap : 0, draw: draw }); };
    var text = function (f, line, y) { x.font = f.font; x.fillStyle = '#fff'; x.textAlign = 'center'; x.textBaseline = 'alphabetic'; f.lines.forEach(function (t, i) { x.fillText(t, mid, y + i * f.size * line + f.size * .84); }); };
    var name = T.logos.title;
    if (name) { var nh = 290 * name.height / name.width; add(nh, 0, function (y) { T.stamp(x, { img: name, x: mid - 145, y: y, w: 290, h: nh }, k); }); }
    var logo = pics[p.logo];
    if (p.logo) { if (logo) { var lh = p.wide * logo.height / logo.width; add(lh, ad.preset === 'night' ? 0 : 44, function (y) { x.drawImage(logo, mid - p.wide / 2, y, p.wide, lh); }); } }
    else if (ad.title.trim()) { var tf = fit(x, ad.title.trim().toUpperCase(), club, 230, 60, max, 3); add(tf.lines.length * tf.size * .98, 44, function (y) { text(tf, .98, y); }); }
    var line = ad.line[ad.preset].trim(), when = ad.when.trim(), where = ad.where.trim();
    if (line) {
      var lf = fit(x, line, plain, 36, 22, max - 80, 2), box = lf.lines.length * lf.size * 1.35 + 34, bw = T.widest(x, lf.lines) + 80;
      add(box, 34, function (y) { x.fillStyle = 'rgba(20,17,20,.88)'; x.fillRect(mid - bw / 2, y, bw, box); text(lf, 1.35, y + 19); });
    }
    if (when) { var wf = fit(x, when.toUpperCase(), club, 116, 44, max, 2); add(wf.lines.length * wf.size, 70, function (y) { text(wf, 1, y); }); }
    if (where) { var pf = fit(x, where, plain, 40, 24, max, 2); add(pf.lines.length * pf.size * 1.3, when ? 22 : 60, function (y) { text(pf, 1.3, y); }); }

    var total = blocks.reduce(function (n, b) { return n + b.h + b.gap; }, 0), y = (H - total) / 2 - (ad.shape === 'story' ? 60 : 0), z = 1;
    var partner = T.logos.partner && T.markBox(T.logos.partner, 340, 130, 'br', wide, H, ad.shape === 'story' ? 190 : s.edge);   // stories: clear of the reply box
    var floor = partner && s.parts === 1 ? partner.y - 24 : H - s.edge - 48;
    if (y + total > floor) { z = Math.min(1, (floor - s.edge - 48) / total); y = floor - total * z; }   // a lot of text: move it up, and smaller if needed
    total *= z;
    if (blocks.length) {                                // soft shade behind the text
      var g = x.createLinearGradient(0, y - 200, 0, y + total + 200);
      g.addColorStop(0, 'rgba(0,0,0,0)'); g.addColorStop(.3, 'rgba(0,0,0,.35)'); g.addColorStop(.7, 'rgba(0,0,0,.35)'); g.addColorStop(1, 'rgba(0,0,0,0)');
      x.fillStyle = g; x.fillRect(0, Math.max(s.edge, y - 200), wide, Math.min(H - s.edge, y + total + 200) - Math.max(s.edge, y - 200));
    }
    x.save(); x.translate(mid, y); x.scale(z, z); x.translate(-mid, 0); y = 0;
    blocks.forEach(function (b) { y += b.gap; b.draw(y); y += b.h; });
    x.restore();
    if (partner) T.stamp(x, partner, k);
  }

  function eventName() { return PRESETS[ad.preset].name || ad.title.trim(); }

  /* ── the page ── */
  var FIELDS = { 'an-title': 'title', 'an-when': 'when', 'an-where': 'where' };
  function press(id, v) { $(id).querySelectorAll('[data-v]').forEach(function (b) { b.setAttribute('aria-pressed', String(b.dataset.v === v)); }); }
  function show() {
    ready = null;
    if (!busy) { $('an-save').textContent = 'Guardar'; }
    press('an-preset', ad.preset); press('an-shape', ad.shape);
    $('an-title-box').hidden = ad.preset !== 'text';
    Object.keys(FIELDS).forEach(function (id) { if ($(id).value !== ad[FIELDS[id]]) $(id).value = ad[FIELDS[id]]; });
    if ($('an-line').value !== ad.line[ad.preset]) $('an-line').value = ad.line[ad.preset];
    $('an-photo-off').hidden = !photo; $('partner-off').hidden = !T.logos.partner;
    $('an-tip').hidden = ad.shape !== 'three';
    var c = $('an-canvas'), r = room();
    c.classList.toggle('grab', !!photo); c.classList.toggle('tall', !!r && r.y > 1);   // a finger scrolls the page unless the photo can move up and down
    if (photo) c.tabIndex = 0; else c.removeAttribute('tabindex');
    draw();
  }
  // How much of the chosen photo is hidden, sideways and up and down
  function room() {
    if (!photo) return null;
    var s = SHAPES[ad.shape], wide = W * s.parts, high = s.h - s.edge * 2, r = T.place(photo.width, photo.height, wide, high, { fit: 'cover', zoom: 1, cx: 0, cy: 0 });
    return { x: r.w - wide, y: r.h - high, wide: wide };
  }
  function draw() {
    var c = $('an-canvas');
    paint(c, ad.shape === 'three' ? 1500 : 860);
    if (ad.shape === 'three') { var x = c.getContext('2d'); x.setTransform(1, 0, 0, 1, 0, 0); x.fillStyle = '#fff'; x.globalAlpha = .35; [500, 1000].forEach(function (l) { x.fillRect(l - 1, 0, 2, c.height); }); x.globalAlpha = 1; }   // where it is cut, only here
  }
  var turn = 0;
  function load() {
    var n = ++turn;
    needs().then(function () { if (n === turn) { if (failed) { failed = false; say(''); } draw(); } }, function () { if (n === turn) { failed = true; say('Algo falhou. Tenta outra vez.'); } });
  }
  var failed = false;
  function update() { remember(); show(); load(); }
  function say(text, detail) {
    var s = $('an-status'); s.textContent = text;
    if (detail) { var d = document.createElement('span'); d.setAttribute('translate', 'no'); d.textContent = ' ' + detail; s.appendChild(d); }
  }

  $('an-preset').addEventListener('click', function (e) { var b = e.target.closest('button'); if (b) { ad.preset = b.dataset.v; update(); } });
  $('an-shape').addEventListener('click', function (e) { var b = e.target.closest('button'); if (b) { ad.shape = b.dataset.v; update(); } });
  Object.keys(FIELDS).forEach(function (id) { $(id).addEventListener('input', function () { ad[FIELDS[id]] = this.value; update(); }); });
  $('an-line').addEventListener('input', function () { ad.line[ad.preset] = this.value; update(); });

  var takes = {};
  function choose(id, use) {
    takes[id] = function (f) {
      if (!f || busy) return;
      var u = URL.createObjectURL(f);
      busy = true; $('an-save').disabled = true;       // or a quick tap would save the old picture
      use(u).then(function () { say(''); }, function () { say('Não foi possível abrir:', f.name); }).then(function () { URL.revokeObjectURL(u); busy = false; $('an-save').disabled = false; show(); });
    };
    $(id).addEventListener('change', function () { var f = this.files[0]; this.value = ''; takes[id](f); });
    if ($(id).files.length) { takes[id]($(id).files[0]); $(id).value = ''; }   // chosen before this script was ready
  }
  choose('an-photo', async function (u) {
    var i = await T.loadImage(u), k = Math.min(1, 3240 / Math.max(i.naturalWidth, i.naturalHeight)), c = document.createElement('canvas');
    c.width = Math.max(1, Math.round(i.naturalWidth * k)); c.height = Math.max(1, Math.round(i.naturalHeight * k));
    var x = c.getContext('2d'); x.imageSmoothingQuality = 'high'; x.drawImage(i, 0, 0, c.width, c.height);
    photo = c; at = { cx: .5, cy: .5 };
  });
  choose('partner', function (u) { return T.setPartner(u).then(T.refresh); });
  $('an-photo-off').addEventListener('click', function () { photo = null; update(); $('an-photo').focus(); });
  $('partner-off').addEventListener('click', function () { T.setPartner(null); T.refresh(); show(); $('partner').focus(); });

  // drag the chosen photo, or use the arrow keys, to pick the part that shows
  (function () {
    var c = $('an-canvas'), last = null, clamp = function (v) { return Math.min(1, Math.max(0, v)); };
    function moved() { ready = null; $('an-save').textContent = 'Guardar'; draw(); }
    c.addEventListener('keydown', function (e) {
      var d = { ArrowLeft: ['cx', -.05], ArrowRight: ['cx', .05], ArrowUp: ['cy', -.05], ArrowDown: ['cy', .05] }[e.key];
      if (!d || !photo || busy) return;
      e.preventDefault(); at[d[0]] = clamp(at[d[0]] + d[1]); moved();
    });
    c.addEventListener('pointerdown', function (e) { if (!photo || busy || last) return; last = { id: e.pointerId, x: e.clientX, y: e.clientY }; try { c.setPointerCapture(e.pointerId); } catch (x) {} });
    c.addEventListener('pointermove', function (e) {
      if (!last || e.pointerId !== last.id || !photo || busy) return;
      var r = room(), k = r.wide / c.getBoundingClientRect().width;
      if (r.x > 1) at.cx = clamp(at.cx - (e.clientX - last.x) * k / r.x);
      if (r.y > 1) at.cy = clamp(at.cy - (e.clientY - last.y) * k / r.y);
      last = { id: last.id, x: e.clientX, y: e.clientY }; moved();
    });
    ['pointerup', 'pointercancel'].forEach(function (n) { c.addEventListener(n, function (e) { if (last && e.pointerId === last.id) last = null; }); });
  })();

  async function make() {
    await needs();
    var s = SHAPES[ad.shape], full = document.createElement('canvas'), part = document.createElement('canvas'), out = [], name = T.slug(eventName());
    paint(full, W * s.parts);
    for (var i = 0; i < s.parts; i++) {
      part.width = W; part.height = s.h; part.getContext('2d').drawImage(full, -i * W, 0);
      out.push(new File([await T.toBlob(part)], name + (ad.shape === 'story' ? '-story' : s.parts > 1 ? '-post-' + (i + 1) : '-post') + '.jpg', { type: 'image/jpeg' }));
    }
    full.width = full.height = 0;
    return out;
  }
  $('an-save').addEventListener('click', async function () {
    if (busy) return;
    var files = ready; busy = true; this.disabled = true; $('tab-ad').inert = true;
    try {
      files = files || await make();
      var again = await T.deliver(this, files, T.slug(eventName())) === 'again';   // phones may ask for a second tap
      ready = again ? files : null; this.textContent = again ? 'Prontas: toca para guardar' : 'Guardar'; say('');
    } catch (e) { say('Algo falhou. Tenta outra vez.'); }
    busy = false; this.disabled = false; $('tab-ad').inert = false; this.focus({ preventScroll: true });
  });

  /* ── tabs ── */
  var TABS = ['ad', 'photos', 'past'];
  function tab(name) {
    TABS.forEach(function (n) { $('tab-' + n).hidden = n !== name; });
    $('tabs').querySelectorAll('button').forEach(function (b) { b.setAttribute('aria-pressed', String(b.dataset.tab === name)); });
    try { sessionStorage.setItem('posts-tab', name); } catch (e) {}
  }
  $('tabs').addEventListener('click', function (e) { var b = e.target.closest('button'); if (b) tab(b.dataset.tab); });
  var first = 'ad'; try { first = sessionStorage.getItem('posts-tab') || first; } catch (e) {}
  tab(TABS.indexOf(first) < 0 ? 'ad' : first);
  // Files dropped on the page: one image on the announcement is its background (or the partner's logo, on that button);
  // anything else goes to "Fotos da noite", where posts.js takes it. Runs before posts.js (capture).
  document.addEventListener('drop', function (e) {
    var files = e.dataTransfer && e.dataTransfer.files;
    if (!files || !files.length) return;
    var viewer = !$('ph-view').hidden, mine = !$('tab-ad').hidden && files.length === 1;
    if (!viewer && !mine) { tab('photos'); return; }
    e.preventDefault(); e.stopImmediatePropagation(); $('drop').classList.remove('over');
    if (mine) takes[e.target.closest && e.target.closest('.pt-pick') && e.target.closest('.pt-pick').contains($('partner')) ? 'partner' : 'an-photo'](files[0]);
  }, true);

  show(); load();
  T.assets.then(show);
})();
