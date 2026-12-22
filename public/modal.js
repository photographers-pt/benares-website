/*
  Shared behaviour for every window that opens over a page (film sheet, photo, event, home windows).
  The page keeps its own open and close functions and look. It only has to call:

    clubModal.opened(el, close, { focus: closeButton, url: '#slug' })   at the end of its open function
    clubModal.closed(el)                                                at the end of its close function

  el     the window element (what the visitor sees; Tab stays inside it)
  close  the page's own close function, called when the visitor presses Back
  focus  optional: what gets the keyboard focus (default: el itself)
  url    optional: address shown while the window is open

  What it does: the Back button closes the window instead of leaving the page, the page behind
  does not scroll, Tab stays inside, and focus returns to where it was. Escape stays with each page.
  Going straight from one window to another reuses the same step in the browser history.
  Each step remembers its depth, so a reloaded page (its windows are closed) can skip the steps left over.
*/
(function () {
  var stack = [];        // open windows, the last one is on top
  var pendingBack = 0;   // steps to go back once we know no other window opens right after
  var ignorePops = 0;    // popstate events that we caused ourselves
  var fromBack = false;  // the visitor pressed Back: the history step is already gone

  function depth() { return +(history.state && history.state.clubModal) || 0; }   // 0: the plain page

  function push(url) {
    try {
      if (pendingBack > 0) { pendingBack--; history.replaceState({ clubModal: depth() || 1 }, '', url || cleanUrl()); }
      // already on a step whose window is gone (reload, Forward): use it again
      else if (stack.length === 1 && !ignorePops && depth()) history.replaceState({ clubModal: depth() }, '', url || location.href);
      else history.pushState({ clubModal: depth() + 1 }, '', url || location.href);
    } catch (e) { /* the window still works, only without the Back button */ }
  }
  function cleanUrl() { return location.pathname + location.search; }

  function flushBack() {
    if (!pendingBack) return;
    var n = pendingBack; pendingBack = 0;
    if (!depth()) return;
    ignorePops++; history.go(-n);
  }

  function lockScroll() {
    var on = stack.length > 0;
    document.body.style.overflow = on ? 'hidden' : '';
    var main = document.querySelector('main');
    if (main && !(on && stack.some(function (s) { return main.contains(s.el); }))) main.style.overflow = on ? 'hidden' : '';
  }

  function focusables(el) {
    return [].filter.call(
      el.querySelectorAll('a[href],button:not([disabled]),input:not([disabled]),textarea:not([disabled]),select,iframe,video[controls],[tabindex]:not([tabindex="-1"])'),
      function (n) { return n.getClientRects().length && getComputedStyle(n).visibility !== 'hidden'; });
  }

  function focusOn(n) { try { n.focus({ preventScroll: true }); } catch (e) {} }

  function opened(el, close, opts) {
    opts = opts || {};
    var known = stack.filter(function (s) { return s.el === el; })[0];
    if (known) { known.close = close; return; }          // content was only refreshed
    stack.push({ el: el, close: close, back: document.activeElement });
    push(opts.url);
    lockScroll();
    if (!opts.focus && !el.hasAttribute('tabindex')) el.setAttribute('tabindex', '-1');
    focusOn(opts.focus || el);
  }

  function closed(el) {
    var i = stack.map(function (s) { return s.el; }).indexOf(el);
    if (i < 0) return;
    var s = stack.splice(i, 1)[0];
    lockScroll();
    if (s.back && s.back !== document.body && document.contains(s.back)) focusOn(s.back);
    if (fromBack) return;
    pendingBack++;
    setTimeout(flushBack, 0);
  }

  window.addEventListener('popstate', function () {
    if (ignorePops) { ignorePops--; return; }
    var top = stack[stack.length - 1];
    if (!top) return;
    fromBack = true;
    try { top.close(); closed(top.el); } finally { fromBack = false; }
  });

  document.addEventListener('keydown', function (e) {
    var top = stack[stack.length - 1];
    if (e.key !== 'Tab' || !top) return;
    var f = focusables(top.el);
    if (!f.length) { e.preventDefault(); return; }
    var a = document.activeElement, inside = top.el.contains(a) && a !== top.el;
    if (e.shiftKey ? (!inside || a === f[0]) : (!inside || a === f[f.length - 1])) {
      e.preventDefault();
      f[e.shiftKey ? f.length - 1 : 0].focus();
    }
  });

  // The page was reloaded, or rebuilt when coming back to it, on a step whose window is closed: go to the plain page
  document.addEventListener('DOMContentLoaded', function () {
    if (!stack.length && depth()) { ignorePops++; history.go(-depth()); }
  });

  window.clubModal = {
    opened: opened,
    closed: closed,
    isTop: function (el) { return !!stack.length && stack[stack.length - 1].el === el; }
  };
})();
