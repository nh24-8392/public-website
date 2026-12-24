/* Precipitation regime browser.
   Data: locations.js sets window.PRECIP_REGIMES = { map: {...}, locations: [...], ui: {...} }.
   ui (optional) replaces the words and the filter lists below, so that the same script serves
   the page of the installations and the page of the global survey.
   Markup: <div class="pr-browser" data-mode="featured|all" data-base="precipitation-regimes/"
                data-catalogue="precipitation-regimes/index.html" data-map="1" data-level="4"> fallback list </div>
   featured: the locations with written comments, one at a time (arrows, counter, keys, swipe, click to enlarge).
             data-group="sw" keeps the comments of one group (feat.group); data-tabs="1" adds a row of names.
   all:      every location, with filters, a clickable map, thumbnails and #loc=<id> links.
   data-map="1" puts the map above the card; data-map="only" shows the map alone, and a click on a marker
   opens the location in whichever browser of the page holds it. */
(function () {
  'use strict';
  var DATA = window.PRECIP_REGIMES;
  if (!DATA || !DATA.locations || !DATA.locations.length) return;
  var CAPTION = 'a, seasonal cycle of precipitation reconstructed for 1957 (blue) and 2019 (red), the two extreme years of the trend mode, ' +
    'from the annual-cycle modes, the trend mode and the trend × annual-cycle modes; dashed: annual-cycle modes only. ' +
    'b, change from 1957 to 2019 by reconstruction technique (lines), with the parts carried by the trend × annual-cycle modes (bars) ' +
    'and by the trend mode (dotted). c, annual mean and warm-half share of the reconstruction, year by year. ' +
    'd, map of the precipitation change in the three months in which the change at the location (circle) is largest: ' +
    'brown drier, green wetter; purple lines are borders between climate zones. ' +
    'e, change of sea-surface temperature (colour), sea-level pressure (contours) and 10 m wind (arrows) in the same months.';

  var UI = DATA.ui || {};
  function ui(key, fallback) { return UI[key] !== undefined ? UI[key] : fallback; }
  var NOUN = ui('noun', 'location'), NOUNS = ui('nouns', 'locations');
  CAPTION = ui('caption', CAPTION);
  var CATS = ui('cats', [['', 'any reason'], ['reversal', 'upside-down cycle'], ['timing', 'seasonal timing'], ['zone', 'climate zone change'], ['wetter', 'wetter'], ['drier', 'drier']]);
  var SHOW = ui('show', [['', 'all locations'], ['kg', 'climate zone changes'], ['boundary', 'near a zone border'], ['feat', 'with hand-written notes'], ['tech', 'Koopman and NLSA agree closely']]);
  var ORDER = ui('order', [['rank', 'largest change first'], ['tv', 'change of seasonal shape'], ['dann', 'change of annual amount'], ['lat', 'north to south'], ['country', 'country A to Z']]);
  // A "Show" choice keeps the locations that pass its test; any other value is the name of a true/false field.
  var TESTS = {
    kg: function (l) { return !!l.kgchg; },
    boundary: function (l) { return !!l.boundary; },
    feat: function (l) { return !!l.feat; },
    tech: function (l) { return l.tech === 'close'; }
  };
  var SORTS = {
    tv: function (a, b) { return b.tv - a.tv; },
    dann: function (a, b) { return Math.abs(b.dann) - Math.abs(a.dann); },
    wet: function (a, b) { return b.dann - a.dann; },
    dry: function (a, b) { return a.dann - b.dann; },
    lat: function (a, b) { return b.lat - a.lat; },
    country: function (a, b) { return (a.country + a.title).localeCompare(b.country + b.title); },
    name: function (a, b) { return nameOf(a).localeCompare(nameOf(b)); }
  };

  function el(tag, cls, text) {
    var e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text !== undefined && text !== null) e.textContent = text;
    return e;
  }
  function option(value, label) { var o = el('option', null, label); o.value = value; return o; }
  function nameOf(loc) { return loc.feat ? loc.feat.name : loc.title; }
  function headOf(loc) { return loc.feat ? loc.feat.headline : loc.head; }
  function shortOf(loc) { return (loc.feat && loc.feat.tab) || nameOf(loc).split(',')[0]; }

  function facts(list) {
    var dl = el('dl', 'pr-facts');
    list.forEach(function (f) { dl.appendChild(el('dt', null, f[0])); dl.appendChild(el('dd', null, f[1])); });
    return dl;
  }

  var BROWSERS = [];

  function Browser(root) {
    this.root = root;
    this.mode = root.getAttribute('data-mode') === 'all' ? 'all' : 'featured';
    this.base = root.getAttribute('data-base') || '';
    this.catalogue = root.getAttribute('data-catalogue') || '';
    this.level = parseInt(root.getAttribute('data-level'), 10) || 4;
    this.mapOnly = root.getAttribute('data-map') === 'only';
    this.wantMap = (this.mapOnly || root.getAttribute('data-map') === '1') && !!DATA.map;
    this.wantTabs = root.getAttribute('data-tabs') === '1';
    var group = root.getAttribute('data-group') || '';
    this.pool = this.mode === 'featured'
      ? DATA.locations.filter(function (l) { return !!l.feat && (!group || l.feat.group === group); }).sort(function (a, b) { return a.feat.order - b.feat.order; })
      : DATA.locations.slice();
    if (!this.pool.length || (this.mapOnly && !this.wantMap)) return;
    this.list = this.pool.slice();
    this.idx = 0;
    this.filters = { cat: '', region: '', show: '', order: 'rank' };
    BROWSERS.push(this);
    this.build();
    if (this.mapOnly) return;
    var fromHash = this.mode === 'all' ? this.readHash() : null;
    this.show(fromHash !== null ? fromHash : 0, 0, true);
  }

  Browser.prototype.build = function () {
    var self = this, root = this.root;
    while (root.firstChild) root.removeChild(root.firstChild);
    root.classList.add('is-live');
    if (this.mapOnly) { root.classList.add('is-map'); root.appendChild(this.buildMap()); return; }

    var bar = el('div', 'pr-bar');
    if (this.mode === 'all') bar.appendChild(this.buildFilters());
    else {
      // "12 installations": the number is counted from the data, so that the heading always agrees with the list below it,
      // also when a browser pairs an older copy of the page with newer data.
      var title = root.getAttribute('data-title') || ui('selectedTitle', 'Selected locations'), mt = /^\d+ (.+?)s?$/.exec(title);
      if (mt) title = this.list.length + ' ' + mt[1] + (this.list.length === 1 ? '' : 's');
      bar.appendChild(el('span', 'pr-bar-title', title));
    }
    this.count = el('span', 'pr-count');
    this.count.setAttribute('aria-live', 'polite');
    bar.appendChild(this.count);
    root.appendChild(bar);

    if (this.wantMap) root.appendChild(this.buildMap());
    if (this.wantTabs && this.mode === 'featured' && this.pool.length > 1) {
      this.tabs = el('div', 'pr-tabs'); this.tabEls = [];
      this.pool.forEach(function (loc, i) {
        var b = el('button', 'pr-tab', loc.feat.order + ' ' + shortOf(loc)); b.type = 'button'; b.title = nameOf(loc) + ': ' + headOf(loc);
        b.addEventListener('click', function () { self.show(i, 0); });
        self.tabs.appendChild(b); self.tabEls.push(b);
      });
      root.appendChild(this.tabs);
    }

    var frame = el('div', 'pr-frame');
    this.prev = el('button', 'pr-arrow pr-prev', '‹');
    this.prev.type = 'button'; this.prev.setAttribute('aria-label', 'Previous ' + NOUN);
    this.next = el('button', 'pr-arrow pr-next', '›');
    this.next.type = 'button'; this.next.setAttribute('aria-label', 'Next ' + NOUN);
    this.stage = el('div', 'pr-stage');
    frame.appendChild(this.prev); frame.appendChild(this.stage); frame.appendChild(this.next);
    root.appendChild(frame);
    this.prev.addEventListener('click', function () { self.step(-1); });
    this.next.addEventListener('click', function () { self.step(1); });

    if (this.mode === 'all') { this.thumbs = el('div', 'pr-thumbs'); root.appendChild(this.thumbs); this.renderThumbs(); }

    // Left and right arrow keys, when the focus is inside the browser (but not in a form control).
    root.addEventListener('keydown', function (ev) {
      if (ev.altKey || ev.ctrlKey || ev.metaKey) return;
      var t = ev.target.tagName;
      if (t === 'SELECT' || t === 'INPUT' || t === 'TEXTAREA') return;
      if (ev.key === 'ArrowLeft') { self.step(-1); ev.preventDefault(); }
      else if (ev.key === 'ArrowRight') { self.step(1); ev.preventDefault(); }
    });
    // Swipe.
    var x0 = null, y0 = null;
    this.stage.addEventListener('touchstart', function (ev) {
      if (ev.touches.length === 1) { x0 = ev.touches[0].clientX; y0 = ev.touches[0].clientY; } else { x0 = null; }
    }, { passive: true });
    this.stage.addEventListener('touchend', function (ev) {
      if (x0 === null) return;
      var dx = ev.changedTouches[0].clientX - x0, dy = ev.changedTouches[0].clientY - y0;
      x0 = null;
      if (Math.abs(dx) > 50 && Math.abs(dx) > 1.5 * Math.abs(dy)) self.step(dx < 0 ? 1 : -1);
    }, { passive: true });

    this.buildZoom();
    if (this.mode === 'all') {
      window.addEventListener('hashchange', function () { var i = self.readHash(); if (i !== null && i !== self.idx) self.show(i, 0, true); });
    }
  };

  Browser.prototype.buildFilters = function () {
    var self = this, box = el('div', 'pr-filters');
    function add(labelText, key, opts) {
      var lab = el('label', null, labelText + ' '), s = el('select');
      opts.forEach(function (o) { s.appendChild(option(o[0], o[1])); });
      s.addEventListener('change', function () { self.filters[key] = s.value; self.applyFilters(); });
      lab.appendChild(s); box.appendChild(lab);
    }
    var regions = [], seen = {};
    this.pool.forEach(function (l) { if (l.continent && !seen[l.continent]) { seen[l.continent] = 1; regions.push(l.continent); } });
    var wanted = ui('regions', null);
    if (wanted) regions = wanted.filter(function (r) { return seen[r]; }).concat(regions.filter(function (r) { return wanted.indexOf(r) < 0; }));
    else regions.sort();
    add(ui('catLabel', 'Selected for'), 'cat', CATS);
    add(ui('regionLabel', 'Region'), 'region', [['', 'all']].concat(regions.map(function (r) { return [r, r]; })));
    add('Show', 'show', SHOW);
    add('Order', 'order', ORDER);
    return box;
  };

  Browser.prototype.applyFilters = function () {
    var f = this.filters, current = this.list[this.idx];
    var list = this.pool.filter(function (l) {
      if (f.cat && l.cat !== f.cat) return false;
      if (f.region && l.continent !== f.region) return false;
      if (f.show && !(TESTS[f.show] ? TESTS[f.show](l) : !!l[f.show])) return false;
      return true;
    });
    if (SORTS[f.order]) list.sort(SORTS[f.order]);
    this.list = list;
    this.renderThumbs();
    var i = list.indexOf(current);
    this.show(i >= 0 ? i : 0, 0, true);
  };

  Browser.prototype.buildMap = function () {
    var self = this, m = DATA.map, wrap = el('div', 'pr-map'), img = el('img');
    img.src = this.base + m.src; img.alt = ui('mapAlt', 'World map of the change in the shape of the seasonal precipitation cycle, with the selected locations.');
    img.width = m.px[0]; img.height = m.px[1];
    if (m.src2x) {   // a picture twice as wide for sharp screens
      img.srcset = this.base + m.src + ' ' + m.px[0] + 'w, ' + this.base + m.src2x + ' ' + (2 * m.px[0]) + 'w';
      img.sizes = '(max-width: ' + (m.wide || 880) + 'px) 100vw, ' + (m.wide || 880) + 'px';
    }
    wrap.appendChild(img);
    if (m.wide) wrap.style.maxWidth = m.wide + 'px';
    this.dots = [];
    // One picture can hold several maps (panels), each with its own centre and extent; a marker gets a button in every panel that shows it.
    var panels = m.panels || [m];
    this.pool.forEach(function (loc) {
      panels.forEach(function (pn) {
        var half = pn.half || 180;
        var rel = ((loc.lon - pn.lon0 + 180) % 360 + 360) % 360 - 180;
        if (Math.abs(rel) > half || loc.lat < pn.lat_min || loc.lat > pn.lat_max) return;
        var x = pn.ax[0] + pn.ax[2] * (rel + half) / (2 * half);
        var y = pn.ax[1] + pn.ax[3] * (loc.lat - pn.lat_min) / (pn.lat_max - pn.lat_min);
        var b = el('button', 'pr-dot' + (pn.small ? ' pr-dot-small' : '')); b.type = 'button';
        b.style.left = (100 * x).toFixed(3) + '%'; b.style.top = (100 * (1 - y)).toFixed(3) + '%';
        b.title = nameOf(loc); b.setAttribute('aria-label', nameOf(loc) + ': ' + headOf(loc));
        b.addEventListener('click', function () {
          // Open the location here, or in the browser of the page that holds it (maps shown alone have no card).
          var target = null, i = -1;
          [self].concat(BROWSERS).some(function (br) {
            if (br.mapOnly) return false;
            var j = br.list.indexOf(loc);
            if (j >= 0) { target = br; i = j; }
            return j >= 0;
          });
          if (!target) return;
          target.show(i, 0);
          if (target === self) self.stage.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
          else target.root.scrollIntoView({ block: 'start', behavior: 'smooth' });
        });
        wrap.appendChild(b); self.dots.push([loc, b]);
      });
    });
    var box = document.createDocumentFragment();
    box.appendChild(wrap);
    var note = el('p', 'pr-mapnote', this.mode === 'featured'
      ? ui('mapNoteFeatured', 'Numbered circles are the locations discussed below. Click a circle to open it.')
      : ui('mapNoteAll', 'Click a marker to open that location. Grey shading: change in the shape of the seasonal cycle. Numbered circles have hand-written notes; every other location has an automatic note.'));
    if (m.wide) note.style.maxWidth = m.wide + 'px';
    box.appendChild(note);
    return box;
  };

  Browser.prototype.renderThumbs = function () {
    var self = this, box = this.thumbs;
    if (!box) return;
    while (box.firstChild) box.removeChild(box.firstChild);
    this.thumbEls = [];
    if (!this.list.length) { box.appendChild(el('p', 'pr-empty', 'No ' + NOUN + ' matches these filters.')); return; }
    this.list.forEach(function (loc, i) {
      var b = el('button', 'pr-thumb'); b.type = 'button';
      var img = el('img'); img.loading = 'lazy'; img.decoding = 'async'; img.alt = ''; img.width = 384; img.height = 331;
      img.src = self.base + 'thumb/' + loc.id + '.webp';
      b.appendChild(img); b.appendChild(el('b', null, nameOf(loc))); b.appendChild(el('span', null, headOf(loc)));
      b.addEventListener('click', function () { self.show(i, 0); self.stage.scrollIntoView({ block: 'start', behavior: 'smooth' }); });
      box.appendChild(b); self.thumbEls.push(b);
    });
  };

  Browser.prototype.card = function (loc, i) {
    var self = this, name = nameOf(loc), H = 'h' + this.level, Hs = 'h' + Math.min(this.level + 1, 6);
    var card = el('article', 'pr-card');
    var fig = el('figure', 'pr-fig'), img = el('img');
    img.src = this.base + 'fig/' + loc.id + '.webp'; img.width = 1440; img.height = 1124; img.decoding = 'async';
    img.alt = 'Five-panel figure for ' + name + ': reconstructed seasonal cycle of precipitation in 1957 and 2019, change by technique, year-by-year evolution, map of the regional precipitation change, and circulation change.';
    img.tabIndex = 0; img.setAttribute('role', 'button'); img.setAttribute('aria-label', 'Enlarge the figure for ' + name);
    img.addEventListener('click', function () { self.openZoom(); });
    img.addEventListener('keydown', function (ev) { if (ev.key === 'Enter' || ev.key === ' ') { ev.preventDefault(); self.openZoom(); } });
    fig.appendChild(img); fig.appendChild(el('figcaption', null, CAPTION + ' Click the figure to enlarge it.'));
    card.appendChild(fig);

    var side = el('div', 'pr-side');
    side.appendChild(el('p', 'pr-meta', [loc.feat && ui('showNumber', false) ? 'No. ' + loc.feat.order + ' on the map' : '', loc.coords, loc.near, loc.feat && ui('metaTitle', true) ? loc.title : ''].filter(Boolean).join(' · ')));
    side.appendChild(el(H, 'pr-title', name));
    side.appendChild(el('p', 'pr-headline', headOf(loc)));
    var chips = el('div', 'pr-chips');
    chips.appendChild(el('span', 'pr-chip pr-cat pr-cat-' + loc.cat, loc.catlab));
    (loc.chips || []).forEach(function (c) { chips.appendChild(el('span', 'pr-chip', c)); });
    chips.appendChild(el('span', 'pr-chip', loc.kgchg ? 'climate zone ' + loc.kg_e + ' → ' + loc.kg_l : loc.kgname_e + ' (' + loc.kg_e + ')'));
    if (loc.boundary) chips.appendChild(el('span', 'pr-chip', 'near a zone border'));
    if (loc.tech === 'close') chips.appendChild(el('span', 'pr-chip', 'Koopman and NLSA agree'));
    else if (loc.tech === 'differ') chips.appendChild(el('span', 'pr-chip pr-warn', 'Koopman and NLSA differ'));
    side.appendChild(chips);
    if (loc.feat) {
      side.appendChild(el(Hs, 'pr-sub', 'What changed')); side.appendChild(el('p', null, loc.feat.what));
      side.appendChild(el(Hs, 'pr-sub', 'Dynamical origin')); side.appendChild(el('p', null, loc.feat.origin));
      if (loc.feat.note) { side.appendChild(el(Hs, 'pr-sub', 'Keep in mind')); side.appendChild(el('p', null, loc.feat.note)); }
      var det = el('details', 'pr-numbers'); det.appendChild(el('summary', null, 'Numbers for this ' + NOUN)); det.appendChild(facts(loc.facts));
      side.appendChild(det);
    } else if (loc.auto) {
      side.appendChild(el(Hs, 'pr-sub', 'Dynamical origin'));
      side.appendChild(el('p', 'pr-auto-label', ui('autoLabel', 'Automatic note: written by a program from fixed rules applied to the same reconstruction, not yet checked by hand.')));
      side.appendChild(el('p', null, loc.auto));
      var det2 = el('details', 'pr-numbers'); det2.appendChild(el('summary', null, 'Numbers for this ' + NOUN)); det2.appendChild(facts(loc.facts));
      side.appendChild(det2);
    } else {
      side.appendChild(facts(loc.facts));
    }
    if (loc.caution) side.appendChild(el('p', 'pr-caution', loc.caution));
    var links = el('p', 'pr-links');
    if (this.catalogue) {
      var a = el('a', null, ui('catalogueLink', 'Open in the catalogue of all locations')); a.href = this.catalogue + '#loc=' + loc.id; links.appendChild(a);
      links.appendChild(document.createTextNode(' · '));
    }
    var a2 = el('a', null, 'Figure file'); a2.href = this.base + 'fig/' + loc.id + '.webp'; links.appendChild(a2);
    side.appendChild(links);
    card.appendChild(side);
    return card;
  };

  Browser.prototype.step = function (d) {
    var n = this.list.length;
    if (n < 2) return;
    this.show((this.idx + d + n) % n, d);
  };

  Browser.prototype.show = function (i, dir, quiet) {
    var n = this.list.length;
    while (this.stage.firstChild) this.stage.removeChild(this.stage.firstChild);
    this.prev.disabled = this.next.disabled = n < 2;
    if (!n) { this.count.textContent = '0 ' + NOUNS; this.stage.appendChild(el('p', 'pr-empty', 'No ' + NOUN + ' matches these filters.')); this.mark(null); return; }
    this.idx = Math.max(0, Math.min(i, n - 1));
    var loc = this.list[this.idx], card = this.card(loc, this.idx);
    if (dir) card.classList.add(dir > 0 ? 'from-right' : 'from-left');
    this.stage.appendChild(card);
    this.count.textContent = (this.idx + 1) + ' of ' + n;
    this.mark(loc);
    if (!quiet) { var me = this; BROWSERS.forEach(function (br) { if (br.mapOnly && br !== me) br.mark(loc); }); }
    if (this.mode === 'all' && !quiet && window.history && history.replaceState) history.replaceState(null, '', '#loc=' + loc.id);
    if (!this.zoom.hidden) this.fillZoom();
    // Fetch the neighbours' figures ahead of time.
    var self = this;
    [1, -1].forEach(function (d) { if (n > 1) { var p = new Image(); p.src = self.base + 'fig/' + self.list[(self.idx + d + n) % n].id + '.webp'; } });
  };

  Browser.prototype.mark = function (loc) {
    var list = this.list;
    if (this.dots) this.dots.forEach(function (d) {
      d[1].classList.toggle('is-current', d[0] === loc);
      d[1].classList.toggle('is-off', list.indexOf(d[0]) < 0);
    });
    if (this.thumbEls) { var idx = this.idx; this.thumbEls.forEach(function (b, j) { b.classList.toggle('is-current', !!loc && j === idx); }); }
    if (this.tabEls) { var cur = this.idx; this.tabEls.forEach(function (b, j) { b.classList.toggle('is-current', j === cur); b.setAttribute('aria-pressed', j === cur ? 'true' : 'false'); }); }
  };

  Browser.prototype.readHash = function () {
    var m = /loc=([A-Za-z0-9_-]+)/.exec(window.location.hash || '');
    if (!m) return null;
    for (var i = 0; i < this.list.length; i++) if (this.list[i].id === m[1]) return i;
    for (var j = 0; j < this.pool.length; j++) if (this.pool[j].id === m[1]) {   // filtered out: show everything again
      this.list = this.pool.slice(); this.renderThumbs(); return this.list.indexOf(this.pool[j]);
    }
    return null;
  };

  // The figure enlarged over the page.
  Browser.prototype.buildZoom = function () {
    var self = this, z = el('div', 'pr-zoom');
    z.hidden = true; z.setAttribute('role', 'dialog'); z.setAttribute('aria-modal', 'true'); z.setAttribute('aria-label', 'Enlarged figure');
    this.zoomClose = el('button', 'pr-zoom-close', '×'); this.zoomClose.type = 'button'; this.zoomClose.setAttribute('aria-label', 'Close');
    this.zoomImg = el('img'); this.zoomText = el('p');
    z.appendChild(this.zoomClose); z.appendChild(this.zoomImg); z.appendChild(this.zoomText);
    z.addEventListener('click', function () { self.closeZoom(); });
    document.addEventListener('keydown', function (ev) {
      if (z.hidden) return;
      if (ev.key === 'Escape') { self.closeZoom(); ev.preventDefault(); }
      else if (ev.key === 'ArrowLeft') { self.step(-1); ev.preventDefault(); ev.stopPropagation(); }
      else if (ev.key === 'ArrowRight') { self.step(1); ev.preventDefault(); ev.stopPropagation(); }
      else if (ev.key === 'Tab') { self.zoomClose.focus(); ev.preventDefault(); }
    }, true);
    document.body.appendChild(z);
    this.zoom = z;
  };
  Browser.prototype.fillZoom = function () {
    var loc = this.list[this.idx];
    this.zoomImg.src = this.base + 'fig/' + loc.id + '.webp'; this.zoomImg.alt = 'Figure for ' + nameOf(loc);
    this.zoomText.textContent = nameOf(loc) + ' (' + loc.coords + '). ' + headOf(loc) + '. ' + (this.idx + 1) + ' of ' + this.list.length + '; arrow keys change ' + NOUN + ', Esc closes.';
  };
  Browser.prototype.openZoom = function () {
    if (!this.list.length) return;
    this.fillZoom(); this.zoom.hidden = false; this.lastFocus = document.activeElement; this.zoomClose.focus();
  };
  Browser.prototype.closeZoom = function () {
    this.zoom.hidden = true;
    var img = this.stage.querySelector('.pr-fig img');
    if (img) img.focus({ preventScroll: true });
  };

  // A link of the form page.html#loc=<id> opens that location in the browser of the page that holds it
  // (pages with all locations handle the link themselves, see readHash).
  function openFromHash() {
    var m = /loc=([A-Za-z0-9_-]+)/.exec(window.location.hash || '');
    if (!m) return;
    BROWSERS.some(function (br) {
      if (br.mapOnly || br.mode !== 'featured') return false;
      for (var i = 0; i < br.list.length; i++) if (br.list[i].id === m[1]) {
        br.show(i, 0, true);
        window.setTimeout(function () { br.root.scrollIntoView({ block: 'start' }); }, 60);
        return true;
      }
      return false;
    });
  }
  function start() {
    var roots = document.querySelectorAll('.pr-browser');
    for (var i = 0; i < roots.length; i++) if (!roots[i].classList.contains('is-live')) new Browser(roots[i]);
    openFromHash();
    window.addEventListener('hashchange', openFromHash);
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start); else start();
})();

