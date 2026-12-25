/*
  /posts/ — photos in, three Instagram posts out.

  Everything happens in the browser: photos are read, drawn on a canvas and saved again as new JPGs.
  Nothing is uploaded, and the new files carry no metadata (no location, no camera).

  The club always publishes three posts at a time, and the first image of the three is usually the same:
  that is the "cover". It is one photo, kept apart from the three lists.

  Words used here
    photo   one chosen file
    look    { title, sub, pos, size, fit, zoom, cx, cy }.  title/sub === null means automatic:
            the first image of a post shows the event name and date, the others nothing.
            photo.look    as a normal photo of a post
            photo.cover   as the cover of the three posts
            photo.own[i]  { on, look }: a cover changed only for post i
            photo.split   as a cover cut in three, one part per post
    state   mode   'same' (one cover, repeated), 'split' (one cover in three parts) or 'off'
            cover  photo id, or null when mode is 'off'
            posts, out   photo ids in order, without the cover
            sort   'time' or 'mix';  hand  someone moved photos: new ones must not reshuffle them

  Sizes are in Instagram pixels (1080 wide). Previews use the same drawing code at a smaller scale.
*/
(function () {
  'use strict';

  var W = 1080;
  var FORMATS = { '4:5': 1350, '3:4': 1440, '1:1': 1080 };
  var SPLIT = 3, SPLIT_FORMAT = '3:4';         // 3:4 is what the profile grid shows, so the parts join up
  var MAX_PER_POST = 20;                       // Instagram's limit for one carousel
  var SIZES = { s: 84, m: 124, l: 176 };
  var THUMB = 700;                             // long side of the copy kept in memory for previews
  var STORE = 'posts-tool';

  var $ = function (id) { return document.getElementById(id); };
  var root = $('pt');
  var t = function (s) { return window.i18n ? window.i18n.t(s) : s; };

  var photos = {};      // id -> photo
  var nextId = 1;
  var captions = [null, null, null];           // null = automatic
  var set = { format: '4:5', color: 'color', wm: 'title', wmPos: 'tr', cover: 'same', sort: 'time', before: '' };   // before: the format to go back to after 'split'
  var ev = { name: '', date: '' };
  var undoStack = [];
  var state, lastCover = null;
  var ready = {};                              // prepared files waiting for a second tap (see save)

  try {
    var saved = JSON.parse(localStorage.getItem(STORE)) || {};
    Object.keys(set).forEach(function (k) { if (typeof saved[k] === 'string') set[k] = saved[k]; });
    if (!FORMATS[set.format]) set.format = '4:5';
    if (['same', 'split', 'off'].indexOf(set.cover) < 0) set.cover = 'same';
  } catch (e) { /* first visit or private mode */ }
  function empty() { return { mode: set.cover, cover: null, posts: [[], [], []], out: [], sort: set.sort, hand: false }; }
  state = empty();
  function remember() { try { localStorage.setItem(STORE, JSON.stringify(set)); } catch (e) {} }

  /* ── watermark and fonts ───────────────────────────────── */
  var logos = {};
  function loadImage(src) {
    return new Promise(function (ok, fail) {
      var i = new Image();
      i.onload = function () { ok(i); };
      i.onerror = function () { fail(new Error('image')); };
      i.src = src;
    });
  }
  var assets = Promise.all([
    loadImage('/media/posts/logo-title.png').then(function (i) { logos.title = i; }),
    loadImage('/media/posts/logo.png').then(function (i) { logos.logo = i; }),
    document.fonts ? document.fonts.load('100px "Extenda30Deca"', 'Aç#1') : null,
    document.fonts ? document.fonts.load('600 40px "Montserrat"', 'Aç#1') : null
  ].map(function (p) { return Promise.resolve(p).catch(function () {}); }));

  /* ── reading photos ────────────────────────────────────── */

  // When the photo was taken, from the JPG's own data (EXIF DateTimeOriginal). null if it has none.
  function takenAt(buf) {
    var v = new DataView(buf);
    if (v.byteLength < 12 || v.getUint16(0) !== 0xFFD8) return null;
    var p = 2;
    while (p + 10 < v.byteLength && v.getUint8(p) === 0xFF) {
      var marker = v.getUint8(p + 1), len = v.getUint16(p + 2);
      if (marker === 0xE1 && v.getUint32(p + 4) === 0x45786966) return exifDate(v, p + 10);
      if (marker === 0xDA) return null;
      p += 2 + len;
    }
    return null;
  }
  function exifDate(v, base) {
    try {
      var le = v.getUint16(base) === 0x4949;
      var u16 = function (o) { return v.getUint16(base + o, le); }, u32 = function (o) { return v.getUint32(base + o, le); };
      var find = function (dir, tag) {
        for (var i = 0, n = u16(dir); i < n; i++) if (u16(dir + 2 + i * 12) === tag) return dir + 2 + i * 12;
        return 0;
      };
      var first = u32(4), sub = find(first, 0x8769), at = sub && find(u32(sub + 8), 0x9003);
      if (!at) at = find(first, 0x0132);
      if (!at) return null;
      var s = '', o = u32(at + 8);
      for (var i = 0; i < 19; i++) s += String.fromCharCode(v.getUint8(base + o + i));
      var m = /^(\d{4}):(\d\d):(\d\d) (\d\d):(\d\d):(\d\d)$/.exec(s);
      return m && +m[1] ? new Date(+m[1], m[2] - 1, +m[3], +m[4], +m[5], +m[6]).getTime() : null;
    } catch (e) { return null; }
  }

  function newLook() { return { title: null, sub: null, pos: 'bot', size: 'm', fit: 'cover', zoom: 1, cx: .5, cy: .5 }; }

  async function readPhoto(file) {
    var url = URL.createObjectURL(file);
    try {
      var img = await loadImage(url);
      var w = img.naturalWidth, h = img.naturalHeight, k = Math.min(1, THUMB / Math.max(w, h));
      var c = document.createElement('canvas');
      c.width = Math.max(1, Math.round(w * k)); c.height = Math.max(1, Math.round(h * k));
      var x = c.getContext('2d'); x.imageSmoothingQuality = 'high';
      x.drawImage(img, 0, 0, c.width, c.height);
      var taken = takenAt(await file.slice(0, 262144).arrayBuffer());
      return { id: String(nextId++), file: file, url: url, name: file.name, time: taken || file.lastModified || 0, w: w, h: h, thumb: c,
               look: newLook(), cover: newLook(), split: newLook(), own: [null, null, null] };
    } catch (e) { URL.revokeObjectURL(url); throw e; }
  }

  var reading = Promise.resolve(), saving = Promise.resolve();
  function addFiles(list) {
    var files = [].slice.call(list);
    if (files.length) reading = reading.then(function () { return addNow(files); }).catch(function () { say('Algo falhou. Tenta outra vez com menos fotos.'); });
  }
  async function addNow(files) {
    var bad = [], fresh = [], got = {}, known = {};   // got joins photos only when all are read, so a sort meanwhile cannot take half of them
    Object.keys(photos).forEach(function (id) { var f = photos[id].file; known[f.name + f.size + f.lastModified] = 1; });
    for (var i = 0; i < files.length; i++) {
      say('A abrir fotos…', (i + 1) + '/' + files.length);
      var key = files[i].name + files[i].size + files[i].lastModified;
      if (known[key]) continue;
      known[key] = 1;
      try { var p = await readPhoto(files[i]); got[p.id] = p; fresh.push(p.id); }
      catch (e) { bad.push(files[i].name); }
    }
    await assets; await saving;
    var open = item();
    if (fresh.length) {
      Object.assign(photos, got);
      undoStack = [];                                  // older arrangements do not know the new photos and would lose them
      if (state.hand) state.out = state.out.concat(inOrder(fresh));
      else sortInto(state.sort);
    }
    if (bad.length) say('Não foi possível abrir:', bad.join(', ')); else say('');
    render();
    if (open) { if (open.kind === 'post') follow_(open.photo.id); else showEditor(); }   // the photo being edited may have moved
  }

  function say(text, detail) {
    var s = $('status'); s.textContent = '';
    if (text) s.appendChild(document.createTextNode(text));
    if (detail) { var d = document.createElement('span'); d.setAttribute('translate', 'no'); d.textContent = ' ' + detail; s.appendChild(d); }
  }

  /* ── arranging ─────────────────────────────────────────── */
  function all() { return (state.cover ? [state.cover] : []).concat(state.posts[0], state.posts[1], state.posts[2], state.out); }
  function inOrder(ids) {
    return ids.slice().sort(function (a, b) {
      return photos[a].time - photos[b].time || photos[a].name.localeCompare(photos[b].name, undefined, { numeric: true });
    });
  }
  // time: post 1 is the start of the night, 2 the middle, 3 the end.  mix: each post has a bit of everything.
  function sortInto(how) {
    var ids = inOrder(Object.keys(photos)), posts = [[], [], []];
    if (state.mode === 'off') state.cover = null;
    else {
      if (!photos[state.cover]) state.cover = photos[lastCover] ? lastCover : ids[0] || null;
      ids = ids.filter(function (id) { return id !== state.cover; });
    }
    var n = Math.min(ids.length, (MAX_PER_POST - (state.cover ? 1 : 0)) * 3);
    if (how === 'mix') for (var i = 0; i < n; i++) posts[i % 3].push(ids[i]);
    else for (var p = 0, at = 0; p < 3; p++) { var take = Math.floor(n / 3) + (p < n % 3 ? 1 : 0); posts[p] = ids.slice(at, at + take); at += take; }
    state.posts = posts; state.out = ids.slice(n); state.sort = how; state.hand = false;
  }
  // The first photo that is free becomes the cover (or the one that was the cover before)
  function pickCover() {
    var id = photos[lastCover] ? lastCover : state.posts[0].concat(state.posts[1], state.posts[2], state.out)[0];
    if (!id) return;
    var l = listOf(whereIs(id)); l.splice(l.indexOf(id), 1);
    state.cover = id;
  }
  function setCover(id) {
    if (id === state.cover || state.mode === 'off') return;
    snapshot();
    var old = state.cover;
    state.cover = lastCover = id;
    var p = photos[id];
    if (state.mode === 'same' && JSON.stringify(p.cover) === JSON.stringify(newLook())) {   // first time as cover: keep the text and crop it has
      p.cover = Object.assign({}, p.look, { title: p.look.title || null, sub: p.look.sub || null });
    }
    if (!state.hand) sortInto(state.sort);
    else { var l = listOf(whereIs(id)); l.splice(l.indexOf(id), 1, old); }      // the old cover takes its place
    render();
  }
  function formatFor(from, to) {
    if (from === to) return;
    if (to === 'split') { set.before = set.format; set.format = SPLIT_FORMAT; }
    else if (from === 'split') { if (set.format === SPLIT_FORMAT && FORMATS[set.before]) set.format = set.before; set.before = ''; }
  }
  function setMode(mode) {
    if (mode === state.mode) return;
    snapshot();
    if (mode === 'off') { lastCover = state.cover; state.posts[0].unshift(state.cover); state.cover = null; }
    else if (state.mode === 'off') pickCover();
    formatFor(state.mode, mode);
    state.mode = set.cover = mode; remember();
    if (!state.hand) sortInto(state.sort);
    render();
  }
  function snapshot() { undoStack.push(JSON.stringify(state)); if (undoStack.length > 30) undoStack.shift(); }
  function listOf(where) { return where === 'out' ? state.out : state.posts[+where]; }
  function whereIs(id) {
    for (var i = 0; i < 3; i++) if (state.posts[i].indexOf(id) >= 0) return String(i);
    return 'out';
  }
  function move(id, where, index) {
    var from = listOf(whereIs(id)), i = from.indexOf(id), to = listOf(where);
    if (index == null) index = to.length;
    if (from === to && (index === i || index === i + 1)) return;
    snapshot(); state.hand = true;
    from.splice(i, 1);
    if (from === to && index > i) index--;
    to.splice(index, 0, id);
    render();
  }

  /* ── drawing ───────────────────────────────────────────── */
  function words(item) {
    var l = item.look, first = item.kind !== 'post' || (state.mode === 'off' && state.posts.some(function (p) { return p[0] === item.photo.id; }));
    return { title: l.title != null ? l.title : (first ? ev.name : ''), sub: l.sub != null ? l.sub : (first ? ev.date : '') };
  }
  function height() { return FORMATS[set.format]; }
  function boxWidth(item) { return item.kind === 'split' ? W * SPLIT : W; }

  // Where the photo goes in a box: { x, y, w, h }
  function place(iw, ih, bw, bh, l) {
    var k = (l.fit === 'whole' ? Math.min(bw / iw, bh / ih) : Math.max(bw / iw, bh / ih)) * l.zoom;
    var w = iw * k, h = ih * k;
    return { x: (bw - w) * (w > bw ? l.cx : .5), y: (bh - h) * (h > bh ? l.cy : .5), w: w, h: h };
  }

  /*
    item  { photo, look, kind: 'post' | 'cover' | 'split', part }
    src   image or canvas to draw from;  px  width of the result in pixels
  */
  function draw(canvas, item, src, px) {
    var k = px / W, H = height(), l = item.look;
    canvas.width = px; canvas.height = Math.round(H * k);
    var x = canvas.getContext('2d');
    x.setTransform(canvas.width / W, 0, 0, canvas.height / H, 0, 0);
    x.imageSmoothingEnabled = true; x.imageSmoothingQuality = 'high';
    x.fillStyle = '#000'; x.fillRect(0, 0, W, H);

    var r = place(item.photo.w, item.photo.h, boxWidth(item), H, l);
    x.drawImage(src, r.x - (item.part || 0) * W, r.y, r.w, r.h);
    if (set.color === 'bw') {                               // takes the colour out in every browser, unlike ctx.filter
      x.globalCompositeOperation = 'saturation'; x.fillStyle = '#000'; x.fillRect(0, 0, W, H);
      x.globalCompositeOperation = 'source-over';
    }

    var pad = { x: 72, top: 72, bot: 72 }, mark = markBox(pad, H);
    drawText(x, words(item), l, pad, H, mark, !item.part);   // the words go on part 1, their shade on the three, or a line shows where they join
    if (mark) {
      x.save();
      x.shadowColor = 'rgba(0,0,0,.6)'; x.shadowBlur = 22 * k;   // keeps the light logo readable on light photos
      x.globalAlpha = .94;
      x.drawImage(mark.img, mark.x, mark.y, mark.w, mark.h);
      x.restore();
    }
  }

  function markBox(pad, H) {
    var img = logos[set.wm];
    if (set.wm === 'off' || !img) return null;
    var w = set.wm === 'title' ? 270 : 118, h = w * img.height / img.width;
    return { img: img, w: w, h: h, x: set.wmPos[1] === 'l' ? pad.x : W - pad.x - w, y: set.wmPos[0] === 't' ? pad.top : H - pad.bot - h, at: set.wmPos[0] };
  }

  function wrap(x, text, max, breakWords) {
    var out = [];
    text.split('\n').forEach(function (line) {
      var cur = '';
      line.split(/\s+/).filter(Boolean).forEach(function (w) {
        while (breakWords && x.measureText(w).width > max) {   // a long link
          var n = w.length; while (n > 1 && x.measureText(w.slice(0, n)).width > max) n--;
          if (cur) out.push(cur); cur = ''; out.push(w.slice(0, n)); w = w.slice(n);
        }
        if (!w) return;
        var next = cur ? cur + ' ' + w : w;
        if (cur && x.measureText(next).width > max) { out.push(cur); cur = w; } else cur = next;
      });
      out.push(cur);
    });
    while (out.length && !out[out.length - 1]) out.pop();
    while (out.length && !out[0]) out.shift();
    return out;
  }
  function widest(x, lines) { return lines.reduce(function (m, l) { return Math.max(m, x.measureText(l).width); }, 0); }

  function drawText(x, txt, l, pad, H, mark, write) {
    var title = txt.title.trim(), sub = txt.sub.trim();
    if (!title && !sub) return;
    var max = W - pad.x * 2, room = H - pad.top - pad.bot - (mark ? mark.h + 40 : 0);
    var big = SIZES[l.size], a, b, small, hA, hB, gap, height;
    for (;;) {                                              // smaller until it fits
      x.font = big + 'px "Extenda30Deca", "Montserrat", sans-serif';
      a = title ? wrap(x, title.toUpperCase(), max) : [];
      var wa = widest(x, a);
      small = Math.max(24, Math.round(big * .3));
      x.font = '600 ' + small + 'px "Montserrat", sans-serif';
      b = sub ? wrap(x, sub, max, true) : [];
      hA = big * .98; hB = small * 1.35; gap = a.length && b.length ? big * .16 : 0;
      height = a.length * hA + gap + b.length * hB;
      if ((wa <= max && widest(x, b) <= max && height <= room) || big <= 28) break;
      big = Math.floor(big * .92);
    }
    // same side as the watermark: leave it its place
    var top = l.pos === 'top' ? pad.top + (mark && mark.at === 't' ? mark.h + 40 : 0)
            : l.pos === 'mid' ? (H - height) / 2
            : H - pad.bot - (mark && mark.at === 'b' ? mark.h + 40 : 0) - height;

    // soft shade so the text reads on any photo
    var from = l.pos === 'top' ? 0 : top - 220, to = l.pos === 'bot' ? H : top + height + 220;
    var g = x.createLinearGradient(0, from, 0, to), dark = 'rgba(0,0,0,.66)', none = 'rgba(0,0,0,0)';
    var s = Math.min(.45, 220 / (to - from));
    g.addColorStop(0, l.pos === 'top' ? dark : none); g.addColorStop(1, l.pos === 'bot' ? dark : none);
    if (l.pos !== 'top') g.addColorStop(s, 'rgba(0,0,0,.5)');
    if (l.pos !== 'bot') g.addColorStop(1 - s, 'rgba(0,0,0,.5)');
    x.fillStyle = g; x.fillRect(0, from, W, to - from);

    if (!write) return;

    x.fillStyle = '#f6f0e4'; x.textAlign = 'left'; x.textBaseline = 'alphabetic';
    x.font = big + 'px "Extenda30Deca", "Montserrat", sans-serif';
    a.forEach(function (line, i) { x.fillText(line, pad.x, top + i * hA + hA * .84); });
    x.font = '600 ' + small + 'px "Montserrat", sans-serif';
    b.forEach(function (line, i) { x.fillText(line, pad.x, top + a.length * hA + gap + i * hB + small); });
  }

  /* ── the page ──────────────────────────────────────────── */
  function el(tag, cls, text) { var n = document.createElement(tag); if (cls) n.className = cls; if (text != null) n.textContent = text; return n; }

  function coverItem(i) {
    var p = photos[state.cover];
    if (state.mode === 'split') return { photo: p, look: p.split, kind: 'split', part: i };
    return { photo: p, look: p.own[i] && p.own[i].on ? p.own[i].look : p.cover, kind: 'cover', post: i };
  }
  function lead(where) { return where !== 'out' && state.cover ? 1 : 0; }      // images in front of the list
  function postItems(where) {
    var items = listOf(where).map(function (id) { return { photo: photos[id], look: photos[id].look, kind: 'post' }; });
    return lead(where) ? [coverItem(+where)].concat(items) : items;
  }

  function tile(item, i, n, big) {
    var b = el('button', 'pt-tile'); b.type = 'button';
    b.setAttribute('aria-label', item.kind === 'post' ? 'Foto ' + (i + 1) + ' de ' + n : 'Capa');
    b.dataset.id = item.photo.id;
    var c = el('canvas');
    draw(c, item, item.photo.thumb, big ? 640 : 360);
    b.appendChild(c);
    var cover = item.kind !== 'post';
    var num = el('span', 'n', cover ? 'Capa' : i + 1); num.setAttribute('aria-hidden', 'true'); b.appendChild(num);
    if (cover) { b.classList.add('cover'); var here = el('span', 'new', 'Nova capa'); here.setAttribute('aria-hidden', 'true'); b.appendChild(here); }
    b.item = item;
    return b;
  }

  function buildPosts() {
    for (var i = 0; i < 3; i++) {
      var s = el('section', 'pt-post');
      var h = el('header'); h.appendChild(el('h2', '', 'Post ' + (i + 1)));
      var count = el('span', 'pt-count'); count.setAttribute('translate', 'no'); h.appendChild(count); s.appendChild(h);
      var tiles = el('div', 'pt-tiles'); tiles.dataset.list = i; s.appendChild(tiles);
      var lab = el('label', 'pt-caption'); lab.appendChild(el('span', '', 'Legenda'));
      var ta = el('textarea'); ta.rows = 3; ta.maxLength = 2200; ta.dataset.caption = i; lab.appendChild(ta); s.appendChild(lab);
      var act = el('div', 'pt-actions');
      var copy = el('button', 'pt-link', 'Copiar legenda'); copy.type = 'button'; copy.dataset.copy = i;
      var save = el('button', 'pt-btn', 'Guardar post'); save.type = 'button'; save.dataset.save = i;
      act.appendChild(save); act.appendChild(copy); s.appendChild(act);
      $('posts').appendChild(s);
    }
  }

  function autoCaption() { return [ev.name.trim(), ev.date.trim()].filter(Boolean).join('\n'); }
  function captionOf(i) { return captions[i] != null ? captions[i] : autoCaption(); }

  function fill(box, items, bigFirst) {
    var focus = document.activeElement && box.contains(document.activeElement) ? document.activeElement.dataset.id : null;
    box.textContent = '';
    items.forEach(function (it, i) { box.appendChild(tile(it, i, items.length, bigFirst && !i)); });
    if (focus) { var f = box.querySelector('[data-id="' + focus + '"]'); if (f) f.focus({ preventScroll: true }); }
  }

  function render() {
    ready = {};
    var any = all().length > 0;
    root.classList.toggle('has-photos', any);
    $('work').hidden = !any;
    $('undo').hidden = !undoStack.length;
    document.querySelectorAll('[data-set]').forEach(function (g) { press(g, set[g.dataset.set]); });
    press($('mode'), state.mode); $('split-tip').hidden = state.mode !== 'split';
    document.querySelectorAll('[data-sort]').forEach(function (b) { b.setAttribute('aria-pressed', String(!state.hand && b.dataset.sort === state.sort)); });
    if (!any) return;

    [].forEach.call($('posts').children, function (s, i) {
      var items = postItems(i), n = items.length, c = s.querySelector('.pt-count');
      c.textContent = n + '/' + MAX_PER_POST; c.classList.toggle('over', n > MAX_PER_POST);
      fill(s.querySelector('.pt-tiles'), items, true);
      s.querySelector('[data-save]').disabled = !n;
    });
    showCaptions();
    $('out').hidden = !state.out.length;
    fill($('out').querySelector('.pt-tiles'), postItems('out'));
    resetSaveButtons();
  }
  function press(group, value) {
    group.querySelectorAll('[data-v]').forEach(function (b) { b.setAttribute('aria-pressed', String(b.dataset.v === value)); });
  }
  function showCaptions() {
    document.querySelectorAll('[data-caption]').forEach(function (ta) { if (ta !== document.activeElement) ta.value = captionOf(+ta.dataset.caption); });
  }

  // Typing: redraw at the first pause, because sixty photos take a moment
  function soon() { clearTimeout(soon.timer); soon.timer = setTimeout(render, 140); }

  /* ── dragging (mouse at once; finger after a short hold, so the page still scrolls) ── */
  var drag = null, main = document.querySelector('main'), justDragged = false;

  $('work').addEventListener('pointerdown', function (e) {
    var b = e.target.closest('.pt-tile');
    if (!b || e.button || drag || b.item.kind !== 'post') return;   // the cover stays where it is
    drag = { b: b, id: b.dataset.id, x: e.clientX, y: e.clientY, touch: e.pointerType !== 'mouse', on: false, pid: e.pointerId };
    if (drag.touch) drag.timer = setTimeout(function () { if (drag) lift(); }, 320);
  });
  window.addEventListener('pointermove', function (e) {
    if (!drag || e.pointerId !== drag.pid) return;
    var far = Math.hypot(e.clientX - drag.x, e.clientY - drag.y);
    if (!drag.on) {
      if (drag.touch) { if (far > 10) stopDrag(); return; }
      if (far < 6) return;
      lift();
    }
    drag.x = e.clientX; drag.y = e.clientY;
    follow();
  });
  window.addEventListener('pointerup', function (e) { if (drag && e.pointerId === drag.pid) drop(); });
  window.addEventListener('pointercancel', function (e) { if (drag && e.pointerId === drag.pid) stopDrag(); });
  document.addEventListener('touchmove', function (e) { if (drag && drag.on) e.preventDefault(); }, { passive: false });
  document.addEventListener('contextmenu', function (e) { if (e.target.closest && e.target.closest('.pt-tile') && drag && drag.touch) e.preventDefault(); });
  document.addEventListener('keydown', function (e) { if (e.key === 'Escape' && drag) stopDrag(); });

  function lift() {
    drag.on = true;
    drag.b.classList.add('lifted');
    document.body.classList.add('pt-dragging');
    var g = drag.ghost = el('div', 'pt-ghost'), c = el('canvas'), src = drag.b.querySelector('canvas');
    c.width = src.width; c.height = src.height; c.getContext('2d').drawImage(src, 0, 0);
    g.appendChild(c); document.body.appendChild(g);
    if (navigator.vibrate) navigator.vibrate(12);
    follow(); scrollEdge();
  }
  function follow() {
    drag.ghost.style.left = drag.x + 'px'; drag.ghost.style.top = drag.y + 'px';
    clearMarks();
    var under = document.elementFromPoint(drag.x, drag.y);
    var sec = under && under.closest('.pt-post'), box = sec && sec.querySelector('[data-list]');
    drag.to = null;
    if (!box) return;
    box.classList.add('drop');
    var tiles = [].slice.call(box.children), over = under.closest('.pt-tile'), i = tiles.length;
    if (over && over.item.kind !== 'post') { over.classList.add('swap'); drag.to = { cover: true }; return; }
    if (over && over.parentNode === box) {
      var r = over.getBoundingClientRect();
      i = tiles.indexOf(over) + (drag.x > r.left + r.width / 2 ? 1 : 0);
    }
    if (tiles[i]) tiles[i].classList.add('before');
    drag.to = { where: box.dataset.list, index: i - lead(box.dataset.list) };
  }
  function scrollEdge() {
    if (!drag || !drag.on) return;
    var r = main.getBoundingClientRect(), d = drag.y < r.top + 70 ? -9 : drag.y > r.bottom - 70 ? 9 : 0;
    if (d) { main.scrollTop += d; follow(); }
    requestAnimationFrame(scrollEdge);
  }
  function clearMarks() { document.querySelectorAll('.drop, .before, .swap').forEach(function (n) { n.classList.remove('drop', 'before', 'swap'); }); }
  function stopDrag() {
    clearTimeout(drag.timer);
    if (drag.on) {
      drag.ghost.remove(); drag.b.classList.remove('lifted'); clearMarks();
      document.body.classList.remove('pt-dragging');
      justDragged = true; setTimeout(function () { justDragged = false; }, 60);   // the click that follows is not a tap
    }
    drag = null;
  }
  function drop() { var d = drag; stopDrag(); if (!d.on || !d.to) return; if (d.to.cover) setCover(d.id); else move(d.id, d.to.where, d.to.index); }

  /* ── one photo ─────────────────────────────────────────── */
  var ed = $('ed'), cur = null, edFull = null;        // cur: { where, index }
  var edReady = null;                                 // files waiting for a second tap, as in save()
  function edLabel(again) { $('ed-save').textContent = again ? 'Prontas: toca para guardar' : 'Guardar esta foto'; }

  function openEditor(where, index) {
    var wasOpen = !ed.hidden;
    cur = { where: where, index: index };
    ed.hidden = false;
    showEditor();
    if (!wasOpen) window.clubModal.opened(ed, closeEditor, { focus: $('ed-close') });
  }
  function closeEditor() {
    if (ed.hidden) return;
    var at = cur;
    ed.hidden = true; cur = null; edFull = null; window.clubModal.closed(ed);
    focusTile(at);
  }
  // The tiles are made again after each change, so the one that opened the editor may be gone
  function focusTile(at) {
    var a = document.activeElement;
    if (a && a !== document.body && !ed.contains(a)) return;
    var l = document.querySelectorAll('[data-list="' + at.where + '"] .pt-tile'), b = l[Math.min(at.index, l.length - 1)];
    if (b) b.focus({ preventScroll: true });
  }
  function item() { return cur && postItems(cur.where)[cur.index]; }

  function showEditor() {
    var had = document.activeElement, it = item(), items = postItems(cur.where), w = words(it), cover = it.kind !== 'post', first = cur.index === lead(cur.where);
    $('ed-where').textContent = (cur.index + 1) + '/' + items.length;
    $('ed-prev').disabled = !cur.index; $('ed-next').disabled = cur.index >= items.length - 1;
    [['ed-title', w.title], ['ed-sub', w.sub]].forEach(function (f) { if ($(f[0]).value !== f[1]) $(f[0]).value = f[1]; });
    $('ed-zoom').value = it.look.zoom;
    ed.querySelectorAll('[data-ed]').forEach(function (g) { press(g, it.look[g.dataset.ed]); });
    $('ed-move').hidden = cover;
    $('ed-scope').hidden = it.kind !== 'cover';
    $('ed-swap').hidden = !cover;
    $('ed-cover').hidden = cover || state.mode === 'off';
    if (it.kind === 'cover') press($('ed-scope'), it.look === it.photo.cover ? 'all' : 'one');
    ed.querySelectorAll('[data-to]').forEach(function (b) { b.setAttribute('aria-pressed', String(b.dataset.to === cur.where)); });
    $('ed-order').hidden = cur.where === 'out';
    ed.querySelector('[data-step="-1"]').disabled = first;
    ed.querySelector('[data-step="1"]').disabled = cur.index >= items.length - 1;
    edReady = null; edLabel();
    autoLink();
    if (ed.contains(had) && (had.disabled || had.closest('[hidden]'))) $('ed-close').focus();
    paintEditor();
    // sharp version, only for the photo on screen
    if (!edFull || edFull.id !== it.photo.id) {
      edFull = null;
      loadImage(it.photo.url).then(function (img) { if (item() && item().photo === it.photo) { edFull = { id: it.photo.id, img: img }; paintEditor(); } }).catch(function () {});
    }
  }
  function autoLink() { var l = item().look; $('ed-auto').hidden = l.title == null && l.sub == null; }
  function paintEditor() {
    var it = item(); if (!it) return;
    var c = $('ed-canvas'), src = edFull && edFull.id === it.photo.id ? edFull.img : it.photo.thumb;
    if (it.kind !== 'split') { draw(c, it, src, 720); return; }
    // a cover in three parts is chosen by looking at the three together
    var px = 480, gap = 6, one = document.createElement('canvas');
    for (var i = 0; i < SPLIT; i++) {
      draw(one, coverItem(i), src, px);
      if (!i) { c.width = px * SPLIT + gap * (SPLIT - 1); c.height = one.height; }
      c.getContext('2d').drawImage(one, i * (px + gap), 0);
    }
  }
  var edQueued = false;
  function changed() {
    if (edReady) { edReady = null; edLabel(); }
    // something in the editor changed: show it here now, on the page behind on the next frame
    if (!edQueued) { edQueued = true; requestAnimationFrame(function () { edQueued = false; paintEditor(); autoLinkSafe(); }); }
    clearTimeout(changed.timer); changed.timer = setTimeout(render, 160);
  }
  function autoLinkSafe() { if (cur) autoLink(); }

  $('ed-title').addEventListener('input', function () { item().look.title = this.value; changed(); });
  $('ed-sub').addEventListener('input', function () { item().look.sub = this.value; changed(); });
  $('ed-auto').addEventListener('click', function () { var l = item().look; l.title = l.sub = null; showEditor(); changed(); $('ed-title').focus(); });
  $('ed-zoom').addEventListener('input', function () { item().look.zoom = +this.value; changed(); });
  $('ed-prev').addEventListener('click', function () { step(-1); });
  $('ed-next').addEventListener('click', function () { step(1); });
  $('ed-close').addEventListener('click', closeEditor);
  function step(d) { if (cur.index + d < 0 || cur.index + d >= postItems(cur.where).length) return; cur.index += d; showEditor(); }

  var pressed = null;                                  // selecting text and letting go outside the panel is not a click outside
  ed.addEventListener('pointerdown', function (e) { pressed = e.target; });
  ed.addEventListener('click', function (e) {
    var b = e.target.closest('button');
    if (e.target === ed || e.target.classList.contains('pt-ed-box')) { if (pressed === e.target) closeEditor(); return; }
    if (!b) return;
    var g = b.closest('[data-ed]'), it = item();
    if (g) { it.look[g.dataset.ed] = b.dataset.v; if (g.dataset.ed === 'fit') { it.look.zoom = 1; it.look.cx = it.look.cy = .5; } showEditor(); changed(); }
    else if (b.dataset.scope) {                        // the cover: change it in the three posts or only in this one
      var p = it.photo, i = it.post;
      if (b.dataset.v === 'one') { if (p.own[i]) p.own[i].on = true; else p.own[i] = { on: true, look: Object.assign({}, p.cover) }; }
      else if (p.own[i]) p.own[i].on = false;          // its own version is kept, in case they come back
      showEditor(); changed();
    }
    else if (b.id === 'ed-cover') { setCover(it.photo.id); cur = { where: cur.where === 'out' ? '0' : cur.where, index: 0 }; showEditor(); }
    else if (b.dataset.to != null) { move(it.photo.id, b.dataset.to); follow_(it.photo.id); }
    else if (b.dataset.step) {
      var at = cur.index - lead(cur.where);
      move(it.photo.id, cur.where, b.dataset.step === '1' ? at + 2 : at - 1); follow_(it.photo.id);
    }
  });
  function follow_(id) {                               // the editor stays on the photo it moved
    var where = whereIs(id);
    cur = { where: where, index: listOf(where).indexOf(id) + lead(where) };
    showEditor();
  }
  $('ed-del').addEventListener('click', function () {
    var it = item(), id = it.photo.id, l = listOf(whereIs(id)), was = cur;
    closeEditor();
    if (it.kind === 'post') l.splice(l.indexOf(id), 1);
    URL.revokeObjectURL(photos[id].url); delete photos[id];
    if (it.kind !== 'post') { state.cover = lastCover = null; pickCover(); }
    undoStack = [];                                    // older arrangements still name this photo
    if (!all().length) state = empty();
    render(); focusTile(was);
  });
  $('ed-save').addEventListener('click', async function () {
    var it = item(), split = it.kind === 'split', name = base() + (split ? '-capa' : cur.where === 'out' ? '' : '-post-' + (+cur.where + 1));
    var thaw = freeze(); this.disabled = true;
    try {
      var files = edReady || await makeFiles(split ? [0, 1, 2].map(coverItem) : [it], name, split ? 1 : cur.index + 1);
      var again = await deliver(this, files, name) === 'again' && item() && item().look === it.look;
      edReady = again ? files : null; edLabel(again);
    } catch (e) { closeEditor(); say('Algo falhou. Tenta outra vez com menos fotos.'); }
    this.disabled = false; thaw();
  });

  document.addEventListener('keydown', function (e) {
    if (ed.hidden) return;
    if (e.key === 'Escape') { closeEditor(); return; }
    if (/^(INPUT|TEXTAREA)$/.test(e.target.tagName)) return;
    if (e.key === 'ArrowLeft') step(-1); else if (e.key === 'ArrowRight') step(1);
  });

  // drag to choose what shows; two fingers or the wheel to zoom
  (function () {
    var c = $('ed-canvas'), fingers = {}, last = null;
    function room() {
      var it = item(), wide = boxWidth(it), r = place(it.photo.w, it.photo.h, wide, height(), it.look);
      return { x: r.w - wide, y: r.h - height(), k: wide / c.getBoundingClientRect().width };
    }
    function zoomBy(f) { var l = item().look; l.zoom = Math.min(3, Math.max(1, l.zoom * f)); $('ed-zoom').value = l.zoom; changed(); }
    var clamp = function (v) { return Math.min(1, Math.max(0, v)); };
    function mid() { var p = Object.keys(fingers).map(function (k) { return fingers[k]; }); return p.length < 2 ? { x: p[0].x, y: p[0].y, d: 0 } : { x: (p[0].x + p[1].x) / 2, y: (p[0].y + p[1].y) / 2, d: Math.hypot(p[0].x - p[1].x, p[0].y - p[1].y) }; }
    c.addEventListener('pointerdown', function (e) { fingers[e.pointerId] = { x: e.clientX, y: e.clientY }; try { c.setPointerCapture(e.pointerId); } catch (x) {} last = mid(); });
    c.addEventListener('pointermove', function (e) {
      if (!fingers[e.pointerId] || !item()) return;
      fingers[e.pointerId] = { x: e.clientX, y: e.clientY };
      var m = mid(), l = item().look;
      if (m.d && last.d) zoomBy(m.d / last.d);
      var r = room();
      if (r.x > 0) l.cx = clamp(l.cx - (m.x - last.x) * r.k / r.x);
      if (r.y > 0) l.cy = clamp(l.cy - (m.y - last.y) * r.k / r.y);
      last = m; changed();
    });
    ['pointerup', 'pointercancel'].forEach(function (n) { c.addEventListener(n, function (e) { delete fingers[e.pointerId]; if (Object.keys(fingers).length) last = mid(); }); });
    c.addEventListener('wheel', function (e) { e.preventDefault(); zoomBy(e.deltaY < 0 ? 1.06 : 1 / 1.06); }, { passive: false });
  })();

  /* ── saving ────────────────────────────────────────────── */
  function base() {
    return (ev.name || 'club-benares').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '') || 'club-benares';
  }
  function two(n) { return (n < 10 ? '0' : '') + n; }
  function toBlob(c) { return new Promise(function (ok, fail) { c.toBlob(function (b) { b ? ok(b) : fail(new Error('jpg')); }, 'image/jpeg', .92); }); }

  // Draws at full size, one photo at a time so phones do not run out of memory
  async function makeFiles(items, name, from, onStep) {
    await assets;
    var out = [], c = document.createElement('canvas'), img = null, of = null;
    for (var i = 0; i < items.length; i++) {
      if (of !== items[i].photo) { img = await loadImage(items[i].photo.url); of = items[i].photo; }
      draw(c, items[i], img, W);
      out.push(new File([await toBlob(c)], name + '-' + two((from || 1) + i) + '.jpg', { type: 'image/jpeg' }));
      if (onStep) onStep();
    }
    c.width = c.height = 0;
    return out;
  }

  function download(blob, name) {
    var a = el('a'), u = URL.createObjectURL(blob);
    a.href = u; a.download = name; document.body.appendChild(a); a.click(); a.remove();
    setTimeout(function () { URL.revokeObjectURL(u); }, 60000);
  }
  // On phones: the share window, where the photos can go to the gallery or to Instagram. Elsewhere: a download.
  var phone = window.matchMedia && matchMedia('(pointer: coarse)').matches;
  function canShare(files) { try { return phone && !!navigator.canShare && navigator.canShare({ files: files }); } catch (e) { return false; } }
  async function deliver(btn, files, zipName) {
    if (canShare(files)) {
      try { await navigator.share({ files: files }); return 'done'; }
      catch (e) { if (e.name === 'AbortError') return 'done'; if (e.name === 'NotAllowedError') return 'again'; }
    }
    if (files.length === 1) download(files[0], files[0].name);
    else download(await zip(files.map(function (f) { return { name: f.name, blob: f }; })), (zipName || base()) + '.zip');
    return 'done';
  }

  function label(which) { return which === 'all' ? 'Descarregar tudo (.zip)' : 'Guardar post'; }
  function resetSaveButtons() {
    document.querySelectorAll('[data-save]').forEach(function (b) { if (!b.busy) { b.textContent = label(b.dataset.save); b.classList.remove('ready'); } });
  }

  // Nothing can be changed while files are drawn, or half of them would come out the old way.
  // Photos chosen meanwhile wait too (see addNow).
  function freeze() {
    var parts = [$('work'), ed.querySelector('.pt-ed-side'), $('ed-canvas')], back = document.activeElement, end;
    parts.forEach(function (n) { n.inert = true; });
    saving = new Promise(function (ok) { end = ok; });
    return function () { parts.forEach(function (n) { n.inert = false; }); if (back && document.contains(back)) back.focus({ preventScroll: true }); end(); };
  }

  async function save(btn) {
    var which = btn.dataset.save;
    if (btn.busy) return;
    if (ready[which]) {                                // prepared before: this tap opens the share window
      var f = ready[which]; delete ready[which];
      await deliver(btn, f, base() + '-post-' + (+which + 1)); resetSaveButtons(); return;
    }
    var thaw = freeze(); btn.busy = true; btn.disabled = true;
    try {
      var done = 0, total, tick = function () { done++; btn.textContent = ''; btn.appendChild(document.createTextNode('A preparar')); var s = el('span', '', ' ' + done + '/' + total); s.setAttribute('translate', 'no'); btn.appendChild(s); };
      if (which === 'all') {
        var parts = [0, 1, 2].map(function (i) { return { dir: 'post-' + (i + 1), items: postItems(i) }; });
        total = parts.reduce(function (n, p) { return n + p.items.length; }, 0);
        var entries = [];
        for (var i = 0; i < parts.length; i++) {
          var made = await makeFiles(parts[i].items, parts[i].dir, 1, tick);
          made.forEach(function (m) { entries.push({ name: parts[i].dir + '/' + m.name, blob: m }); });
        }
        for (var j = 0; j < 3; j++) if (postItems(j).length && captionOf(j).trim()) entries.push({ name: 'post-' + (j + 1) + '/legenda.txt', blob: new Blob([captionOf(j)], { type: 'text/plain' }) });
        download(await zip(entries), base() + '.zip');
      } else {
        var items = postItems(which);
        total = items.length;
        var name = 'post-' + (+which + 1);
        var files = await makeFiles(items, base() + '-' + name, 1, tick);
        if (await deliver(btn, files, base() + '-' + name) === 'again') ready[which] = files;
      }
    } catch (e) { say('Algo falhou. Tenta outra vez com menos fotos.'); }
    btn.busy = false; btn.disabled = false;
    resetSaveButtons();
    if (ready[which]) { btn.textContent = 'Prontas: toca para guardar'; btn.classList.add('ready'); }
    thaw();
  }

  // A .zip without compression (JPGs do not get smaller), so no library is needed
  var CRC = (function () { for (var c, n = 0, tab = []; n < 256; n++) { c = n; for (var k = 0; k < 8; k++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1; tab[n] = c >>> 0; } return tab; })();
  function crc32(u8) { var c = 0xFFFFFFFF; for (var i = 0; i < u8.length; i++) c = CRC[(c ^ u8[i]) & 255] ^ (c >>> 8); return (c ^ 0xFFFFFFFF) >>> 0; }
  async function zip(entries) {
    var parts = [], dir = [], at = 0, now = new Date();
    var time = now.getHours() << 11 | now.getMinutes() << 5 | now.getSeconds() >> 1, date = now.getFullYear() - 1980 << 9 | now.getMonth() + 1 << 5 | now.getDate();
    for (var i = 0; i < entries.length; i++) {
      var name = new TextEncoder().encode(entries[i].name), size = entries[i].blob.size;
      var crc = crc32(new Uint8Array(await entries[i].blob.arrayBuffer()));
      var common = function (v, o) { v.setUint16(o, 20, true); v.setUint16(o + 2, 0x0800, true); v.setUint16(o + 6, time, true); v.setUint16(o + 8, date, true); v.setUint32(o + 10, crc, true); v.setUint32(o + 14, size, true); v.setUint32(o + 18, size, true); v.setUint16(o + 22, name.length, true); };
      var head = new DataView(new ArrayBuffer(30)); head.setUint32(0, 0x04034B50, true); common(head, 4);
      var c = new DataView(new ArrayBuffer(46)); c.setUint32(0, 0x02014B50, true); c.setUint16(4, 20, true); common(c, 6); c.setUint32(42, at, true);
      parts.push(head.buffer, name, entries[i].blob); dir.push(c.buffer, name);
      at += 30 + name.length + size;
    }
    var dirSize = dir.reduce(function (n, d) { return n + d.byteLength; }, 0), end = new DataView(new ArrayBuffer(22));
    end.setUint32(0, 0x06054B50, true); end.setUint16(8, entries.length, true); end.setUint16(10, entries.length, true); end.setUint32(12, dirSize, true); end.setUint32(16, at, true);
    return new Blob(parts.concat(dir, [end.buffer]), { type: 'application/zip' });
  }

  /* ── wiring ────────────────────────────────────────────── */
  $('files').addEventListener('change', function () { addFiles(this.files); this.value = ''; });
  document.addEventListener('dragover', function (e) { if (e.dataTransfer && [].indexOf.call(e.dataTransfer.types, 'Files') >= 0) { e.preventDefault(); $('drop').classList.add('over'); } });
  document.addEventListener('dragleave', function (e) { if (!e.relatedTarget) $('drop').classList.remove('over'); });
  document.addEventListener('drop', function (e) { if (e.dataTransfer && e.dataTransfer.files.length) { e.preventDefault(); $('drop').classList.remove('over'); addFiles(e.dataTransfer.files); } });

  $('ev-name').addEventListener('input', function () { ev.name = this.value; soon(); });
  $('ev-date').addEventListener('input', function () { ev.date = this.value; soon(); });
  $('undo').addEventListener('click', function () { if (undoStack.length) { var was = state.mode; state = JSON.parse(undoStack.pop()); formatFor(was, state.mode); set.cover = state.mode; remember(); render(); } });

  $('work').addEventListener('input', function (e) { var i = e.target.dataset.caption; if (i != null) captions[+i] = e.target.value; });
  $('work').addEventListener('click', function (e) {
    var b = e.target.closest('button'); if (!b) return;
    var g = b.closest('[data-set]');
    if (b.classList.contains('pt-tile')) {
      if (justDragged) return;
      openEditor(b.parentNode.dataset.list, [].indexOf.call(b.parentNode.children, b));
    }
    else if (g) { set[g.dataset.set] = b.dataset.v; remember(); render(); }
    else if (b.dataset.sort) { snapshot(); set.sort = b.dataset.sort; remember(); sortInto(set.sort); render(); }
    else if (b.closest('#mode')) setMode(b.dataset.v);
    else if (b.dataset.save) save(b);
    else if (b.dataset.copy) copyCaption(b);
  });
  function copyCaption(b) {
    var text = captionOf(+b.dataset.copy), ok = function () { b.textContent = 'Copiada ✓'; setTimeout(function () { b.textContent = 'Copiar legenda'; }, 1800); };
    var old = function () { var ta = document.querySelector('[data-caption="' + b.dataset.copy + '"]'); ta.focus(); ta.select(); try { if (document.execCommand('copy')) ok(); } catch (e) {} };
    if (navigator.clipboard) navigator.clipboard.writeText(text).then(ok, old); else old();
  }

  window.addEventListener('beforeunload', function (e) { if (all().length) { e.preventDefault(); e.returnValue = ''; } });

  buildPosts();
  render();
})();
