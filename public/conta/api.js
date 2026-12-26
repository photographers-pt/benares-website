/* Shared by /conta/ and /conta/admin/: calls to src/club.js and its error texts (Portuguese; i18n.js translates them) */
window.club = (function () {
  'use strict';
  if (location.protocol === 'http:' && !/^(localhost|127\.0\.0\.1)$/.test(location.hostname)) location.replace('https:' + location.href.slice(5));
  var TEXT = {
    changed: 'Alguém mudou este filme entretanto. Vê os dados e guarda outra vez.', other_account: 'Entraste com outra conta noutro separador.',
    upload_lost: 'O envio perdeu-se. Escolhe o ficheiro outra vez.',
    invalid_email: 'Email inválido', too_many: 'Demasiadas tentativas. Espera um pouco.', wrong_code: 'Código errado. Verifica e tenta de novo.', code_over: 'Este código já não serve. Pede outro.',
    not_sent: 'Não conseguimos enviar o email. Tenta de novo.', log_in: 'A sessão terminou. Entra outra vez.', no_access: 'Não tens acesso.',
    closed: 'Brevemente.', network: 'Erro de ligação. Tenta de novo.', invalid_film: 'Verifica o título e o ano.', film_exists: 'Já existe um filme com esse título.',
    has_films: 'Ainda tens filmes. Apaga-os primeiro em Enviar filmes.', too_many_films: 'Tens demasiados filmes por enviar.', invalid_minutes: 'Verifica a duração.',
    invalid_price: 'Verifica o preço: entre 0,50 € e 500 €.', not_editable: 'Este filme já foi enviado. Cancela o envio para o alterar.', invalid_poster: 'Não conseguimos ler essa imagem. Usa um JPG.',
    no_cut: 'O club ainda não definiu a sua parte. Já guardámos tudo; envia mais tarde.', cut_changed: 'A parte do club mudou. Vê os novos valores e confirma.', incomplete: 'Ainda falta alguma coisa.',
    invalid_cut: 'Escreve um número de 0 a 100.', no_note: 'Escreve o que é preciso mudar.', no_film: 'Este filme já não existe.',
    no_user: 'Essa pessoa ainda não tem conta.', invalid_days: 'Número de dias inválido.', not_mp4: 'O ficheiro não é um MP4.', invalid_size: 'O ficheiro não serve.'
  };
  function call(path, body) {
    return fetch('/api/club/' + path, body === undefined ? { cache: 'no-store' } : {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body)
    }).then(function (r) {
      return r.json().catch(function () { return { error: 'try_again' }; });
    }, function () { return { error: 'network' }; });
  }
  function text(error) { return error ? TEXT[error] || 'Algo falhou. Tenta outra vez.' : ''; }
  function el(tag, props, kids) {
    var n = document.createElement(tag);
    Object.keys(props || {}).forEach(function (k) { if (k in n) n[k] = props[k]; else n.setAttribute(k, props[k]); });
    (kids || []).forEach(function (c) { n.append(c); });
    return n;
  }
  return { call: call, text: text, el: el, t: function (s) { return window.i18n ? window.i18n.t(s) : s; } };
})();
