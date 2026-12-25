/*
  "Já publicados" on /posts/: the club's Instagram as it was on 25 Dec 2026, cut from screenshots.
  Files: /posts/history/01.webp (first in the profile, the pinned ones) to 53.webp (the oldest), and story-1..3.webp.
  To add newer posts: put the files there, and their names at the start of POSTS (a multiple of three keeps the
  split covers joined). An item is [file, what it shows].
*/
(function () {
  'use strict';
  var GROUP = 'Foto de grupo', CITY = 'Lisboa', WEEK = 'Filme da Semana';
  var POSTS = ['TheBenaresClub.com', 'TheBenaresClub.com', 'TheBenaresClub.com', GROUP, GROUP, GROUP,
    'Night Lounge', 'Night Lounge', 'Night Lounge', 'Cinema São Jorge', 'Cinema São Jorge', 'Cinema São Jorge',
    'Claquete', GROUP, 'MashUp #5', GROUP, 'MashUp #4', 'MashUp #4',
    CITY, CITY, CITY, CITY, GROUP, 'MashUp #3', CITY, 'MashUp #3', GROUP, 'MashUp #2', CITY, 'Conversa',
    'MashUp #2', 'Night Lounge', GROUP, 'Seta', 'MashUp #1', 'Imagem preta',
    'Jay Gupta', GROUP, 'CMCS Wall of Fame Festival', 'Battle Royale', WEEK, 'Battle Royale',
    'Faíscas', WEEK, 'Cine Latino', GROUP, WEEK, 'Night Lounge', 'Night Lounge', WEEK, 'Night Lounge',
    'Night Lounge', 'Club Benares'
  ].map(function (name, i) { return [(i < 9 ? '0' : '') + (i + 1), name]; });
  var STORIES = [['story-1', 'Let’s work together'], ['story-2', 'Join our events'], ['story-3', 'Watch our films']];

  var items = [], view = document.getElementById('ph-view'), img = document.getElementById('ph-img'), at = -1;
  function src(it) { return '/posts/history/' + it[0] + '.webp'; }

  function fill(id, list, w, h) {
    var box = document.getElementById(id);
    list.forEach(function (it) {
      var n = items.push(it) - 1, b = document.createElement('button'), i = document.createElement('img');
      b.type = 'button';
      i.loading = 'lazy'; i.decoding = 'async'; i.width = w; i.height = h; i.alt = it[1]; i.src = src(it);
      b.appendChild(i);
      b.addEventListener('click', function () { show(n); });
      box.appendChild(b);
    });
  }
  fill('ph-grid', POSTS, 356, 474);
  fill('ph-stories', STORIES, 720, 1273);

  function show(n) {
    if (n < 0 || n >= items.length) return;
    var closed = at < 0;
    at = n;
    img.alt = items[n][1]; img.src = src(items[n]);
    document.getElementById('ph-prev').disabled = n === 0;
    document.getElementById('ph-next').disabled = n === items.length - 1;
    document.getElementById('ph-where').textContent = (n + 1) + '/' + items.length;
    if (closed) { view.hidden = false; window.clubModal.opened(view, hide, { focus: document.getElementById('ph-close') }); }
    else if (document.activeElement && document.activeElement.disabled) document.getElementById('ph-close').focus();
  }
  function hide() {
    if (at < 0) return;
    at = -1; view.hidden = true; window.clubModal.closed(view);
  }
  document.getElementById('ph-prev').addEventListener('click', function () { show(at - 1); });
  document.getElementById('ph-next').addEventListener('click', function () { show(at + 1); });
  document.getElementById('ph-close').addEventListener('click', hide);
  view.addEventListener('click', function (e) { if (e.target === view) hide(); });
  document.addEventListener('keydown', function (e) {
    if (at < 0) return;
    if (e.key === 'Escape') hide();
    else if (e.key === 'ArrowLeft') show(at - 1);
    else if (e.key === 'ArrowRight') show(at + 1);
  });
})();