/* Figures that can be enlarged and zoomed: <figure class="pr-figure pr-zoomable"><img data-zoom="picture.webp"> ...
   A click (or Enter) opens the picture over the page. The wheel, a trackpad or touch pinch, the + and − buttons,
   the + and − keys or a double click zoom; dragging or the arrow keys move the picture; Fit or 0 fits it again;
   Esc, the cross or a click beside the picture closes. */
(function () {
  'use strict';
  var box, stage, pic, cap, bIn, bOut, bFit, bClose, scale = 1, fitS = 1, MAXS = 2, tx = 0, ty = 0, iw = 0, ih = 0,
      lastFocus = null, pts = {}, gesture = null, moved = 0;
  function el(tag, cls, text) { var e = document.createElement(tag); if (cls) e.className = cls; if (text) e.textContent = text; return e; }
  function button(label, text) { var b = el('button', null, text); b.type = 'button'; b.setAttribute('aria-label', label); b.title = label; return b; }
  function rect() { return stage.getBoundingClientRect(); }
  function clamp() {
    var r = rect(), w = iw * scale, h = ih * scale;
    tx = w <= r.width ? (r.width - w) / 2 : Math.min(0, Math.max(r.width - w, tx));
    ty = h <= r.height ? (r.height - h) / 2 : Math.min(0, Math.max(r.height - h, ty));
  }
  function apply() {
    clamp();
    pic.style.transform = 'translate(' + tx.toFixed(1) + 'px,' + ty.toFixed(1) + 'px) scale(' + scale.toFixed(4) + ')';
    bOut.disabled = scale <= fitS * 1.001; bFit.disabled = bOut.disabled; bIn.disabled = scale >= MAXS * 0.999;
    if (iw * scale > rect().width + 1 || ih * scale > rect().height + 1) stage.classList.add('is-zoomed'); else stage.classList.remove('is-zoomed');
  }
  function limits() { var r = rect(); fitS = Math.min(r.width / iw, r.height / ih, 1); MAXS = Math.max(1.5, fitS * 2); return r; }
  function fit() {   // the whole figure
    if (!iw || !rect().width) return;
    limits(); scale = fitS; apply();
  }
  function first() {   // on opening: as wide as the window (a tall figure starts at its top), never past its own size
    if (!iw || !rect().width) return;
    var r = limits(); scale = Math.max(fitS, Math.min(r.width / iw, 1)); tx = 0; ty = 0; apply();
  }
  function zoomAt(f, cx, cy) {
    var ns = Math.max(fitS, Math.min(MAXS, scale * f));
    tx = cx - (cx - tx) * ns / scale; ty = cy - (cy - ty) * ns / scale; scale = ns; apply();
  }
  function zoomMid(f) { var r = rect(); zoomAt(f, r.width / 2, r.height / 2); }
  function close() { box.hidden = true; document.documentElement.classList.remove('pr-zv-open'); pic.removeAttribute('src'); if (lastFocus) lastFocus.focus({ preventScroll: true }); }
  function open(src, alt, text) {
    if (!box) build();
    lastFocus = document.activeElement; iw = ih = 0;
    pic.alt = alt || ''; cap.textContent = text || '';
    box.hidden = false; document.documentElement.classList.add('pr-zv-open'); bClose.focus();
    pic.onload = function () { iw = pic.naturalWidth; ih = pic.naturalHeight; pic.style.width = iw + 'px'; pic.style.height = ih + 'px'; first(); };
    pic.src = src;
    if (pic.complete && pic.naturalWidth) pic.onload();
  }
  function build() {
    box = el('div', 'pr-zv'); box.hidden = true;
    box.setAttribute('role', 'dialog'); box.setAttribute('aria-modal', 'true'); box.setAttribute('aria-label', 'Enlarged figure');
    var bar = el('div', 'pr-zv-bar');
    bar.appendChild(el('span', null, 'Scroll, pinch or use + and − to zoom; drag to move; Esc or × closes.'));
    bOut = button('Zoom out', '−'); bIn = button('Zoom in', '+'); bFit = button('Show the whole figure', 'Whole figure'); bClose = button('Close', '×');
    [bOut, bIn, bFit, bClose].forEach(function (b) { bar.appendChild(b); });
    stage = el('div', 'pr-zv-stage'); pic = el('img'); pic.draggable = false; stage.appendChild(pic);
    cap = el('p', 'pr-zv-cap');
    box.appendChild(bar); box.appendChild(stage); box.appendChild(cap);
    bIn.addEventListener('click', function () { zoomMid(1.5); });
    bOut.addEventListener('click', function () { zoomMid(1 / 1.5); });
    bFit.addEventListener('click', fit);
    bClose.addEventListener('click', close);
    stage.addEventListener('wheel', function (ev) {
      ev.preventDefault();
      var r = rect(), k = ev.ctrlKey ? 0.01 : 0.0015, d = ev.deltaMode === 1 ? ev.deltaY * 16 : ev.deltaY;
      zoomAt(Math.exp(-d * k), ev.clientX - r.left, ev.clientY - r.top);
    }, { passive: false });
    stage.addEventListener('dblclick', function (ev) {
      var r = rect();
      if (scale > fitS * 1.3) fit(); else zoomAt(2.5, ev.clientX - r.left, ev.clientY - r.top);
    });
    // Drag with one pointer, pinch with two.
    function start() {
      var ids = Object.keys(pts);
      if (ids.length === 1) gesture = { kind: 'drag', x: pts[ids[0]].x, y: pts[ids[0]].y, tx: tx, ty: ty };
      else if (ids.length === 2) {
        var a = pts[ids[0]], b = pts[ids[1]];
        gesture = { kind: 'pinch', d: Math.hypot(a.x - b.x, a.y - b.y) || 1, s: scale };
      } else gesture = null;
    }
    stage.addEventListener('pointerdown', function (ev) {
      if (ev.button !== 0 && ev.pointerType === 'mouse') return;
      try { stage.setPointerCapture(ev.pointerId); } catch (e) { /* not an active pointer */ }
      pts[ev.pointerId] = { x: ev.clientX, y: ev.clientY };
      if (Object.keys(pts).length === 1) moved = 0;
      start(); stage.classList.add('is-dragging');
    });
    stage.addEventListener('pointermove', function (ev) {
      if (!pts[ev.pointerId] || !gesture) return;
      var p = pts[ev.pointerId]; moved += Math.abs(ev.clientX - p.x) + Math.abs(ev.clientY - p.y);
      p.x = ev.clientX; p.y = ev.clientY;
      var ids = Object.keys(pts), r = rect();
      if (gesture.kind === 'drag' && ids.length === 1) {
        tx = gesture.tx + p.x - gesture.x; ty = gesture.ty + p.y - gesture.y; apply();
      } else if (gesture.kind === 'pinch' && ids.length === 2) {
        var a = pts[ids[0]], b = pts[ids[1]], d = Math.hypot(a.x - b.x, a.y - b.y);
        zoomAt(gesture.s * d / gesture.d / scale, (a.x + b.x) / 2 - r.left, (a.y + b.y) / 2 - r.top);
      }
    });
    function end(ev) {
      if (!pts[ev.pointerId]) return;
      delete pts[ev.pointerId]; start();
      if (!Object.keys(pts).length) stage.classList.remove('is-dragging');
    }
    stage.addEventListener('pointerup', function (ev) {
      var still = moved < 6 && Object.keys(pts).length === 1;
      var x = ev.clientX, y = ev.clientY, pr = pic.getBoundingClientRect();
      end(ev);
      // A click beside the picture closes.
      if (still && ev.pointerType === 'mouse' && (x < pr.left || x > pr.right || y < pr.top || y > pr.bottom)) close();
    });
    stage.addEventListener('pointercancel', end);
    document.addEventListener('keydown', function (ev) {
      if (box.hidden) return;
      var k = ev.key, used = true;
      if (k === 'Escape') close();
      else if (k === '+' || k === '=') zoomMid(1.5);
      else if (k === '-' || k === '_') zoomMid(1 / 1.5);
      else if (k === '0') fit();
      else if (k === 'ArrowLeft') { tx += 80; apply(); }
      else if (k === 'ArrowRight') { tx -= 80; apply(); }
      else if (k === 'ArrowUp') { ty += 80; apply(); }
      else if (k === 'ArrowDown') { ty -= 80; apply(); }
      else if (k === 'Tab') {   // keep the focus on the buttons of the viewer
        var bs = [bOut, bIn, bFit, bClose].filter(function (b) { return !b.disabled; }), i = bs.indexOf(document.activeElement);
        bs[(i + (ev.shiftKey ? bs.length - 1 : 1)) % bs.length].focus();
      } else used = false;
      if (used) { ev.preventDefault(); ev.stopPropagation(); }
    }, true);
    window.addEventListener('resize', function () { if (box.hidden || !iw) return; var wasFit = scale <= fitS * 1.001; limits(); if (wasFit) fit(); else { scale = Math.max(fitS, Math.min(MAXS, scale)); apply(); } });
    document.body.appendChild(box);
  }
  function init() {
    var imgs = document.querySelectorAll('.pr-zoomable img');
    Array.prototype.forEach.call(imgs, function (img) {
      var fig = img.closest('figure'), fc = fig && fig.querySelector('figcaption');
      img.tabIndex = 0; img.setAttribute('role', 'button');
      img.setAttribute('aria-label', 'Enlarge and zoom: ' + (img.alt || 'figure')); img.title = 'Click to enlarge and zoom';
      function go() { open(img.getAttribute('data-zoom') || img.currentSrc || img.src, img.alt, fc ? fc.textContent : ''); }
      img.addEventListener('click', go);
      img.addEventListener('keydown', function (ev) { if (ev.key === 'Enter' || ev.key === ' ') { ev.preventDefault(); go(); } });
    });
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init); else init();
})();
