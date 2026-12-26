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
