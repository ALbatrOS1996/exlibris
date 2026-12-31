/* Audiobooki (czas → strony wersji papierowej) i artykuły (link → znaki → strony A5) */
var KIND = {
  book: { icon: '', name: 'Książka', add: 'Nowa książka', st: { reading: 'czytam', done: 'przeczytana', want: 'na później' } },
  audio: { icon: '🎧', name: 'Audiobook', add: 'Nowy audiobook', st: { reading: 'słucham', done: 'wysłuchany', want: 'na później' } },
  art: { icon: '📰', name: 'Artykuł', add: 'Nowy artykuł', st: { reading: 'czytam', done: 'przeczytany', want: 'na później' } }
};
function kindOf(b) { return KIND[b.kind] ? b.kind : 'book'; }
function kindIcon(b) { var i = KIND[kindOf(b)].icon; return i ? i + ' ' : ''; }
function stLabel(b) { return KIND[kindOf(b)].st[b.status]; }

/* ---------- audiobooki ---------- */
function fmtMin(m) {
  m = Math.round(m || 0); var h = Math.floor(m / 60), r = m % 60;
  return h ? h + ' h' + (r ? ' ' + r + ' min' : '') : r + ' min';
}
function timeInputs(id, mins) {
  return '<div class="time"><input type="number" min="0" inputmode="numeric" id="' + id + 'H" value="' + (mins ? Math.floor(mins / 60) : '') + '" placeholder="0" aria-label="Godziny"><span>h</span>' +
    '<input type="number" min="0" inputmode="numeric" id="' + id + 'M" value="' + (mins ? Math.round(mins) % 60 : '') + '" placeholder="0" aria-label="Minuty"><span>min</span></div>';
}
function readTime(root, id) { return Math.max(0, Math.round((+$('#' + id + 'H', root).value || 0) * 60 + (+$('#' + id + 'M', root).value || 0))); }
/* ostatnia strona zalicza się dopiero po wysłuchaniu całości, żeby zaokrąglenie nie kończyło książki za wcześnie */
function audioPage(b, m) { return m >= b.mins ? b.pages : Math.min(b.pages - 1, Math.floor(m / b.mins * b.pages)); }
function setMinutes(b, m) {
  m = Math.max(0, Math.min(b.mins, Math.round(m)));
  var before = pct(b), dm = m - (b.curMin || 0);
  if (!dm) return { delta: 0, mins: 0 };
  b.curMin = m;
  var res = setProgress(b, audioPage(b, m));
  save();
  res.mins = dm; res.before = before; res.after = pct(b);
  return res;
}

/* tekst postępu na kartach „Teraz czytam” */
function nowSmall(b) {
  if (!b.pages) return 'brak liczby stron';
  if (kindOf(b) === 'audio') return '<b>' + fmtMin(b.curMin) + '</b><br>z ' + fmtMin(b.mins) + '<br>≈ str. ' + b.cur + ' z ' + b.pages;
  return 'strona <b>' + b.cur + '</b><br>z ' + b.pages;
}
function quickBtns(b) {
  var k = kindOf(b);
  if (k === 'audio') return '<button data-addmin="15">+15′</button><button data-addmin="30">+30′</button><button data-addmin="60">+60′</button><button class="page" data-open="' + b.id + '">Czas…</button>';
  if (k === 'art') return '<button data-add="1">+1</button><button data-add="2">+2</button><button data-add="5">+5</button><button class="page" data-add="' + b.pages + '">Całość</button>';
  return '<button data-add="5">+5</button><button data-add="10">+10</button><button data-add="25">+25</button><button class="page" data-open="' + b.id + '">Strona…</button>';
}

