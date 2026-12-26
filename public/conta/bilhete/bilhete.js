/* /conta/bilhete/#<event>: take a ticket for an event in the public list. Free: one tap. Paid: only test events, and nothing is
   charged; when there is a real payment it goes where 'ticket/get' is called with a price. Server: src/pass.js */
(function () {
  'use strict';
  var $ = function (id) { return document.getElementById(id); }, call = club.call, el = club.el, event = null, month = 0, user = false, busy = false;

  function draw() {
    var free = event.entry === 'all' || event.included, can = free || event.sale;
    $('bt-paper').replaceChildren(club.ticket(event, [event.included ? el('p', { className: 'bt-price small', textContent: 'Incluído no teu cartão' })
      : event.entry === 'all' ? el('p', { className: 'bt-price', textContent: 'Entrada livre' })
      : event.price ? el('p', { className: 'bt-price', translate: false, textContent: club.euros(event.price) }) : el('p', { className: 'bt-price small', textContent: 'Brevemente' })]));
    $('bt-note').textContent = event.mine ? 'Já tens bilhete.' : !can ? 'Os bilhetes ainda não estão à venda.'
      : !user ? 'Entra ou cria conta com o teu email. Depois voltas aqui.' : !free ? 'Pagamento de teste: não pedimos cartão e nada é cobrado.' : '';
    $('bt-renew').replaceChildren.apply($('bt-renew'), club.renew(event));
    var go = $('bt-go');
    go.hidden = !!event.mine || !can; $('bt-see').hidden = !event.mine;
    if (!user) go.textContent = 'Continuar'; else if (free) go.textContent = 'Obter bilhete';
    else go.replaceChildren(el('span', { textContent: 'Pagar' }), el('span', { translate: false, textContent: club.euros(event.price) }));
    // the other way in: subscribers don't pay for tickets. Switched off until there are payments
    $('bt-sub').hidden = free || !!event.mine || !month;
    $('bt-month').textContent = month ? club.euros(month) : '';
    $('bt-perks').textContent = event.drink ? 'Entras grátis neste evento e tens uma bebida grátis.' : 'Entras grátis neste evento.';
    $('bt-wait').hidden = true; $('bt').hidden = false;
  }
  function load() {
    return call('agenda', undefined, 10000).then(function (d) {
      var id = location.hash.slice(1), found = !d.error && d.events.find(function (e) { return e.id === id; });
      if (d.error && event && event.id === id) return;                 // keep what is on screen: the message goes under it
      $('bt-again').hidden = !d.error;
      if (d.error || !found) {
        $('bt').hidden = true; $('bt-wait').hidden = false;
        $('bt-wait').textContent = d.error ? club.text(d.error) : 'Este evento já não existe ou já passou.';
        return;
      }
      event = found; user = d.user; month = d.month; draw();
    });
  }
  $('bt-go').addEventListener('click', function () {
    if (busy) return;
    if (!user) { location.href = '/conta/?ir=bilhete&e=' + event.id; return; }
    busy = true; $('bt').classList.add('busy'); $('bt-err').textContent = '';
    call('ticket/get', { event: event.id, price: event.price }, 15000).then(function (d) {
      if (!d.error) { location.replace('/conta/cartao/'); return; }        // Back goes to the events, not to paying again
      return load().then(function () { busy = false; $('bt').classList.remove('busy'); $('bt-err').textContent = club.text(d.error); });
    });
  });
  $('bt-again').addEventListener('click', load);
  addEventListener('online', function () { if (!busy) load(); });
  addEventListener('hashchange', load);
  addEventListener('pageshow', function (e) { if (e.persisted) { busy = false; $('bt').classList.remove('busy'); load(); } });
  load();
})();
