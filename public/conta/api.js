/* Shared by /conta/ and /conta/admin/: calls to src/club.js and its error texts (Portuguese; i18n.js translates them) */
window.club = (function () {
  'use strict';
  if (location.protocol === 'http:' && !/^(localhost|127\.0\.0\.1)$/.test(location.hostname)) location.replace('https:' + location.href.slice(5));
  var TEXT = {
    changed: 'Alguém mudou isto entretanto. Vê os dados e guarda outra vez.', other_account: 'Entraste com outra conta noutro separador.',
    upload_lost: 'O envio perdeu-se. Escolhe o ficheiro outra vez.',
    invalid_email: 'Email inválido', too_many: 'Demasiadas tentativas. Espera um pouco.', wrong_code: 'Código errado. Verifica e tenta de novo.', code_over: 'Este código já não serve. Pede outro.',
    not_sent: 'Não conseguimos enviar o email. Tenta de novo.', log_in: 'A sessão terminou. Entra outra vez.', no_access: 'Não tens acesso.',
    closed: 'Brevemente.',
    wrong_password: 'Palavra-passe errada. Tenta outra vez ou recebe um código por email.', use_code: 'Demasiadas tentativas. Entra com um código por email.',
    short_password: 'A palavra-passe precisa de pelo menos 8 caracteres.', weak_password: 'Essa palavra-passe é fácil de adivinhar. Escolhe outra.',
    need_current: 'Escreve a palavra-passe atual.', wrong_current: 'A palavra-passe atual está errada.', network: 'Erro de ligação. Tenta de novo.', invalid_film: 'Verifica o título e o ano.', film_exists: 'Já existe um filme com esse título.',
    has_films: 'Ainda tens filmes. Apaga-os primeiro em Enviar filmes.', too_many_films: 'Tens demasiados filmes por enviar.', invalid_minutes: 'Verifica a duração.',
    invalid_price: 'Verifica o preço: entre 5 € e 500 €.', not_editable: 'Este filme já foi enviado. Cancela o envio para o alterar.', invalid_poster: 'Não conseguimos ler essa imagem. Usa um JPG.',
    cut_changed: 'A divisão mudou. Vê os novos valores e confirma.', incomplete: 'Ainda falta alguma coisa.',
    no_note: 'Escreve o que é preciso mudar.', no_film: 'Este filme já não existe.',
    invalid_date: 'Verifica a data.', invalid_event: 'Escreve o nome do evento.', invalid_amount: 'As quantidades vão de 0 a 20.', no_event: 'Este evento já não existe.',
    invalid_ticket_price: 'Verifica o preço: entre 1 € e 500 €.', not_on_sale: 'Os bilhetes ainda não estão à venda.', price_changed: 'O preço mudou. Vê o novo valor antes de continuar.',
    tickets_lost: 'Nada foi guardado: há pessoas que ficavam sem bilhete.',
    no_open_event: 'Não há nenhum evento aberto.', not_a_pass: 'Este código não é um bilhete do Club Benares.', old_pass: 'Este código já passou. Pede para abrir o bilhete outra vez.',
    no_number: 'Não há nenhum cartão com esse número.', already_used: 'Mudou entretanto. Vê o que está agora.',
    no_user: 'Essa pessoa ainda não tem conta.', invalid_days: 'Número de dias inválido.', not_mp4: 'O ficheiro não é um MP4.', invalid_size: 'O ficheiro não serve.'
  };
  // `ms`: give up after that long, for pages used where the connection is bad
  function call(path, body, ms) {
    var stop = ms ? new AbortController() : null, timer = stop && setTimeout(function () { stop.abort(); }, ms);
    var how = body === undefined ? { cache: 'no-store' } : { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) };
    if (stop) how.signal = stop.signal;
    return fetch('/api/club/' + path, how).then(function (r) {
      return r.json().catch(function () { return { error: stop && stop.signal.aborted ? 'network' : 'try_again' }; });
    }, function () { return { error: 'network' }; }).then(function (d) { clearTimeout(timer); return d; });
  }
  function text(error) { return error ? TEXT[error] || 'Algo falhou. Tenta outra vez.' : ''; }
  function el(tag, props, kids) {
    var n = document.createElement(tag);
    Object.keys(props || {}).forEach(function (k) { if (k in n) n[k] = props[k]; else n.setAttribute(k, props[k]); });
    (kids || []).forEach(function (c) { n.append(c); });
    return n;
  }
  function day(d) { return d.split('-').reverse().join('/'); }         // 2026-12-31 → 31/12/2026
  function euros(cents) { return (cents / 100).toFixed(cents % 100 ? 2 : 0).replace('.', ',') + ' €'; }
  return { euros: euros, call: call, text: text, el: el, day: day, t: function (s) { return window.i18n ? window.i18n.t(s) : s; } };
})();
