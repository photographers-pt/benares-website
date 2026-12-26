/* How a film is edited, on the admin's and the directors' pages: it looks like the film's own page, and every text is a field.
     club.sheet(film, onposter, house)  → { node, title, year, director, minutes, synopsis, length(), tidy(), cover(film) }
     club.prices(film)           → { node, rent, buy }
     club.cover(film, house)     → a picture of the film, or its title when there is none
     club.PAGE                   films written in the Cinemateca page itself (`films` in public/cinemateca/index.html): keep the two lists alike
     club.chip(state) */
(function () {
  'use strict';
  var el = club.el;
  var STATE = { draft: 'Rascunho', sent: 'À espera de aprovação', back: 'Precisa de alterações', live: 'Na Cinemateca', out: 'Fora da Cinemateca' };
  club.chip = function (state) { return el('span', { className: 'cl-state ' + state, textContent: STATE[state] }); };

  club.PAGE = { 'inexistente': 'free', 'el-artista-comprendido': 'free', 'el-profesor': 'paid', 'jay-gupta': 'paid', 'firefly': 'free', 'surprise': 'paid' };

  club.cover = function (f, house) {
    var box = el('span', { className: 'sh-cover' }), name = el('b', { textContent: f.title, translate: false, 'aria-hidden': 'true' });
    box.append(name);
    // the public page shows its own poster, not one sent here
    var src = house && club.PAGE[f.id] ? '/media/cinemateca/posters-small/' + f.id + '.jpg' : f.poster && '/api/club/poster/' + f.id + '?v=' + f.poster.slice(-20, -4);
    if (!src) return box;
    var img = el('img', { alt: '' });
    img.onload = function () { name.remove(); box.append(img); };
    img.src = src;
    return box;
  };

  function field(label, input, cls) { return el('label', { className: 'sh-f ' + (cls || '') }, [el('span', { textContent: label }), input]); }

  club.sheet = function (f, onposter, house) {
    var s = {
      // a textarea so that a long title wraps
      title: el('textarea', { rows: 1, value: f.title, maxLength: 120, required: true, className: 'sh-title' }),
      year: el('input', { type: 'text', value: f.year, maxLength: 4, inputMode: 'numeric', placeholder: '—' }),
      director: el('input', { type: 'text', value: f.director, maxLength: 120, placeholder: '—' }),
      minutes: el('input', { type: 'text', value: f.minutes || '', maxLength: 3, inputMode: 'numeric', placeholder: '—' }),
      synopsis: el('textarea', { rows: 3, maxLength: 1200, value: f.synopsis, placeholder: 'Uma ou duas frases sobre o filme.' })
    };
    s.title.addEventListener('keydown', function (e) { if (e.key === 'Enter') e.preventDefault(); });
    var file = el('input', { type: 'file', accept: 'image/*' }), pic = club.cover(f, house), word = el('span', {}), shown = f.poster;
    function name() { word.textContent = shown ? 'Trocar poster' : 'Escolher poster'; }
    name();
    file.addEventListener('change', function () { var chosen = file.files[0]; file.value = ''; if (chosen) onposter(chosen); });
    s.cover = function (now) { if (now.poster === shown) return; shown = now.poster; var n = club.cover(now, house); pic.replaceWith(n); pic = n; name(); };
    // no number → null; not a number → -1, which the server refuses
    s.length = function (t) { t = (t === undefined ? s.minutes.value : t).trim(); return !t ? null : /^\d+$/.test(t) ? Number(t) : -1; };
    // as the server will keep them, so the next save compares equal
    s.tidy = function () {
      [s.title, s.year, s.director, s.minutes, s.synopsis].forEach(function (i) { i.value = i.value.replace(/\s+/g, ' ').trim(); });
    };
    s.node = el('div', { className: 'sh' }, [
      el('label', { className: 'sh-poster' }, [pic, file, el('span', { className: 'sh-pick' }, [word, el('small', { textContent: 'Vertical, formato 2:3' })])]),
      el('div', { className: 'sh-main' }, [field('Título', s.title, 'big'), el('div', { className: 'sh-facts' }, [field('Realização', s.director), field('Ano', s.year), field('Duração (minutos)', s.minutes)])]),
      field('Sinopse', s.synopsis, 'sh-text')
    ]);
    return s;
  };

  club.prices = function (f) {
    function tile(word, what, label, value) {
      var input = el('input', { type: 'text', inputMode: 'decimal', maxLength: 7, value: club.price(value), placeholder: '—', 'aria-label': label });
      return { input: input, node: el('label', { className: 'sh-price' }, [el('strong', { textContent: word }), el('small', { textContent: what }), el('span', {}, [input, el('i', { textContent: '€', 'aria-hidden': 'true' })])]) };
    }
    var rent = tile('Alugar', '30 dias para começar, 48 horas para acabar', 'Preço para alugar (€)', f.rent), buy = tile('Comprar', 'Acesso permanente', 'Preço para comprar (€)', f.buy);
    return { rent: rent.input, buy: buy.input, node: el('div', {}, [el('div', { className: 'cl-half' }, [rent.node, buy.node]), el('small', { className: 'sh-hint', textContent: 'Mínimo 5 €. Vazio: sem essa opção.' })]) };
  };
})();