/* ---------- artykuły ---------- */
function a5Chars() { return S.settings.a5 || 1800; }
function countChars(t) {
  var s = (t || '').replace(/\s+/g, ' ').trim();
  return { all: s.length, solid: s.replace(/ /g, '').length };
}
function a5Pages(chars, per) { return chars / (per || a5Chars()); }
function a5Round(chars, per) { return chars ? Math.max(1, Math.round(a5Pages(chars, per))) : 0; }
function a5Txt(chars, per) { return a5Pages(chars, per).toFixed(1).replace('.', ','); }
function safeUrl(u) {
  u = (u || '').trim(); if (u && !/^[a-z][a-z0-9+.-]*:/i.test(u) && /^[^\s\/]+\.[^\s\/]+/.test(u)) u = 'https://' + u;
  try { var x = new URL(u); return /^https?:$/.test(x.protocol) ? x.href : ''; } catch (e) { return ''; }
}
function hostOf(u) { try { return new URL(u).hostname.replace(/^www\./, ''); } catch (e) { return ''; } }
function guessLang(t) {
  t = (t || '').toLowerCase(); var n = t.length || 1, k = function (re) { return (t.match(re) || []).length / n; };
  if (k(/[а-яіїєґ]/g) > .3) return k(/[іїєґ]/g) > .01 ? 'uk' : 'ru';
  if (k(/[ąęłżśćńź]/g) > .01) return 'pl';
  if (k(/[ěřů]/g) > .005) return 'cs';
  var w = function (re) { return (t.match(re) || []).length; };
  var s = [['en', w(/\b(the|and|of|is|that)\b/g)], ['de', w(/\b(der|die|und|ist|nicht)\b/g)], ['fr', w(/\b(les|des|est|une|dans)\b/g)],
    ['it', w(/\b(che|della|sono|per|gli)\b/g)], ['es', w(/\b(los|las|del|una|por)\b/g)]].sort(function (a, b) { return b[1] - a[1]; });
  return s[0][1] > 3 ? s[0][0] : 'pl';
}
/* HTML strony → sam tekst artykułu: najgęstsze skupisko akapitów, bez menu, zgód, przypisów i polecanych tekstów */
function extractArticle(html) {
  var d = new DOMParser().parseFromString(html, 'text/html');
  var len = function (e) { return e.textContent.replace(/\s+/g, ' ').trim().length; };
  var meta = function (q) { var m = d.querySelector(q); return m ? (m.getAttribute('content') || '').trim() : ''; };
  var h1 = d.querySelector('article h1, main h1, h1');
  var title = (meta('meta[property="og:title"]') || (h1 && h1.textContent) || d.title || '').replace(/\s+/g, ' ').trim();
  var ht = h1 ? h1.textContent.replace(/\s+/g, ' ').trim() : '';
  title = ht && title.indexOf(ht) === 0 ? ht : title.split(' | ')[0].replace(/ [–-] Wikipedi.*$/, ''); // bez dopisków w rodzaju „– Wikipedia”
  var ld = '', author = meta('meta[name="author"]');
  $$('script[type="application/ld+json"]', d).forEach(function (x) {
    try {
      var j = JSON.parse(x.textContent);
      [].concat(j['@graph'] || j).forEach(function (o) {
        if (typeof o.articleBody === 'string' && o.articleBody.length > ld.length) ld = o.articleBody;
        var au = o.articleBody || /Article|Posting/.test(o['@type']) ? [].concat(o.author || [])[0] : null;
        if (!author && au) author = typeof au === 'string' ? au : au.name || '';
      });
    } catch (e) {}
  });
  if (/^https?:|@|Wikimedia/.test(author)) author = '';
  $$('noscript', d).forEach(function (e) { if (len(e) < 1500) e.remove(); }); // bywa, że niedomknięty <noscript> obejmuje cały artykuł (culture.pl)
  $$('script,style,template,svg,nav,footer,aside,form,button,iframe,figure,sup.reference,[hidden],[role="navigation"],[role="banner"],[role="dialog"]', d).forEach(function (e) { e.remove(); });
  var sum = function (root) {
    return $$('p', root).reduce(function (s, p) { var n = len(p); return n >= 40 ? s + n : s; }, 0);
  };
  var total = sum(d.body);
  $$('[class],[id]', d.body).forEach(function (e) {
    if (/cookie|consent|newsletter|share|social|related|recommend|comment|promo|advert|breadcrumb|popup|modal|references|reflist|mw-editsection|navbox|catlinks/i.test((e.getAttribute('class') || '') + ' ' + e.id) && sum(e) < total * .3) e.remove();
  });
  // schodzimy w głąb, dopóki jedno dziecko trzyma większość tekstu
  var box = d.body, all = sum(box);
  $$('article', d.body).forEach(function (a) { if (sum(a) > all * .5 && box.contains(a)) box = a; });
  for (;;) {
    var cur = sum(box), next = Array.prototype.filter.call(box.children, function (c) { return c.tagName !== 'P' && sum(c) >= cur * .75; })[0];
    if (!cur || !next) break;
    box = next;
  }
  var out = [], stop = false;
  $$('p,h1,h2,h3,h4,h5,li,blockquote,pre', box).forEach(function (e) {
    if (stop || (e.tagName !== 'P' && e.querySelector('p')) || (e.tagName !== 'LI' && e.closest('li')) || (e.tagName === 'LI' && e.parentElement.closest('li'))) return;
    var t = e.textContent.replace(/\s+/g, ' ').trim(); if (!t) return;
    var links = $$('a', e).reduce(function (s, x) { return s + len(x); }, 0);
    if (/^H\d$/.test(e.tagName) && out.length > 3 && /^(przypisy|bibliografia|linki zewnętrzne|zobacz też|komentarze|czytaj (też|także|również)|references|external links|see also|comments)/i.test(t)) { stop = true; return; }
    if (links > t.length * .7) return;
    out.push(t);
  });
  var text = out.join('\n\n');
  if (ld.length > text.length * 1.3) text = ld.replace(/<[^>]+>/g, ' ');
  return { title: title, author: author.slice(0, 80), text: text.trim() };
}
function fetchArticle(url) {
  var ctl = new AbortController(), t = setTimeout(function () { ctl.abort(); }, 40000);
  return fetch('https://r.jina.ai/' + url.replace(/#.*$/, ''), { signal: ctl.signal, headers: { Accept: 'application/json', 'X-Return-Format': 'html' } })
    .then(function (r) { return r.json(); }).then(function (j) {
      clearTimeout(t);
      var d = j.data || {};
      if (!d.html || /Target URL returned error (4|5)\d\d/.test(d.warning || '')) throw new Error('brak treści');
      return extractArticle(d.html);
    });
}

function artFormHtml(p) {
  return '<label class="field"><span>Link do artykułu</span><div class="searchrow"><div class="searchbox"><input id="arUrl" type="url" inputmode="url" placeholder="https://…" value="' + esc(p.url || '') + '" autocomplete="off"></div>' +
    '<button type="button" class="pill" id="arGet" style="height:48px;border-radius:16px">Pobierz</button></div></label><p class="muted" id="arMsg" style="font-size:12.5px;margin:-4px 2px 12px">Pobiorę treść i policzę znaki. Możesz też od razu wkleić tekst poniżej.</p>' +
    '<div class="art-count" id="arCount"></div>' +
    '<label class="field"><span>Treść (usuń, czego nie liczyć: menu, reklamy, komentarze)</span><textarea id="arText" style="height:150px" placeholder="Tekst artykułu"></textarea></label>' +
    '<form id="artForm"><label class="field"><span>Tytuł</span><input name="title" required></label><label class="field"><span>Autor lub portal</span><input name="author"></label>' +
    '<div class="two"><label class="field"><span>Język</span><select name="lang">' + langOptions('pl') + '</select></label>' +
    '<label class="field"><span>Status</span><select name="status"><option value="done">Przeczytany</option><option value="reading">Czytam teraz</option><option value="want">Na później</option></select></label></div>' +
    '<label class="field" id="arEnd"><span>Data przeczytania</span><input type="date" name="end" value="' + today() + '" max="' + today() + '"></label>' +
    '<button class="pill" style="width:100%;margin-top:6px">' + ico('plus') + 'Dodaj artykuł</button></form>';
}
function artCountHtml(c) {
  return '<div><b>' + fmt(c.all) + '</b><span>znaków ze spacjami</span></div><div><b>' + fmt(c.solid) + '</b><span>znaków bez spacji</span></div>' +
    '<div class="main"><b>' + a5Txt(c.all) + '</b><span>stron A5 (po ' + fmt(a5Chars()) + ' zn.)</span></div>';
}
function bindArt(root) {
  var f = $('#artForm', root), txt = $('#arText', root), url = $('#arUrl', root), msg = $('#arMsg', root), btn = $('#arGet', root), run = 0;
  var recount = function () { $('#arCount', root).innerHTML = artCountHtml(countChars(txt.value)); };
  recount();
  txt.oninput = recount;
  txt.onchange = function () { if (txt.value.length > 200) f.lang.value = guessLang(txt.value); };
  var get = function () {
    var u = safeUrl(url.value);
    if (!u) { msg.textContent = 'To nie wygląda na poprawny link.'; return; }
    url.value = u; var id = ++run; btn.disabled = true; btn.textContent = '…'; msg.textContent = 'Pobieram artykuł… (do pół minuty)';
    fetchArticle(u).then(function (a) {
      if (id !== run) return;
      if (countChars(a.text).all < 200) throw new Error('mało tekstu');
      txt.value = a.text; recount(); f.lang.value = guessLang(a.text);
      if (a.title) f.title.value = a.title;
      f.author.value = a.author || hostOf(u);
      msg.textContent = countChars(a.text).all < 2500 ?'Pobrałem tylko krótki tekst – pewnie fragment (płatny artykuł?). Jeśli czytałeś całość, wklej ją poniżej.' : 'Gotowe. Sprawdź, czy tekst jest cały: płatne artykuły pobierają się tylko we fragmencie.';
      buzz(10);
    }).catch(function () {
      if (id !== run) return;
      if (!f.author.value) f.author.value = hostOf(u);
      msg.textContent = 'Nie udało się pobrać treści (strona ją blokuje, link jest zły albo brak sieci). Skopiuj tekst artykułu i wklej go poniżej – policzę tak samo.';
    }).then(function () { if (id === run) { btn.disabled = false; btn.textContent = 'Pobierz'; } });
  };
  btn.onclick = get;
  url.onkeydown = function (e) { if (e.key === 'Enter') { e.preventDefault(); get(); } };
  url.onpaste = function () { setTimeout(function () { if (safeUrl(url.value)) get(); }, 0); };
  f.status.onchange = function () { $('#arEnd', root).hidden = f.status.value !== 'done'; };
  f.onsubmit = function (e) {
    e.preventDefault();
    var c = countChars(txt.value), st = f.status.value, end = f.end.value || today();
    if (!c.all) { toast('📰', 'Brak treści artykułu', 'Pobierz ją z linku albo wklej tekst.'); return; }
    var before = goalFrac(today()), per = a5Chars();
    var b = newBook({ kind: 'art', title: f.title.value.trim(), author: f.author.value.trim(), lang: f.lang.value, url: safeUrl(url.value), chars: c.all, solid: c.solid, per: per,
      pages: a5Round(c.all, per), status: 'reading', start: st === 'want' ? '' : st === 'done' ? end : today() });
    if (st === 'want') b.status = 'want';
    save(); closeSheet(); V.tab = 'shelf';
    if (st === 'done') { finishBook(b, end); celebrateFinish(b); goalToast(before, goalFrac(today())); }
    else { toast(st === 'want' ? '🔖' : '📰', st === 'want' ? 'Odłożony na później' : 'Na pulpicie!', esc(b.title) + ' · ' + fmt(c.all) + ' zn.'); afterChange(); render(); }
  };
}
