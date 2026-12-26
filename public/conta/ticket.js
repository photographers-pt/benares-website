/* The paper ticket, before the day: used by /conta/bilhete/ (getting one) and /conta/cartao/ (the ones to come). Styles in pass.css */
club.when = function (e) { return club.day(e.day) + (e.time ? ' · ' + e.time : '') + (e.place ? ' · ' + e.place : ''); };
club.ticket = function (e, middle) {
  'use strict';
  var el = club.el;
  return el('div', { className: 'tk' }, [
    el('div', { className: 'tk-part tk-top' }, [
      el('div', { className: 'tk-brand' }, [el('i', { className: 'tk-logo' }), el('span', { textContent: e.test ? 'Teste' : 'Bilhete' })]),
      el('div', { className: 'tk-event' }, [el('strong', { translate: false, textContent: e.title }), el('span', { translate: false, textContent: club.when(e) })])]),
    el('div', { className: 'tk-part tk-mid' }, middle)]);
};
// A subscriber whose subscription ends before the event: the ticket is theirs, and needs the renewal to open the door
club.renew = function (e) {
  'use strict';
  var el = club.el;
  return e.renew ? [el('p', { className: 'tk-renew' }, [el('span', { textContent: e.ended ? 'Este bilhete veio com a tua subscrição, que acabou a' : 'Este bilhete vem com a tua subscrição, que vai até' }), ' ', el('b', { translate: false, textContent: club.day(e.renew) }), '. ',
    el('span', { textContent: e.ended ? 'Se a renovares antes do evento, volta a servir para entrar.' : 'Lembra-te de a renovar antes do evento: sem ela, podes não conseguir entrar.' })])] : [];
};
