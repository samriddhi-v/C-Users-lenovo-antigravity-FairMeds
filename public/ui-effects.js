/* FairMeds Plain Vanilla UI Effects (no libraries, zero layout changes) */
(function () {
  'use strict';

  if (window.__fairMedsUiEffectsInit) return;
  window.__fairMedsUiEffectsInit = true;

  var SVG_NS = 'http://www.w3.org/2000/svg';
  var REDUCED_MQ = window.matchMedia
    ? window.matchMedia('(prefers-reduced-motion: reduce)')
    : null;

  function prefersReducedMotion() {
    if (REDUCED_MQ && REDUCED_MQ.matches) return true;
    return (
      document.documentElement.classList.contains('motion-reduce') ||
      (document.body && document.body.classList.contains('motion-reduce'))
    );
  }

  function svgEl(tag, attrs, parent) {
    var el = document.createElementNS(SVG_NS, tag);
    if (attrs) {
      for (var k in attrs) {
        if (Object.prototype.hasOwnProperty.call(attrs, k)) {
          el.setAttribute(k, String(attrs[k]));
        }
      }
    }
    if (parent) parent.appendChild(el);
    return el;
  }

  /* ------------------------------------------------------------------------
   * 24. Dark mode meta-color sync (works alongside existing ThemeSwitcher)
   * ------------------------------------------------------------------------ */
  function syncThemeColorMeta() {
    var root = document.documentElement;
    var isDark =
      root.getAttribute('data-theme') === 'dark' ||
      root.classList.contains('dark');
    var meta = document.querySelector('meta[name="theme-color"]');
    if (meta) {
      meta.setAttribute('content', isDark ? '#071318' : '#ede9de');
    }
  }

  function initThemeSync() {
    syncThemeColorMeta();
    if (!window.MutationObserver) return;
    var obs = new MutationObserver(syncThemeColorMeta);
    obs.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ['data-theme', 'class'],
    });
  }

  /* ------------------------------------------------------------------------
   * 27. Toast notifications (window.FairMedsToast)
   * ------------------------------------------------------------------------ */
  var toastContainer = null;

  function ensureToastContainer() {
    if (toastContainer && document.body.contains(toastContainer)) {
      return toastContainer;
    }
    toastContainer = document.getElementById('fm-toast-container');
    if (!toastContainer) {
      toastContainer = document.createElement('div');
      toastContainer.id = 'fm-toast-container';
      toastContainer.setAttribute('aria-live', 'polite');
      toastContainer.setAttribute('aria-atomic', 'true');
      document.body.appendChild(toastContainer);
    }
    return toastContainer;
  }

  function showToast(message, variant, durationMs) {
    if (!message || !document.body) return null;
    var container = ensureToastContainer();
    var toast = document.createElement('div');
    toast.className = 'fm-toast' + (variant ? ' fm-toast-' + variant : '');
    toast.setAttribute('role', variant === 'error' ? 'alert' : 'status');

    var dot = document.createElement('span');
    dot.className = 'fm-toast-dot';
    dot.setAttribute('aria-hidden', 'true');

    var text = document.createElement('span');
    text.className = 'fm-toast-text';
    text.textContent = String(message);

    toast.appendChild(dot);
    toast.appendChild(text);

    // Cap visible toasts cleanly
    while (container.children.length >= 3) {
      container.removeChild(container.firstChild);
    }
    container.appendChild(toast);

    requestAnimationFrame(function () {
      toast.classList.add('is-visible');
    });

    var dismissed = false;
    function dismiss() {
      if (dismissed) return;
      dismissed = true;
      toast.classList.remove('is-visible');
      toast.classList.add('is-leaving');
      window.setTimeout(function () {
        if (toast.parentNode) toast.parentNode.removeChild(toast);
      }, 260);
    }

    toast.addEventListener('click', dismiss);
    window.setTimeout(dismiss, durationMs || 3400);
    return toast;
  }

  /* ------------------------------------------------------------------------
   * 2. Scroll progress bar (fixed 3px gradient using transform: scaleX)
   * 3. Back to top button (appears after scrolling 420px)
   * ------------------------------------------------------------------------ */
  var scrollRevealCheck = null;

  function initScrollChrome() {
    var progress = document.getElementById('fm-scroll-progress');
    if (!progress) {
      progress = document.createElement('div');
      progress.id = 'fm-scroll-progress';
      progress.setAttribute('aria-hidden', 'true');
      document.body.appendChild(progress);
    }

    var backBtn = document.getElementById('fm-back-to-top');
    if (!backBtn) {
      backBtn = document.createElement('button');
      backBtn.id = 'fm-back-to-top';
      backBtn.type = 'button';
      backBtn.setAttribute('aria-label', 'Back to top');
      backBtn.setAttribute('title', 'Back to top');
      var arrow = svgEl(
        'svg',
        {
          width: 18,
          height: 18,
          viewBox: '0 0 24 24',
          fill: 'none',
          stroke: 'currentColor',
          'stroke-width': 2.2,
          'stroke-linecap': 'round',
          'stroke-linejoin': 'round',
          'aria-hidden': 'true',
        },
        backBtn
      );
      svgEl('path', { d: 'M12 19V5' }, arrow);
      svgEl('path', { d: 'm5 12 7-7 7 7' }, arrow);
      document.body.appendChild(backBtn);
    }

    backBtn.addEventListener('click', function () {
      window.scrollTo({
        top: 0,
        behavior: prefersReducedMotion() ? 'auto' : 'smooth',
      });
    });

    var ticking = false;
    function updateScrollUI() {
      ticking = false;
      var scrollTop =
        window.scrollY ||
        window.pageYOffset ||
        document.documentElement.scrollTop ||
        0;
      var docHeight =
        Math.max(
          document.documentElement.scrollHeight,
          document.body ? document.body.scrollHeight : 0
        ) - window.innerHeight;
      var ratio = docHeight > 0 ? Math.min(1, Math.max(0, scrollTop / docHeight)) : 0;
      progress.style.transform = 'scaleX(' + ratio.toFixed(4) + ')';
      backBtn.classList.toggle('is-visible', scrollTop > 420);
    }

    function schedule() {
      if (!ticking) {
        ticking = true;
        requestAnimationFrame(updateScrollUI);
      }
      if (scrollRevealCheck) scrollRevealCheck();
    }

    window.addEventListener('scroll', schedule, { passive: true });
    window.addEventListener('resize', schedule, { passive: true });
    updateScrollUI();
  }

  /* ------------------------------------------------------------------------
   * 1. Scroll reveal (IntersectionObserver, once per element)
   *    Also safely tags stat icons (#11), floating icons (#16),
   *    and dashed SVG connectors (#19) without changing content or layout.
   * ------------------------------------------------------------------------ */
  var REVEAL_SELECTOR =
    '.fm-card, .fm-card-tinted, [data-fm-reveal], main section > article';
  var EXCLUDED_CONTAINER =
    '[role="dialog"], [role="menu"], [role="listbox"], [aria-modal="true"], header, nav, aside, .fixed, .fm-modal-in, .fm-dropdown-in';

  var revealObserver = null;

  function revealNow(el) {
    if (!el || el.dataset.fmRevealed === 'true') return;
    el.dataset.fmRevealed = 'true';
    el.classList.add('is-revealed');
    if (revealObserver) revealObserver.unobserve(el);
  }

  function isExcludedFromReveal(el) {
    if (!el || el.nodeType !== 1) return true;
    if (el.closest(EXCLUDED_CONTAINER)) return true;
    var cs = window.getComputedStyle(el);
    if (cs.position === 'fixed' || cs.position === 'sticky') return true;
    return false;
  }

  function decorateDecorativeElements(root) {
    var scope = root && root.querySelectorAll ? root : document;

    // #19 Flowing dashed SVG connector lines
    var dashed = scope.querySelectorAll(
      'svg path[stroke-dasharray], svg line[stroke-dasharray], svg polyline[stroke-dasharray]'
    );
    for (var d = 0; d < dashed.length; d++) {
      dashed[d].classList.add('fm-dash-flow');
    }

    // #11 Stat icon hover + #16 subtle floating icons (only non-interactive icon badges)
    var cards = scope.querySelectorAll('.fm-card, .fm-card-tinted');
    var floatIndex = 0;
    for (var c = 0; c < cards.length; c++) {
      var card = cards[c];
      if (card.closest('[role="dialog"], [role="menu"], header, nav')) continue;
      var badges = card.querySelectorAll('div, span');
      for (var b = 0; b < badges.length; b++) {
        var box = badges[b];
        if (box.dataset.fmIconTagged === 'true') continue;
        if (box.closest('button, a, input, select, label, table, [role="button"]')) {
          continue;
        }
        var svg = box.querySelector(':scope > svg.lucide');
        if (!svg) continue;
        var rect = box.getBoundingClientRect();
        // Compact square icon tile (typical stat/feature icon badge)
        if (
          rect.width >= 26 &&
          rect.width <= 60 &&
          rect.height >= 26 &&
          rect.height <= 60 &&
          Math.abs(rect.width - rect.height) <= 10 &&
          box.textContent.trim() === ''
        ) {
          box.dataset.fmIconTagged = 'true';
          box.classList.add('fm-stat-icon');
          if (floatIndex < 16 && !card.closest('main table')) {
            svg.classList.add('fm-float-icon');
            svg.style.setProperty(
              '--fm-float-delay',
              ((floatIndex % 6) * 0.45).toFixed(2) + 's'
            );
            floatIndex++;
          }
        }
      }
    }

    // #15 Gentle breathing glow on compact status badges (not buttons or counts)
    var statusBadges = scope.querySelectorAll('[data-fm-badge], main span.rounded-full');
    for (var s = 0; s < statusBadges.length; s++) {
      var badge = statusBadges[s];
      if (badge.dataset.fmBadgeTagged === 'true') continue;
      if (badge.closest('button, a, [role="dialog"]')) continue;
      var brect = badge.getBoundingClientRect();
      if (brect.width >= 36 && brect.width <= 190 && brect.height >= 16 && brect.height <= 30) {
        var txt = badge.textContent.trim();
        if (txt.length >= 2 && txt.length <= 24) {
          badge.dataset.fmBadgeTagged = 'true';
          badge.classList.add('fm-badge-breathe');
        }
      }
    }
  }

  function scanRevealElements() {
    var nodes = document.querySelectorAll(REVEAL_SELECTOR);
    var vh = window.innerHeight || 800;

    for (var i = 0; i < nodes.length; i++) {
      var el = nodes[i];
      if (el.dataset.fmRevealed === 'true') continue;
      if (isExcludedFromReveal(el)) {
        el.dataset.fmRevealed = 'true';
        el.classList.add('is-revealed');
        continue;
      }

      if (prefersReducedMotion() || !revealObserver) {
        revealNow(el);
        continue;
      }

      var rect = el.getBoundingClientRect();
      // Reveal above-the-fold or already-passed cards immediately so content is never blank
      if (rect.top < vh * 0.96 || rect.bottom < 0 || rect.height === 0) {
        el.classList.add('fm-reveal');
        revealNow(el);
        continue;
      }

      if (!el.classList.contains('fm-reveal')) {
        el.classList.add('fm-reveal');
        revealObserver.observe(el);
      }
    }

    decorateDecorativeElements(document);
  }

  function initScrollReveal() {
    if ('IntersectionObserver' in window) {
      revealObserver = new IntersectionObserver(
        function (entries) {
          for (var i = 0; i < entries.length; i++) {
            var entry = entries[i];
            if (entry.isIntersecting || entry.boundingClientRect.top < 0) {
              revealNow(entry.target);
            }
          }
        },
        {
          threshold: 0.12,
          rootMargin: '0px 0px -35px 0px',
        }
      );
    }

    scanRevealElements();

    // Observe SPA route/content mounts cleanly
    var pending = false;
    function scheduleScan() {
      if (pending) return;
      pending = true;
      requestAnimationFrame(function () {
        pending = false;
        scanRevealElements();
      });
    }

    if (window.MutationObserver && document.body) {
      var mo = new MutationObserver(function (mutations) {
        for (var i = 0; i < mutations.length; i++) {
          if (mutations[i].addedNodes && mutations[i].addedNodes.length > 0) {
            scheduleScan();
            return;
          }
        }
      });
      mo.observe(document.body, { childList: true, subtree: true });
    }

    // Safety net: piggyback on the single scroll listener to reveal anything near/above viewport
    var scrollTimer = null;
    scrollRevealCheck = function () {
      if (scrollTimer) return;
      scrollTimer = window.setTimeout(function () {
        scrollTimer = null;
        var vh = window.innerHeight || 800;
        var hidden = document.querySelectorAll('.fm-reveal:not(.is-revealed)');
        for (var i = 0; i < hidden.length; i++) {
          var r = hidden[i].getBoundingClientRect();
          if (r.top < vh * 0.98) {
            revealNow(hidden[i]);
          }
        }
      }, 120);
    };
  }

  /* ------------------------------------------------------------------------
   * 4. Smooth scroll to searched table row & highlight for ~2 seconds
   * ------------------------------------------------------------------------ */
  var rowHighlightTimer = null;
  var activeHighlightedRow = null;

  function highlightTableRow(query) {
    var q = String(query || '').trim().toLowerCase();
    if (q.length < 2) return null;

    var rows = document.querySelectorAll('table tbody tr');
    var matched = null;
    for (var i = 0; i < rows.length; i++) {
      var row = rows[i];
      if (row.offsetParent === null) continue;
      if ((row.textContent || '').toLowerCase().indexOf(q) !== -1) {
        matched = row;
        break;
      }
    }
    if (!matched) return null;

    if (activeHighlightedRow && activeHighlightedRow !== matched) {
      activeHighlightedRow.classList.remove('fm-row-highlight');
    }
    if (rowHighlightTimer) {
      window.clearTimeout(rowHighlightTimer);
    }

    matched.scrollIntoView({
      behavior: prefersReducedMotion() ? 'auto' : 'smooth',
      block: 'center',
    });

    // Restart CSS highlight animation cleanly
    matched.classList.remove('fm-row-highlight');
    void matched.offsetWidth;
    matched.classList.add('fm-row-highlight');
    activeHighlightedRow = matched;

    rowHighlightTimer = window.setTimeout(function () {
      if (matched) matched.classList.remove('fm-row-highlight');
      if (activeHighlightedRow === matched) activeHighlightedRow = null;
    }, 2050);

    return matched;
  }

  function initTableRowSearchHighlight() {
    var debounce = null;
    document.addEventListener(
      'input',
      function (ev) {
        var target = ev.target;
        if (!target || target.tagName !== 'INPUT') return;
        var type = (target.getAttribute('type') || '').toLowerCase();
        var placeholder = (target.getAttribute('placeholder') || '').toLowerCase();
        var label = (target.getAttribute('aria-label') || '').toLowerCase();
        var isSearch =
          type === 'search' ||
          placeholder.indexOf('search') !== -1 ||
          label.indexOf('search') !== -1 ||
          placeholder.indexOf('खोज') !== -1;
        if (!isSearch) return;
        if (!document.querySelector('table tbody tr')) return;

        var val = target.value;
        if (debounce) window.clearTimeout(debounce);
        debounce = window.setTimeout(function () {
          highlightTableRow(val);
        }, 220);
      },
      true
    );
  }

  /* ------------------------------------------------------------------------
   * 7. Cursor spotlight inside cards and modals
   * ------------------------------------------------------------------------ */
  var SPOT_SELECTOR = '.fm-card, .fm-card-tinted, [role="dialog"]';
  var lastSpotEl = null;

  function initCursorSpotlight() {
    document.addEventListener(
      'pointermove',
      function (ev) {
        if (prefersReducedMotion()) return;
        var target = ev.target && ev.target.closest ? ev.target.closest(SPOT_SELECTOR) : null;
        if (lastSpotEl && lastSpotEl !== target) {
          lastSpotEl.classList.remove('fm-spot-on');
          lastSpotEl = null;
        }
        if (!target) return;
        var rect = target.getBoundingClientRect();
        if (rect.width === 0 || rect.height === 0) return;
        var x = ev.clientX - rect.left;
        var y = ev.clientY - rect.top;
        target.style.setProperty('--fm-spot-x', x.toFixed(1) + 'px');
        target.style.setProperty('--fm-spot-y', y.toFixed(1) + 'px');
        target.classList.add('fm-spot-on');
        lastSpotEl = target;
      },
      { passive: true }
    );

    document.addEventListener(
      'pointerleave',
      function () {
        if (lastSpotEl) {
          lastSpotEl.classList.remove('fm-spot-on');
          lastSpotEl = null;
        }
      },
      true
    );
  }

  /* ------------------------------------------------------------------------
   * 8. Button ripple effect (0.55s expand & fade)
   * ------------------------------------------------------------------------ */
  function initButtonRipple() {
    document.addEventListener(
      'pointerdown',
      function (ev) {
        if (prefersReducedMotion()) return;
        if (ev.button !== 0) return;
        var btn =
          ev.target && ev.target.closest
            ? ev.target.closest('button:not(:disabled):not(.fm-no-ripple)')
            : null;
        if (!btn) return;
        // Skip full-screen invisible overlays or draggable avatar FABs
        if (
          btn.id === 'fm-cat-mascot' ||
          btn.getAttribute('data-fm-help-fab') === 'true' ||
          btn.hasAttribute('data-fm-listening')
        ) {
          return;
        }
        var rect = btn.getBoundingClientRect();
        if (rect.width < 12 || rect.height < 12) return;

        btn.classList.add('fm-ripple-host');
        var size = Math.max(rect.width, rect.height) * 1.45;
        var ripple = document.createElement('span');
        ripple.className = 'fm-ripple';
        ripple.setAttribute('aria-hidden', 'true');
        ripple.style.width = size + 'px';
        ripple.style.height = size + 'px';
        ripple.style.left = ev.clientX - rect.left - size / 2 + 'px';
        ripple.style.top = ev.clientY - rect.top - size / 2 + 'px';
        btn.appendChild(ripple);

        function cleanup() {
          if (ripple.parentNode) ripple.parentNode.removeChild(ripple);
        }
        ripple.addEventListener('animationend', cleanup, { once: true });
        window.setTimeout(cleanup, 650);
      },
      true
    );
  }

  /* ------------------------------------------------------------------------
   * 21. Small draggable SVG cat mascot (blinks, bops, twitches ears, swishes tail)
   * 25. Pointer-event dragging with grab/grabbing cursors
   * ------------------------------------------------------------------------ */
  var CAT_TIPS = [
    'Tip: Press back-to-top after scrolling to jump straight home.',
    'Tip: Switch light & dark mode anytime from the top bar.',
    'Tip: Type in any table search box to scroll and highlight a match.',
    'Tip: Drag me anywhere on the screen if I am in your way.',
  ];

  function createCatSvg() {
    var svg = svgEl('svg', {
      viewBox: '0 0 64 64',
      width: 44,
      height: 44,
      'aria-hidden': 'true',
      class: 'fm-cat-svg',
    });

    // Tail (swishes)
    svgEl(
      'path',
      {
        d: 'M46 47 C56 45, 58 34, 52 29',
        fill: 'none',
        stroke: 'var(--fm-cat-fur)',
        'stroke-width': 4.8,
        'stroke-linecap': 'round',
        class: 'fm-cat-tail',
      },
      svg
    );

    // Body
    svgEl(
      'ellipse',
      {
        cx: 31,
        cy: 46,
        rx: 15,
        ry: 11.5,
        fill: 'var(--fm-cat-fur)',
        stroke: 'var(--fm-cat-outline)',
        'stroke-width': 1.8,
      },
      svg
    );

    // Chest patch
    svgEl(
      'ellipse',
      {
        cx: 31,
        cy: 46,
        rx: 7.5,
        ry: 6.5,
        fill: 'var(--fm-cat-belly)',
      },
      svg
    );

    // Little paws
    svgEl('ellipse', { cx: 24, cy: 55.5, rx: 4.5, ry: 2.8, fill: 'var(--fm-cat-belly)', stroke: 'var(--fm-cat-outline)', 'stroke-width': 1.2 }, svg);
    svgEl('ellipse', { cx: 38, cy: 55.5, rx: 4.5, ry: 2.8, fill: 'var(--fm-cat-belly)', stroke: 'var(--fm-cat-outline)', 'stroke-width': 1.2 }, svg);

    // Tiny brass collar bell
    svgEl('path', { d: 'M22 39 Q31 43 40 39', fill: 'none', stroke: 'var(--fm-cat-collar)', 'stroke-width': 2.2, 'stroke-linecap': 'round' }, svg);
    svgEl('circle', { cx: 31, cy: 42.2, r: 2.2, fill: 'var(--fm-brass-bg)', stroke: 'var(--fm-cat-outline)', 'stroke-width': 0.8 }, svg);

    // Head group (bops gently)
    var head = svgEl('g', { class: 'fm-cat-head' }, svg);

    // Left ear (twitches)
    var earL = svgEl('g', { class: 'fm-cat-ear-l' }, head);
    svgEl('path', { d: 'M18 26 L16 11 L28 20 Z', fill: 'var(--fm-cat-fur)', stroke: 'var(--fm-cat-outline)', 'stroke-width': 1.8, 'stroke-linejoin': 'round' }, earL);
    svgEl('path', { d: 'M19.5 23 L18.5 14.5 L25.5 20 Z', fill: 'var(--fm-cat-ear-inner)' }, earL);

    // Right ear (twitches)
    var earR = svgEl('g', { class: 'fm-cat-ear-r' }, head);
    svgEl('path', { d: 'M44 26 L46 11 L34 20 Z', fill: 'var(--fm-cat-fur)', stroke: 'var(--fm-cat-outline)', 'stroke-width': 1.8, 'stroke-linejoin': 'round' }, earR);
    svgEl('path', { d: 'M42.5 23 L43.5 14.5 L36.5 20 Z', fill: 'var(--fm-cat-ear-inner)' }, earR);

    // Head shape
    svgEl(
      'ellipse',
      {
        cx: 31,
        cy: 29,
        rx: 15.5,
        ry: 12.8,
        fill: 'var(--fm-cat-fur)',
        stroke: 'var(--fm-cat-outline)',
        'stroke-width': 1.8,
      },
      head
    );

    // Eyes (blink)
    var eyes = svgEl('g', { class: 'fm-cat-eyes' }, head);
    svgEl('ellipse', { cx: 25, cy: 28.5, rx: 2.2, ry: 2.5, fill: 'var(--fm-cat-eye)' }, eyes);
    svgEl('ellipse', { cx: 37, cy: 28.5, rx: 2.2, ry: 2.5, fill: 'var(--fm-cat-eye)' }, eyes);
    svgEl('circle', { cx: 25.8, cy: 27.6, r: 0.75, fill: '#fffdf8' }, eyes);
    svgEl('circle', { cx: 37.8, cy: 27.6, r: 0.75, fill: '#fffdf8' }, eyes);

    // Blush cheeks
    svgEl('ellipse', { cx: 20.8, cy: 32, rx: 2.2, ry: 1.1, fill: 'var(--fm-cat-ear-inner)', opacity: '0.65' }, head);
    svgEl('ellipse', { cx: 41.2, cy: 32, rx: 2.2, ry: 1.1, fill: 'var(--fm-cat-ear-inner)', opacity: '0.65' }, head);

    // Nose & smile
    svgEl('path', { d: 'M29.4 31.4 L32.6 31.4 L31 33.1 Z', fill: 'var(--fm-cat-ear-inner)' }, head);
    svgEl('path', { d: 'M28.2 34.4 Q31 36.6 33.8 34.4', fill: 'none', stroke: 'var(--fm-cat-outline)', 'stroke-width': 1.3, 'stroke-linecap': 'round' }, head);

    // Whiskers
    svgEl('path', { d: 'M18 31.5 L12.5 30.5 M18 33.5 L12.8 34.4', fill: 'none', stroke: 'var(--fm-cat-outline)', 'stroke-width': 1, 'stroke-linecap': 'round', opacity: '0.7' }, head);
    svgEl('path', { d: 'M44 31.5 L49.5 30.5 M44 33.5 L49.2 34.4', fill: 'none', stroke: 'var(--fm-cat-outline)', 'stroke-width': 1, 'stroke-linecap': 'round', opacity: '0.7' }, head);

    return svg;
  }

  function initCatMascot() {
    if (document.getElementById('fm-cat-mascot')) return;

    var cat = document.createElement('button');
    cat.id = 'fm-cat-mascot';
    cat.type = 'button';
    cat.className = 'fm-no-ripple';
    cat.setAttribute('aria-label', 'FairMeds cat mascot. Click for a tip, or drag to reposition.');
    cat.setAttribute('title', 'Click for a tip · Drag to move');
    cat.appendChild(createCatSvg());
    document.body.appendChild(cat);

    var tipIndex = 0;
    var pointerId = null;
    var startX = 0;
    var startY = 0;
    var originLeft = 0;
    var originTop = 0;
    var moved = false;

    function clampPosition(left, top) {
      var w = cat.offsetWidth || 52;
      var h = cat.offsetHeight || 52;
      var maxX = Math.max(8, window.innerWidth - w - 8);
      var maxY = Math.max(8, window.innerHeight - h - 8);
      return {
        left: Math.min(maxX, Math.max(8, left)),
        top: Math.min(maxY, Math.max(8, top)),
      };
    }

    function applyPos(left, top) {
      var clamped = clampPosition(left, top);
      cat.style.left = clamped.left + 'px';
      cat.style.top = clamped.top + 'px';
      cat.style.right = 'auto';
      cat.style.bottom = 'auto';
    }

    cat.addEventListener('pointerdown', function (ev) {
      if (ev.button !== 0 && ev.pointerType === 'mouse') return;
      pointerId = ev.pointerId;
      moved = false;
      var rect = cat.getBoundingClientRect();
      startX = ev.clientX;
      startY = ev.clientY;
      originLeft = rect.left;
      originTop = rect.top;
      cat.classList.add('is-dragging');
      cat.setAttribute('data-fm-dragging', 'true');
      try {
        cat.setPointerCapture(ev.pointerId);
      } catch (e) {}
    });

    cat.addEventListener('pointermove', function (ev) {
      if (pointerId !== ev.pointerId) return;
      var dx = ev.clientX - startX;
      var dy = ev.clientY - startY;
      if (!moved && Math.hypot(dx, dy) >= 6) {
        moved = true;
      }
      if (moved) {
        applyPos(originLeft + dx, originTop + dy);
      }
    });

    function endDrag(ev) {
      if (pointerId !== ev.pointerId) return;
      try {
        cat.releasePointerCapture(ev.pointerId);
      } catch (e) {}
      var wasMoved = moved;
      pointerId = null;
      cat.classList.remove('is-dragging');
      cat.removeAttribute('data-fm-dragging');

      if (!wasMoved) {
        var msg = CAT_TIPS[tipIndex % CAT_TIPS.length];
        tipIndex++;
        cat.classList.remove('is-poked');
        void cat.offsetWidth;
        cat.classList.add('is-poked');
        showToast(msg, 'info', 3600);
      }
    }

    cat.addEventListener('pointerup', endDrag);
    cat.addEventListener('pointercancel', endDrag);

    // Keyboard activation
    cat.addEventListener('keydown', function (ev) {
      if (ev.key === 'Enter' || ev.key === ' ') {
        ev.preventDefault();
        var msg = CAT_TIPS[tipIndex % CAT_TIPS.length];
        tipIndex++;
        showToast(msg, 'info', 3600);
      }
    });

    window.addEventListener(
      'resize',
      function () {
        if (cat.style.left && cat.style.top) {
          applyPos(parseFloat(cat.style.left), parseFloat(cat.style.top));
        }
      },
      { passive: true }
    );
  }

  /* ------------------------------------------------------------------------
   * Expose lightweight helper API
   * ------------------------------------------------------------------------ */
  window.FairMedsToast = showToast;
  window.FairMedsEffects = {
    toast: showToast,
    highlightTableRow: highlightTableRow,
    rescan: scanRevealElements,
  };

  function boot() {
    initThemeSync();
    initScrollChrome();
    initScrollReveal();
    initTableRowSearchHighlight();
    initCursorSpotlight();
    initButtonRipple();
    initCatMascot();
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', boot, { once: true });
  } else {
    boot();
  }
})();
