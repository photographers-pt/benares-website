/* The membership card: club.card(user) writes it, and it floats and tilts by itself. Looks: card.css.
   The light follows the tilt. The mouse, a finger or (Android) the phone's own movement tilt it.
   Black for everyone, metallic for subscribers (user.paid). */
(function () {
  'use strict';
  var stage = document.getElementById('mc');
  stage.innerHTML = '<div class="mc black"><div class="mc-face"><div class="mc-cut"><div class="mc-symbol"></div></div><div class="mc-cut"><div class="mc-logo"></div></div>' +
    '<div class="mc-text"><div class="mc-row"><div class="mc-name" translate="no" hidden></div><div class="mc-number" translate="no"></div></div>' +
    '<div class="mc-line"><span class="mc-role">Membro</span><span><span>Desde</span> <span class="mc-year" translate="no"></span></span></div></div></div></div>';
  var card = stage.querySelector('.mc');
  var film = document.getElementById('cl-player'), still = matchMedia('(prefers-reduced-motion: reduce)');
  var MOST = 15;                                  // degrees
  var x = 4, y = -65, tx = 0, ty = 0, held = false, seen = false, frame = 0, last = 0, phone = null, phoneAt = 0;

  var limit = function (v) { return Math.max(-MOST, Math.min(MOST, v)); };
  function put(up) {
    var s = card.style;
    s.setProperty('--rx', x.toFixed(2) + 'deg'); s.setProperty('--ry', y.toFixed(2) + 'deg'); s.setProperty('--up', up.toFixed(2) + 'px');
    s.setProperty('--lx', (50 + limit(y) * 3.3).toFixed(1) + '%'); s.setProperty('--ly', (50 + limit(x) * 3.3).toFixed(1) + '%');
  }
  function step(t) {
    var dt = Math.min(.1, (t - last) / 1000), k = 1 - Math.exp(-dt * (held ? 9 : 3));      // same speed on any screen
    frame = 0; last = t;
    if (!held) {
      if (phone && t - phoneAt < 1500) { tx = limit(phone.x); ty = limit(phone.y); }
      else { tx = Math.sin(t / 1900) * 5; ty = Math.sin(t / 2700) * 13; }
    }
    x += (tx - x) * k; y += (ty - y) * k;
    put(Math.sin(t / 1300) * 6 - 4);
    run();
  }
  function run() {
    if (still.matches) { cancelAnimationFrame(frame); frame = 0; x = 4; y = -8; put(0); }
    else if (seen && !(film && !film.hidden) && !frame) frame = requestAnimationFrame(step);
  }
  // nothing moves while the card is out of view or a film is playing over it
  if (film) new MutationObserver(run).observe(film, { attributes: true, attributeFilter: ['hidden'] });
  new IntersectionObserver(function (e) { seen = e[e.length - 1].isIntersecting; if (!seen) { cancelAnimationFrame(frame); frame = 0; } run(); }).observe(stage);
  still.addEventListener('change', run);

  stage.addEventListener('pointermove', function (e) {
    var r = stage.getBoundingClientRect();
    held = true;
    ty = limit(((e.clientX - r.left) / r.width - .5) * 2 * MOST); tx = limit((.5 - (e.clientY - r.top) / r.height) * 2 * MOST);
  });
  ['pointerleave', 'pointercancel'].forEach(function (n) { stage.addEventListener(n, function () { held = false; }); });

  // iPhones send nothing without asking the visitor for permission first: not worth a question
  var rest = null;
  addEventListener('deviceorientation', function (e) {
    if (e.beta === null || e.gamma === null) return;
    // on its side the axes are swapped, and nearly upright they jump: just float
    if ((screen.orientation && screen.orientation.angle) || Math.abs(e.beta) > 70) { rest = null; return; }
    if (!rest) rest = { b: e.beta, g: e.gamma };
    rest.b += (e.beta - rest.b) * .01; rest.g += (e.gamma - rest.g) * .01;      // however it is held becomes the resting place
    var dx = (rest.b - e.beta) * .8, dy = (e.gamma - rest.g) * .8;
    if (Math.abs(dx) + Math.abs(dy) < 1.5) return;                                // lying still: float instead
    phone = { x: dx, y: dy }; phoneAt = performance.now();
  });

  window.club = window.club || {};
  club.card = function (user) {
    var name = stage.querySelector('.mc-name'), n = user.name.length;
    name.textContent = user.name; name.hidden = !n;
    name.className = 'mc-name' + (n > 30 ? ' longer' : n > 14 ? ' long' : '');
    if (user.role) {
      var role = stage.querySelector('.mc-role');
      role.textContent = { admin: 'Admin', director: 'Realizador' }[user.role] || (user.paid ? 'Subscritor' : 'Membro');
      if (user.role === 'admin') role.setAttribute('translate', 'no'); else role.removeAttribute('translate');
    }
    if (user.paid !== undefined) card.classList.toggle('black', !user.paid);
    if (user.number) stage.querySelector('.mc-number').textContent = user.number;
    if (user.since) stage.querySelector('.mc-year').textContent = user.since;
  };
})();
