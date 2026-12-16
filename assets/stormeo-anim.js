/*!
 * STORMEO Anim — generická GSAP animační vrstva pro Bricks weby
 * https://github.com/koonda/stormeo-anim
 *
 * Marker třídy (přiřazuj v Bricks class pickeru):
 *   anim-up | anim-fade | anim-left | anim-right | anim-zoom   reveal daného elementu
 *   anim-stagger   na RODIČE — přímé děti se odkryjí kaskádou (děti nepotřebují třídy)
 *   anim-mask      na RODIČE — děti vyjedou zpod masky (overflow hidden dodá engine)
 *   anim-lines     na NADPIS — text vyjede po řádcích zpod ořezu (bez ručních <span>)
 *   anim-line      dokreslení linky (scaleX 0→1 zleva)
 *   anim-count     číselný counter (text "120+" se dopočítá od 0)
 *   anim-kenburns  obrázek (nebo jeho rámeček) — pomalé přiblížení s posunem po vstupu do okna
 *   anim-scrollzoom obrázek (nebo jeho rámeček) — měřítko podle průchodu oknem (data-dir="out" opačně)
 *   anim-marquee   na RODIČE seznamu — nekonečný vodorovný pás (data-speed v px/s, data-dir="right")
 *   anim-hover-dim na RODIČE seznamu/mřížky — hover/fokus jedné položky ztlumí ostatní (čisté CSS)
 *   Modifikátory: anim-fast | anim-slow | anim-d1 | anim-d2 | anim-d3
 *
 * Pohybové tokeny webu (CSS proměnné na :root, typicky z Core Frameworku; bez nich výchozí hodnoty):
 *   --anim-duration 1.5s | --anim-duration-fast 0.8s | --anim-duration-slow 2.2s
 *   --anim-ease (cubic-bezier(), klíčové slovo CSS nebo název GSAP easu; výchozí power2.out)
 *   --anim-stagger 0.1s | --anim-distance 36px (px nebo rem)
 *
 * Zásady:
 *   - skrývání POUZE přes gsap.set (JS mimo provoz = obsah normálně vidět) a jen průhledností
 *     (opacity, ne visibility) — obsah zůstává ve stromu přístupnosti; fokus z klávesnice
 *     na ještě skrytém prvku ho odhalí hned; po animaci se inline styly uklidí (clearProps)
 *   - ScrollTrigger.refresh() jen v klidu (ne při doteku a do 300 ms po scrollu) — programový
 *     scrollTo uprostřed setrvačnosti by ji na mobilu utnul
 *   - prefers-reduced-motion: žádné animace, žádné skrývání (marquee stojí v původním layoutu)
 *   - neviditelné elementy (zavřený akordeon, popup) se přeskakují a doanimují
 *     až po Bricks eventu — obsah nikdy nezůstane schovaný
 *   - Bricks AJAX (query filtry, stránkování, popupy) → re-scan nových uzlů
 *   - změna výšky stránky (líně načtené obrázky, webfonty…) → přepočet triggerů
 *   - starty triggerů mimo první viewport jsou clamp() → prvek u konce stránky se odkryje nejpozději
 *     na jejím dně; prvky v prvním viewportu bez clamp() → odkryjí se hned po načtení
 *   - LCP: hero H1 / LCP obrázek reveal markery nedostávají (řeší bespoke vrstva); kenburns
 *     a scrollzoom nic neskrývají, jen mění měřítko, takže LCP nezdrží
 *
 * Bespoke choreografie webu patří do {child-theme}/anim/custom.js (načítá plugin).
 */
