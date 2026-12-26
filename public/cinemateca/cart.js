/* The Cinemateca's cart. There is no way to pay yet, on purpose: the window says so and has no such button.
     clubCart.films(map)      what is on sale: { id: { title, poster, rent, buy, open } }, prices in cents. Call it once they are known
     clubCart.add(id, kind)   kind: 'rent' or 'buy'. One of the two per film: the other one is replaced
     clubCart.has(id, kind), clubCart.open()
   Only the film and the kind are kept, in this browser. The server just counts how often each film is added.
   Prices always come from the server's list, so an old cart never shows an old price. */
(function () {
  'use strict';
  var KEY = 'club-cart', memory = [], sale = null;
  var $ = function (id) { return document.getElementById(id); }, box = $('cart'), pill = $('cart-pill');

  function read() {
    try { var v = JSON.parse(localStorage.getItem(KEY)); if (v) memory = v; else memory = []; } catch (e) { /* private mode: this page only */ }
    return Array.isArray(memory) ? memory.filter(function (i) { return i && typeof i.id === 'string' && (i.kind === 'rent' || i.kind === 'buy'); }) : [];
  }
  function write(list) {
    memory = list;
    try { localStorage.setItem(KEY, JSON.stringify(list)); } catch (e) { /* private mode */ }
    draw();
  }
  function price(i) { return sale && Object.hasOwn(sale, i.id) && sale[i.id][i.kind] || 0; }
  function euro(c) { return (c / 100).toLocaleString('pt-PT', { style: 'currency', currency: 'EUR' }); }
  function el(tag, cls, text) { var n = document.createElement(tag); if (cls) n.className = cls; if (text) n.textContent = text; return n; }

  function draw() {
    // before the prices arrive nothing can be shown; afterwards, a film that left the sale leaves the cart
    var list = sale ? read().filter(price) : [], rows = $('cart-rows');
    $('cart-count').textContent = list.length || '';
    rows.replaceChildren.apply(rows, list.map(function (i) {
      var f = sale[i.id], li = el('li'), img = el('img'), text = el('div', 'cart-text'), title = el('button', 'cart-title', f.title), off = el('button', 'cart-off', 'Remover');
      if (f.poster) img.src = f.poster; else img = el('span', 'cart-blank');
      img.alt = '';
      title.type = off.type = 'button'; title.setAttribute('translate', 'no'); title.id = 'cart-' + i.id; off.setAttribute('aria-describedby', title.id);
      title.addEventListener('click', function () { close(); f.open(); });
      off.addEventListener('click', function () {
        var at = [].indexOf.call(rows.children, li);
        write(read().filter(function (x) { return x.id !== i.id; }));
        var next = rows.children[Math.min(at, rows.children.length - 1)];
        (next ? next.querySelector('.cart-off') : $('cart-close')).focus();
      });
      text.append(title, el('span', 'cart-kind', i.kind === 'rent' ? 'Alugar' : 'Comprar'), off);
      li.append(img, text, el('span', 'cart-price', euro(price(i))));
      return li;
    }));
    $('cart-empty').hidden = !!list.length;
    $('cart-empty').textContent = sale || !read().length ? 'O teu carrinho está vazio.' : 'Não foi possível ver os preços. Tenta mais tarde.';
    $('cart-sum').hidden = !list.length;
    $('cart-total').textContent = euro(list.reduce(function (t, i) { return t + price(i); }, 0));
  }

  function open() { draw(); box.classList.add('open'); clubModal.opened(box, close, { focus: $('cart-close') }); }
  function close() { box.classList.remove('open'); clubModal.closed(box); }
  pill.addEventListener('click', open);
  $('cart-close').addEventListener('click', close);
  box.addEventListener('click', function (e) { if (e.target === box) close(); });
  document.addEventListener('keydown', function (e) { if (e.key === 'Escape' && clubModal.isTop(box)) close(); });
  addEventListener('storage', function (e) { if (e.key === KEY || e.key === null) draw(); });      // changed in another tab
  addEventListener('pageshow', draw);

  window.clubCart = {
    films: function (map) { sale = map; draw(); },
    add: function (id, kind) {
      // for the club's total only: the film, not who or which cart
      fetch('/api/club/cart', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ id: id }) }).catch(function () {});
      write(read().filter(function (i) { return i.id !== id; }).concat({ id: id, kind: kind }));
    },
    has: function (id, kind) { return read().some(function (i) { return i.id === id && i.kind === kind; }); },
    open: open
  };
})();