(function () {
  'use strict';

  // pre-paint skrytí z <head> (anti-FOUC) — sundat, jakmile skrývání převezme gsap.set;
  // při chybějícím GSAP okamžitě, jinak by failsafe držel obsah schovaný 4 s
  function releasePrehide() {
    if (window.stormeoAnimFailsafe) clearTimeout(window.stormeoAnimFailsafe);
    document.documentElement.classList.remove('sa-prehide');
  }

  // ---- Interakce a klid scrollu (pro odložený refresh a iOS navigaci) ----
  var touching = false, interacted = false, lastScroll = 0;
  function now() { return Date.now(); }
  function on(ev, fn) { window.addEventListener(ev, fn, { passive: true }); }
  ['touchstart', 'wheel', 'keydown', 'mousedown'].forEach(function (ev) { on(ev, function () { interacted = true; }); });
  on('touchstart', function () { touching = true; });
  on('touchend', function () { touching = false; lastScroll = now(); });
  on('touchcancel', function () { touching = false; });
  on('scroll', function () { lastScroll = now(); });
  function idle() { return !touching && now() - lastScroll > 300; }

  // ---- iOS: nová navigace bez kotvy začíná nahoře ----
  // iOS Safari při načítání nové stránky krátce hlásí pageYOffset předchozí stránky; startovní
  // ScrollTrigger.refresh() si ho uloží a po přepočtu na něj stránku „vrátí“ → nová stránka se
  // otevřela v polovině. Jen pro novou navigaci (ne reload, ne Zpět), bez kotvy a dokud
  // uživatel nic neudělal.
  var navEntry = window.performance && performance.getEntriesByType ? performance.getEntriesByType('navigation')[0] : null;
  var isIOS = /iP(hone|ad|od)/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  if (isIOS && (!navEntry || navEntry.type === 'navigate') && !location.hash) {
    var toTop = function () {
      if (interacted || (window.pageYOffset || 0) < 1) return;
      var h = document.documentElement, sb = h.style.scrollBehavior;
      h.style.scrollBehavior = 'auto';
      window.scrollTo(0, 0);
      h.style.scrollBehavior = sb;
    };
    toTop();
    document.addEventListener('DOMContentLoaded', toTop);
    window.addEventListener('load', function () { toTop(); setTimeout(toTop, 80); });
  }

  if (!window.gsap || !window.ScrollTrigger) { releasePrehide(); return; }
  var gsap = window.gsap;
  var ST = window.ScrollTrigger;
  gsap.registerPlugin(ST);
  // Adresní řádek na mobilu mění výšku okna → refresh by uprostřed scrollu stránku posunul.
  // „load“ obsluhuje engine sám (odložený refresh níže).
  ST.config({ ignoreMobileResize: true, autoRefreshEvents: 'visibilitychange,DOMContentLoaded,resize' });

  var reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  var SEEN = 'saInit';
  // po animaci vrátit prvek CSS (hover, posuny a transformace z tříd zase fungují)
  var CLEAR = 'transform,translate,rotate,scale,opacity,visibility';

  // ---- Pohybové tokeny webu (CSS proměnné na :root) ----
  // Čtou se jednou při startu. Neplatná nebo chybějící hodnota = výchozí (dnešní) časování.
  var rootCS = getComputedStyle(document.documentElement);
  function tok(name) { return rootCS.getPropertyValue(name).trim(); }
  function timeTok(name, def) {
    var m = tok(name).match(/^(\d*\.?\d+)(ms|s)$/i);
    return m ? parseFloat(m[1]) / (m[2].toLowerCase() === 'ms' ? 1000 : 1) : def;
  }
  function lenTok(name, def) {
    var m = tok(name).match(/^(\d*\.?\d+)(px|rem)$/i);
    if (!m) return def;
    return parseFloat(m[1]) * (m[2].toLowerCase() === 'rem' ? (parseFloat(rootCS.fontSize) || 16) : 1);
  }
  // cubic-bezier() jako funkce pro GSAP (CSS zápis easingu funguje stejně v CSS efektech i v enginu)
  function bezier(x1, y1, x2, y2) {
    function f(t, a, b) { return (((1 - 3 * b + 3 * a) * t + (3 * b - 6 * a)) * t + 3 * a) * t; }
    return function (x) {
      if (x <= 0) return 0;
      if (x >= 1) return 1;
      var lo = 0, hi = 1, t = x;
      for (var i = 0; i < 30; i++) {
        var v = f(t, x1, x2);
        if (Math.abs(v - x) < 1e-6) break;
        if (v < x) lo = t; else hi = t;
        t = (lo + hi) / 2;
      }
      return f(t, y1, y2);
    };
  }
  var CSS_EASES = { linear: [0, 0, 1, 1], ease: [0.25, 0.1, 0.25, 1], 'ease-in': [0.42, 0, 1, 1], 'ease-out': [0, 0, 0.58, 1], 'ease-in-out': [0.42, 0, 0.58, 1] };
  function easeTok() {
    var v = tok('--anim-ease');
    if (!v) return null;
    var p = CSS_EASES[v.toLowerCase()], m = v.match(/^cubic-bezier\(([^)]*)\)$/i);
    if (m) p = m[1].split(',').map(function (n) { return n.trim() === '' ? NaN : Number(n); });
    if (p) {
      var ok = p.length === 4 && p.every(isFinite) && p[0] >= 0 && p[0] <= 1 && p[2] >= 0 && p[2] <= 1;
      return ok ? bezier(p[0], p[1], p[2], p[3]) : null;
    }
    return typeof gsap.parseEase(v) === 'function' ? v : null;
  }
  var EASE_TOKEN = easeTok();
  var EASE = EASE_TOKEN || 'power2.out';
  var EASE_MASK = EASE_TOKEN || 'power3.out'; // masky a řádky mají výchozí ostřejší dojezd
  var DUR = timeTok('--anim-duration', 1.5);
  var DUR_FAST = timeTok('--anim-duration-fast', 0.8);
  var DUR_SLOW = timeTok('--anim-duration-slow', 2.2);
  var STAGGER = timeTok('--anim-stagger', 0.1);
  var DIST = lenTok('--anim-distance', 36);

  // ---- Fokus z klávesnice na ještě skrytém prvku ho odhalí hned (přístupnost) ----
  var pending = new Map(); // prvek (nebo rodič stagger/mask/lines) → funkce okamžitého odhalení
  function waitFor(el, reveal) { pending.set(el, reveal); }
  function done(el) { pending.delete(el); }
  function revealNow(targets) {
    gsap.killTweensOf(targets);
    gsap.set(targets, { clearProps: CLEAR });
  }
  document.addEventListener('focusin', function (e) {
    for (var el = e.target; el && el !== document.documentElement; el = el.parentElement) {
      var fn = pending.get(el);
      if (fn) { pending.delete(el); fn(); }
    }
  });

  // Start triggeru. clamp() (GSAP 3.12+) ořízne start do rozsahu stránky → prvek u samého konce
  // stránky se odkryje nejpozději na jejím dně. Prvky, které jsou už při načtení nad spouštěcí
  // linkou (první viewport), ale clamp() dostat NESMÍ: jejich záporný start by se ořízl na 0
  // a ScrollTrigger by onEnter vyvolal až po prvním scrollu → obsah nad ohybem (hero perex,
  // CTA, H1 článku) zůstal skrytý (chyba 1.2.1). Měřit PŘED gsap.set (transformy posouvají box).
  function startAt(pos, el) {
    var scrollTop = window.pageYOffset || document.documentElement.scrollTop || 0;
    var top = el.getBoundingClientRect().top + scrollTop;
    return top < window.innerHeight * parseFloat(pos) / 100 ? 'top ' + pos : 'clamp(top ' + pos + ')';
  }

  // overflow hidden pro masky — jediné CSS, které engine přidává (ostatní CSS efektů vkládá plugin do <head>)
  var style = document.createElement('style');
  style.textContent = '.anim-mask{overflow:hidden}';
  document.head.appendChild(style);

  var PRESETS = {
    'anim-up':    { y: DIST, opacity: 0 },
    'anim-fade':  { opacity: 0 },
    'anim-left':  { x: -DIST * 4 / 3, opacity: 0 },
    'anim-right': { x: DIST * 4 / 3, opacity: 0 },
    'anim-zoom':  { scale: 0.94, opacity: 0 }
  };

  function $$(sel, root) { return Array.prototype.slice.call((root || document).querySelectorAll(sel)); }
  function visible(el) { return el.offsetParent !== null || getComputedStyle(el).position === 'fixed'; }
  function fresh(el) { return !el.dataset[SEEN] && visible(el); }
  function mark(el) { el.dataset[SEEN] = '1'; }
  function dur(el) {
    return el.classList.contains('anim-fast') ? DUR_FAST : el.classList.contains('anim-slow') ? DUR_SLOW : DUR;
  }
  function delay(el) {
    return el.classList.contains('anim-d1') ? 0.12 : el.classList.contains('anim-d2') ? 0.24 : el.classList.contains('anim-d3') ? 0.36 : 0;
  }
  // obrázky efektu: marker na <img> = ten obrázek, marker na rámečku = obrázky uvnitř
  function images(el) { return el.tagName === 'IMG' ? [el] : $$('img', el); }

  // ---- Líně načítané obrázky v marquee: klony a obsah mimo ořez by se jinak nenačetly ----
  // (nativní loading="lazy" i data-src/data-srcset lazy loaderů Bricks, LiteSpeed, WP Rocket)
  function eager(img) {
    if (img.getAttribute('loading') === 'lazy') img.setAttribute('loading', 'eager');
    ['sizes', 'srcset', 'src'].forEach(function (a) {
      var v = img.getAttribute('data-' + a) || img.getAttribute('data-lazy-' + a);
      if (v && img.getAttribute(a) !== v) img.setAttribute(a, v);
    });
    img.classList.remove('bricks-lazy-hidden');
  }

  // Marquee běží jen v okně (mimo něj stojí) a při prvním přiblížení dotáhne obrázky
  var mqIO = null;
  function watchMarquee(el) {
    if (!('IntersectionObserver' in window)) { $$('img', el).forEach(eager); return; }
    mqIO = mqIO || new IntersectionObserver(function (entries) {
      entries.forEach(function (e) {
        e.target.classList.toggle('sa-mq-off', !e.isIntersecting);
        if (e.isIntersecting) $$('img', e.target).forEach(eager);
      });
    }, { rootMargin: '200px 0px' });
    mqIO.observe(el);
  }

  // anim-marquee: položky + klony (aria-hidden, mimo Tab) v jednom řádku; posun o šířku jedné
  // sady přes CSS animaci vlastnosti translate (nesčítá se s transformacemi položek z CSS)
  function initMarquee(el) {
    var items = Array.prototype.slice.call(el.children);
    if (!items.length) return;
    var speed = parseFloat(el.getAttribute('data-speed')) || 50; // px za sekundu
    var sets = 0;
    function cloneSet() {
      var frag = document.createDocumentFragment();
      items.forEach(function (it) {
        var c = it.cloneNode(true);
        c.setAttribute('aria-hidden', 'true');
        c.classList.add('sa-mq-clone');
        [c].concat($$('*', c)).forEach(function (n) {
          n.removeAttribute('data-sa-init');
          if (n.matches('a[href], button, input, select, textarea, iframe, summary, [tabindex], [contenteditable]')) n.setAttribute('tabindex', '-1');
        });
        frag.appendChild(c);
      });
      el.appendChild(frag);
      sets++;
    }
    function layout() {
      var shift = el.children[items.length].offsetLeft - items[0].offsetLeft;
      if (shift <= 0) return; // skrytý nebo ještě neměřitelný — dopočítá ResizeObserver
      // klonů tolik, aby pás pokryl šířku okna i během posunu (strop proti nenačteným obrázkům)
      var need = Math.min(8, Math.max(1, Math.ceil(el.clientWidth / shift)));
      while (sets < need) cloneSet();
      el.style.setProperty('--sa-mq-shift', shift + 'px');
      el.style.setProperty('--sa-mq-dur', (shift / speed).toFixed(2) + 's');
    }
    el.classList.add('sa-mq');
    cloneSet();
    layout();
    if ('ResizeObserver' in window) {
      var ro = new ResizeObserver(function () { requestAnimationFrame(layout); });
      ro.observe(el);
      items.forEach(function (it) { ro.observe(it); });
    }
    watchMarquee(el);
  }

  // anim-lines: slova do ořezových <span> (nezlomitelná mezera drží předložku se slovem);
  // řádky se určí až při spuštění podle skutečného zalomení, po animaci se text vrátí do původní podoby
  var SPACE = /([ \t\n\r\f]+)/;
  var DECO = ['textDecorationLine', 'textDecorationStyle', 'textDecorationColor', 'textDecorationThickness', 'textUnderlineOffset'];
  // podtržení odkazu se do inline-block nepropíše → převzít dekoraci od nejbližšího předka, který ji má
  function decoration(node, el) {
    for (var n = node.parentNode; n; n = n === el ? null : n.parentNode) {
      var cs = getComputedStyle(n);
      if (cs.textDecorationLine && cs.textDecorationLine !== 'none') return cs;
    }
    return null;
  }
  function splitWords(el) {
    var inner = [], nodes = [];
    var walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT, null);
    while (walker.nextNode()) nodes.push(walker.currentNode);
    nodes.forEach(function (node) {
      if (!/\S/.test(node.nodeValue)) return;
      var deco = decoration(node, el);
      var frag = document.createDocumentFragment();
      node.nodeValue.split(SPACE).forEach(function (part) {
        if (!part) return;
        if (SPACE.test(part)) { frag.appendChild(document.createTextNode(part)); return; }
        var w = document.createElement('span'), wi = document.createElement('span');
        w.className = 'sa-w';
        wi.className = 'sa-wi';
        wi.textContent = part;
        if (deco) DECO.forEach(function (p) { wi.style[p] = deco[p]; });
        w.appendChild(wi);
        frag.appendChild(w);
        inner.push(wi);
      });
      node.parentNode.replaceChild(frag, node);
    });
    return inner;
  }
  function unsplit(el) {
    $$('.sa-w', el).forEach(function (w) { w.parentNode.replaceChild(document.createTextNode(w.textContent), w); });
    el.normalize();
  }
  function lineIndexes(inner) {
    var line = -1, prev = null;
    return inner.map(function (wi) {
      var r = wi.parentNode.getBoundingClientRect();
      if (!prev || r.left < prev.left - 1 || r.top - prev.top > prev.height / 2) line++;
      prev = r;
      return line;
    });
  }

  function initScope(root) {
    root = root || document;

    // ---- anim-marquee: první, aby klony prošly ostatními markery jako nové prvky ----
    $$('.anim-marquee', root).filter(fresh).forEach(function (el) {
      mark(el);
      if (!reduced) initMarquee(el);
    });

    // ---- single reveals (batch + stagger dle blízkosti) ----
    Object.keys(PRESETS).forEach(function (name) {
      var els = $$('.' + name, root).filter(fresh);
      if (!els.length) return;
      els.forEach(mark);
      if (reduced) return;
      // skupiny podle startu (první viewport bez clamp, zbytek s clamp) - změřit před gsap.set
      var groups = {};
      els.forEach(function (el) { var s = startAt('88%', el); (groups[s] = groups[s] || []).push(el); });
      gsap.set(els, PRESETS[name]);
      els.forEach(function (el) { waitFor(el, function () { revealNow(el); }); });
      Object.keys(groups).forEach(function (start) {
        ST.batch(groups[start], {
          start: start,
          once: true,
          onEnter: function (batch) {
            batch.forEach(function (el, i) {
              done(el);
              gsap.to(el, { x: 0, y: 0, scale: 1, opacity: 1, duration: dur(el), delay: i * STAGGER * 1.2 + delay(el), ease: EASE, overwrite: true, clearProps: CLEAR });
            });
          }
        });
      });
    });

    // ---- anim-stagger: kaskáda přímých dětí ----
    $$('.anim-stagger', root).filter(fresh).forEach(function (parent) {
      mark(parent);
      var kids = Array.prototype.slice.call(parent.children);
      if (!kids.length || reduced) return;
      var staggerStart = startAt('88%', parent);
      gsap.set(kids, { y: DIST * 7 / 9, opacity: 0 });
      waitFor(parent, function () { revealNow(kids); });
      ST.create({
        trigger: parent,
        start: staggerStart,
        once: true,
        onEnter: function () {
          done(parent);
          gsap.to(kids, { y: 0, opacity: 1, duration: dur(parent), delay: delay(parent), stagger: STAGGER, ease: EASE, overwrite: true, clearProps: CLEAR });
        }
      });
    });

    // ---- anim-mask: děti vyjedou zpod masky ----
    $$('.anim-mask', root).filter(fresh).forEach(function (parent) {
      mark(parent);
      var kids = Array.prototype.slice.call(parent.children);
      if (!kids.length || reduced) return;
      var maskStart = startAt('87%', parent);
      gsap.set(kids, { yPercent: 115 });
      waitFor(parent, function () { revealNow(kids); });
      ST.create({
        trigger: parent,
        start: maskStart,
        once: true,
        onEnter: function () {
          done(parent);
          gsap.to(kids, { yPercent: 0, duration: dur(parent), delay: delay(parent), stagger: STAGGER * 0.8, ease: EASE_MASK, overwrite: true, clearProps: CLEAR });
        }
      });
    });

    // ---- anim-lines: nadpis vyjede po řádcích zpod ořezu ----
    $$('.anim-lines', root).filter(fresh).forEach(function (el) {
      mark(el);
      if (reduced) return;
      var linesStart = startAt('87%', el);
      var inner = splitWords(el);
      if (!inner.length) return;
      gsap.set(inner, { yPercent: 150 });
      waitFor(el, function () { gsap.killTweensOf(inner); unsplit(el); });
      ST.create({
        trigger: el,
        start: linesStart,
        once: true,
        onEnter: function () {
          done(el);
          var lines = lineIndexes(inner);
          gsap.to(inner, {
            yPercent: 0, duration: dur(el), ease: EASE_MASK, overwrite: true,
            delay: function (i) { return delay(el) + lines[i] * STAGGER * 0.8; },
            onComplete: function () { unsplit(el); }
          });
        }
      });
    });

    // ---- anim-line: dokreslení zleva ----
    $$('.anim-line', root).filter(fresh).forEach(function (el) {
      mark(el);
      if (reduced) return;
      var lineStart = startAt('88%', el);
      gsap.set(el, { scaleX: 0, transformOrigin: '0 50%' });
      ST.create({
        trigger: el,
        start: lineStart,
        once: true,
        onEnter: function () {
          gsap.to(el, { scaleX: 1, duration: dur(el), delay: delay(el), ease: EASE, overwrite: true, clearProps: 'transform,scale,transformOrigin' });
        }
      });
    });

    // ---- anim-count: dopočítání čísla (respektuje prefix/suffix, mezery) ----
    $$('.anim-count', root).filter(fresh).forEach(function (el) {
      mark(el);
      if (reduced) return;
      var m = el.textContent.trim().match(/^([^\d]*)([\d\s ]+)(.*)$/);
      if (!m) return;
      var target = parseInt(m[2].replace(/[\s ]/g, ''), 10);
      if (isNaN(target)) return;
      var prefix = m[1] || '', suffix = m[3] || '';
      var obj = { v: 0 };
      ST.create({
        trigger: el,
        start: startAt('85%', el),
        once: true,
        onEnter: function () {
          gsap.to(obj, {
            v: target, duration: DUR_SLOW, delay: delay(el), ease: EASE,
            onUpdate: function () { el.textContent = prefix + Math.round(obj.v) + suffix; }
          });
        }
      });
    });

    // ---- anim-kenburns: pomalé přiblížení s posunem, jednou po vstupu do okna (CSS animace) ----
    // Nic neskrývá (začíná na měřítku 1) → obrázek se vykreslí hned a LCP nezdrží.
    $$('.anim-kenburns', root).filter(fresh).forEach(function (el) {
      mark(el);
      var imgs = images(el);
      if (reduced || !imgs.length) return;
      var secs = el.classList.contains('anim-fast') ? 8 : el.classList.contains('anim-slow') ? 12 : 10;
      ST.create({
        trigger: el,
        start: startAt('88%', el),
        once: true,
        onEnter: function () {
          imgs.forEach(function (img) {
            img.style.setProperty('--sa-kb-dur', secs + 's');
            img.style.setProperty('--sa-kb-delay', delay(el) + 's');
            img.classList.add('sa-kb');
          });
        }
      });
    });

    // ---- anim-scrollzoom: měřítko podle průchodu rámečku oknem (1,15 → 1; data-dir="out" 1 → 1,15) ----
    $$('.anim-scrollzoom', root).filter(fresh).forEach(function (el) {
      mark(el);
      var imgs = images(el);
      if (reduced || !imgs.length) return;
      // trigger = nezvětšovaný rámeček (u markeru na <img> jeho rodič), ať měření neovlivní měřítko
      var frame = el.tagName === 'IMG' && el.parentElement ? el.parentElement : el;
      var out = el.getAttribute('data-dir') === 'out';
      var from = out ? 1 : 1.15, to = out ? 1.15 : 1;
      function apply(p) {
        var s = (from + (to - from) * p).toFixed(4);
        imgs.forEach(function (img) { img.style.scale = s; });
      }
      var st = ST.create({
        trigger: frame,
        start: 'top bottom',
        end: 'bottom top',
        onUpdate: function (self) { apply(self.progress); },
        onRefresh: function (self) { apply(self.progress); }
      });
      apply(st.progress);
    });
  }

  // ---- Refresh jen v klidu ----
  // ScrollTrigger.refresh() změří triggery přes scrollTo(0, 0) a vrátí uloženou pozici scrollTo-m.
  // Uprostřed setrvačnosti ji to na mobilu tvrdě utne → refresh čeká, až uživatel nedrží prst
  // a 300 ms nescrolloval. Když už nečeká žádný trigger (once se po spuštění zabijí), není co přepočítat.
  var lastHeight = document.documentElement.scrollHeight;
  var refreshTimer = null, idleTimer = null;
  function safeRefresh() {
    clearTimeout(idleTimer);
    if (!ST.getAll().length) { lastHeight = document.documentElement.scrollHeight; return; }
    if (!idle()) { idleTimer = setTimeout(safeRefresh, 200); return; }
    ST.refresh();
    lastHeight = document.documentElement.scrollHeight;
  }

  function rescan() {
    requestAnimationFrame(function () {
      initScope(document);
      safeRefresh();
    });
  }

  initScope(document);
  releasePrehide();

  // Bricks AJAX a interaktivní obsah — nové/odkryté uzly doanimovat, nikdy nenechat schované
  [
    'bricks/ajax/query_result/displayed',
    'bricks/ajax/pagination/completed',
    'bricks/ajax/nodes_added',
    'bricks/ajax/popup/loaded',
    'bricks/popup/open',
    'bricks/accordion/open',
    'bricks/tabs/changed'
  ].forEach(function (ev) { document.addEventListener(ev, rescan); });

  // ---- Přepočet triggerů při změně výšky stránky ----
  // ScrollTrigger si pozice spočítá při initu. Když se pak stránka zkrátí/prodlouží
  // (líně načtený obrázek bez rozměrů, webfont, rozbalený obsah), starty zůstanou na
  // starých místech — prvek u konce stránky by se nikdy neodkryl. Proto sledujeme výšku
  // dokumentu a při skutečné změně (≥ 2 px) přepočítáme, s debounce a bez smyčky
  // (výška se zapisuje až PO refreshi, takže změna způsobená samotným refreshem
  // — např. pin spacery z custom.js — vyvolá nanejvýš jeden další přepočet).
  function refreshIfResized() {
    clearTimeout(refreshTimer);
    refreshTimer = setTimeout(function () {
      if (Math.abs(document.documentElement.scrollHeight - lastHeight) >= 2) safeRefresh();
    }, 150);
  }

  if (!reduced) {
    if ('ResizeObserver' in window) {
      new ResizeObserver(refreshIfResized).observe(document.body);
    }
    // načtení obrázku (load nebublá → capture fáze) — pojistka pro prohlížeče bez ResizeObserveru
    document.addEventListener('load', function (e) {
      if (e.target && e.target.tagName === 'IMG') refreshIfResized();
    }, true);
    if (document.fonts && document.fonts.ready) document.fonts.ready.then(refreshIfResized);
  }

  window.addEventListener('load', safeRefresh);
})();
