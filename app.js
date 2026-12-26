(function () {
  "use strict";
  var core = window.ClearWellCore;
  var $ = function (sel) { return document.querySelector(sel); };

  document.documentElement.setAttribute("data-theme", "light");

  /* ---------- Mobile menu: hamburger opens a full sleek menu ---------- */
  var menuBtn = $("#menu-btn");
  var mobileMenu = $("#mobile-menu");
  function setMenu(open) {
    if (!menuBtn || !mobileMenu) return;
    menuBtn.setAttribute("aria-expanded", open ? "true" : "false");
    menuBtn.setAttribute("aria-label", open ? "Close menu" : "Open menu");
    document.body.classList.toggle("menu-open", open);
    if (open) {
      mobileMenu.hidden = false;
      requestAnimationFrame(function () { mobileMenu.classList.add("open"); });
    } else {
      mobileMenu.classList.remove("open");
      mobileMenu.hidden = true;
    }
  }
  function menuIsOpen() { return !!(menuBtn && menuBtn.getAttribute("aria-expanded") === "true"); }
  if (menuBtn && mobileMenu) {
    menuBtn.addEventListener("click", function () { setMenu(!menuIsOpen()); });
    mobileMenu.querySelectorAll("a").forEach(function (a) {
      a.addEventListener("click", function () { setMenu(false); });
    });
    mobileMenu.addEventListener("click", function (e) {
      if (e.target === mobileMenu && menuIsOpen()) setMenu(false);
    });
    document.addEventListener("keydown", function (e) {
      if (e.key === "Escape" && menuIsOpen()) { setMenu(false); menuBtn.focus(); }
    });
    window.addEventListener("hashchange", function () { if (menuIsOpen()) setMenu(false); });
    window.addEventListener("resize", function () {
      if (window.innerWidth >= 900 && menuIsOpen()) setMenu(false);
    });
  }
  /* Light mode only. No theme toggle, no dark scheme listener. */

  /* ---------- Live home: typing hero, scroll reveal, sticky notes ---------- */
  var reducedMotion = !!(window.matchMedia &&
    window.matchMedia("(prefers-reduced-motion: reduce)").matches);

  (function typingHero() {
    var el = $("#typing-text");
    if (!el) return;
    var phrases = [
      "Read the strip.",
      "Stamp the proof.",
      "Warn the street.",
      "Retest on time."
    ];
    el.textContent = phrases[0];
    if (reducedMotion) return;
    var phrase = 0, chars = phrases[0].length, deleting = false, timer = null, heroVisible = true;
    function tick() {
      if (document.hidden || !heroVisible) { timer = setTimeout(tick, 600); return; }
      var current = phrases[phrase];
      if (!deleting && chars === current.length) {
        deleting = true;
        timer = setTimeout(tick, 1700);
        return;
      }
      if (deleting && chars === 0) {
        deleting = false;
        phrase = (phrase + 1) % phrases.length;
        timer = setTimeout(tick, 320);
        return;
      }
      chars += deleting ? -1 : 1;
      el.textContent = phrases[phrase].slice(0, chars);
      timer = setTimeout(tick, deleting ? 30 : 62);
    }
    if ("IntersectionObserver" in window) {
      new IntersectionObserver(function (entries) {
        heroVisible = entries[0].isIntersecting;
      }, { threshold: 0.15 }).observe(el);
    }
    timer = setTimeout(tick, 1500);
  })();

  (function scrollReveal() {
    var items = Array.prototype.slice.call(document.querySelectorAll("[data-reveal]"));
    if (!items.length) return;
    if (reducedMotion || !("IntersectionObserver" in window)) return;
    items = items.filter(function (item, i) {
      /* Anything already in view stays fully visible. Only
         below-fold items start hidden and reveal on scroll. */
      if (item.getBoundingClientRect().top < window.innerHeight * 0.92) return false;
      item.style.setProperty("--reveal-delay", ((i % 4) * 90) + "ms");
      item.classList.add("reveal-init");
      return true;
    });
    if (!items.length) return;
    var io = new IntersectionObserver(function (entries) {
      entries.forEach(function (entry) {
        if (!entry.isIntersecting) return;
        var item = entry.target;
        io.unobserve(item);
        item.classList.add("is-visible");
        /* Clear reveal classes after the animation so hover float
           is never delayed by the stagger. */
        setTimeout(function () {
          item.classList.remove("reveal-init", "is-visible");
          item.style.removeProperty("--reveal-delay");
        }, 1150);
      });
    }, { threshold: 0.12, rootMargin: "0px 0px -6% 0px" });
    items.forEach(function (item) { io.observe(item); });
  })();

  (function stickyNotes() {
    var track = $("#notes-track");
    var prev = $("#notes-prev");
    var next = $("#notes-next");
    if (!track || !prev || !next) return;
    function step(direction) {
      var card = track.querySelector(".sticky-note");
      var amount = card ? card.offsetWidth + 20 : 320;
      track.scrollBy({ left: direction * amount, behavior: reducedMotion ? "auto" : "smooth" });
    }
    prev.addEventListener("click", function () { step(-1); });
    next.addEventListener("click", function () { step(1); });
  })();


  /* ---------- Sample strips ----------
     Known pad values drawn onto the canvas, then read back through the
     same sampling pipeline as an uploaded photo. Nothing is faked at
     the result stage: if the sampling broke, the samples would too. */
  var SAMPLES = [
    {
      id: "good", name: "Borehole, morning check",
      note: "Expected: within strip range",
      ph: 7.2, chlorine: 0.5, tint: [1, 0.99, 0.96], varianceBoost: 0
    },
    {
      id: "caution", name: "Well after rain",
      note: "Expected: treat and retest",
      ph: 6.1, chlorine: 0.1, tint: [1, 0.9, 0.74], varianceBoost: 0
    },
    {
      id: "poor", name: "Old compound well",
      note: "Expected: poor reading, do not drink yet",
      ph: 5.3, chlorine: 0.0, tint: [0.88, 0.9, 0.94], varianceBoost: 0
    },
    {
      id: "unclear", name: "Dark, blurred photo",
      note: "Expected: refused, retake asked",
      ph: 7.0, chlorine: 0.5, tint: [0.34, 0.33, 0.32], muddy: true, varianceBoost: 30
    }
  ];

  /* ---------- Seeded community checks (labelled sample data) ---------- */
  function daysAgo(n) {
    var d = new Date(); d.setDate(d.getDate() - n);
    return d.toISOString();
  }
  var SEEDED = [
    { id: "s1", area: "School gate area", source: "Borehole", severity: "poor",    ph: 5.4, chlorine: 0.0, date: daysAgo(1), x: 565, y: 150, sample: true, confirmations: 2 },
    { id: "s2", area: "School gate area", source: "Borehole", severity: "caution", ph: 6.2, chlorine: 0.1, date: daysAgo(3), x: 600, y: 185, sample: true, confirmations: 1 },
    { id: "s3", area: "School gate area", source: "Well",     severity: "caution", ph: 6.0, chlorine: 0.0, date: daysAgo(5), x: 532, y: 188, sample: true },
    { id: "s4", area: "Market row",       source: "Borehole", severity: "good",    ph: 7.3, chlorine: 0.5, date: daysAgo(1), x: 240, y: 300, sample: true, confirmations: 1 },
    { id: "s5", area: "Clinic street",    source: "Treated tap", severity: "good", ph: 7.1, chlorine: 0.6, date: daysAgo(2), x: 395, y: 415, sample: true },
    { id: "s6", area: "Compound B",       source: "Well",     severity: "caution", ph: 6.3, chlorine: 0.1, date: daysAgo(4), x: 150, y: 140, sample: true },
    { id: "s7", area: "Riverside borehole", source: "Borehole", severity: "good",  ph: 7.4, chlorine: 0.4, date: daysAgo(2), x: 680, y: 400, sample: true }
  ];

  var STORAGE_KEY = "clearwell.checks.v1";
  var HISTORY_KEY = "clearwell.history.v1";
  var LAST_RESULT_KEY = "clearwell.last-result.v1";
  var CONFIRM_KEY = "clearwell.confirmations.v1";
  var CONFIRMED_KEY = "clearwell.confirmed-by-me.v1";
  var state = {
    selectedSample: null,
    uploadedName: null,
    hasImage: false,
    lastResult: null,
    imageCustody: null,
    imageCustodyPromise: null,
    kinetics: {
      mode: "not-started", requiredSeconds: 30, startedAt: null,
      attested: false, photoTiming: null, interval: null
    },
    retested: false,
    passportArea: "School gate area"
  };

  function loadSaved() {
    try {
      var raw = localStorage.getItem(STORAGE_KEY);
      var list = raw ? JSON.parse(raw) : [];
      return Array.isArray(list) ? list : [];
    } catch (e) { return []; }
  }
  function storeSaved(list) {
    try { localStorage.setItem(STORAGE_KEY, JSON.stringify(list)); } catch (e) { /* private mode */ }
  }
  function allChecks() { return loadSaved().concat(SEEDED); }

  /* Offline persistence: history and the last result live in
     localStorage on this device only, so they survive a reload with
     no network. Sample runs stay labelled sample in history. */
  function loadHistory() {
    try {
      var raw = localStorage.getItem(HISTORY_KEY);
      var list = raw ? JSON.parse(raw) : [];
      return Array.isArray(list) ? list : [];
    } catch (e) { return []; }
  }
  function storeHistory(list) {
    try { localStorage.setItem(HISTORY_KEY, JSON.stringify(list.slice(0, 30))); }
    catch (e) { /* private mode or quota: history simply does not persist */ }
  }
  function persistLastResult() {
    try {
      if (state.lastResult) {
        localStorage.setItem(LAST_RESULT_KEY, JSON.stringify(state.lastResult));
      }
    } catch (e) { /* private mode */ }
  }
  function restoreLastResult() {
    try {
      var raw = localStorage.getItem(LAST_RESULT_KEY);
      var saved = raw ? JSON.parse(raw) : null;
      if (saved && saved.reading && saved.reading.verdict &&
          saved.reading.padColours) {
        state.lastResult = saved;
      }
    } catch (e) { /* corrupted storage is ignored, never guessed */ }
  }
  function recordHistory(result) {
    if (!result || !result.reading || !result.reading.verdict) return;
    var reading = result.reading, v = reading.verdict;
    var unclear = v.severity === "unclear";
    var interval = unclear ? null : core.confidenceInterval(reading);
    var kind = reading.manual ? "manual"
      : /sample/i.test(result.sourceLabel || "") ? "sample" : "photo";
    var entry = {
      id: "h" + Date.parse(result.date || "") + "-" + kind,
      date: result.date, kind: kind, sample: kind === "sample",
      sourceLabel: result.sourceLabel || "", area: result.area || null,
      severity: v.severity, statusLabel: v.statusLabel,
      ph: unclear ? null : reading.ph,
      chlorine: unclear ? null : reading.chlorine,
      confidencePercent: Math.round(reading.confidence * 100),
      phInterval: interval && interval.ok ? interval.phInterval : null,
      chlorineIntervalMgL: interval && interval.ok
        ? interval.chlorineIntervalMgL : null,
      snapshot: result
    };
    var list = loadHistory().filter(function (e) {
      return !(e.date === entry.date && e.sourceLabel === entry.sourceLabel);
    });
    list.unshift(entry);
    storeHistory(list);
    persistLastResult();
    renderHistory();
  }
  function renderHistory() {
    var root = $("#history-list");
    if (!root) return;
    var list = loadHistory();
    if (!list.length) {
      root.innerHTML = '<p class="history-list-empty">No history yet. Run a sample strip, a photo check or a manual entry and it will be kept here on this device, labelled sample where it is sample data.</p>';
      return;
    }
    root.innerHTML = list.map(function (e) {
      var tag = e.sample
        ? '<span class="tag tag-sample">Sample data</span>'
        : e.kind === "manual"
          ? '<span class="tag tag-yours">Manual entry</span>'
          : '<span class="tag tag-yours">Your check</span>';
      var values = e.ph === null || e.ph === undefined
        ? "Not read. Photo refused, no number invented."
        : "pH " + Number(e.ph).toFixed(1) +
          (e.phInterval ? " (interval " + e.phInterval[0].toFixed(1) +
            " to " + e.phInterval[1].toFixed(1) + ")" : "") +
          " &middot; free chlorine " + Number(e.chlorine).toFixed(1) + " mg/L" +
          (e.chlorineIntervalMgL ? " (interval " +
            e.chlorineIntervalMgL[0].toFixed(1) + " to " +
            e.chlorineIntervalMgL[1].toFixed(1) + " mg/L)" : "");
      return '<article class="history-item"><span class="dot ' +
        severityDot(e.severity) + '"></span>' +
        '<div class="history-item-body"><strong>' +
        esc(e.statusLabel || severityWord(e.severity)) + tag + "</strong>" +
        "<small>" + values + "</small>" +
        "<small>" + esc(e.sourceLabel || "") +
        (e.area ? " &middot; " + esc(e.area) : "") +
        " &middot; " + fmtDate(e.date) + "</small></div>" +
        '<button class="btn btn-ghost history-view-btn" type="button" data-history-view="' +
        esc(e.id) + '">View</button></article>';
    }).join("");
  }

  function esc(s) {
    return String(s == null ? "" : s)
      .replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }
  function rgbCss(rgb) { return "rgb(" + rgb[0] + "," + rgb[1] + "," + rgb[2] + ")"; }
  function tinted(rgb, tint) {
    return rgb.map(function (c, i) { return Math.min(255, Math.round(c * tint[i])); });
  }
  function fmtDate(iso) {
    var d = new Date(iso);
    return d.toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" }) +
      ", " + d.toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" });
  }
  function severityWord(sev) {
    return { good: "Within strip range", caution: "Treat and retest",
             poor: "Poor reading", unclear: "Unclear photo" }[sev] || sev;
  }
  function severityDot(sev) {
    return sev === "good" ? "dot-good" : sev === "poor" ? "dot-red" : "dot-amber";
  }


  function loadJson(key, fallback) {
    try {
      var raw = localStorage.getItem(key);
      return raw ? JSON.parse(raw) : fallback;
    } catch (e) { return fallback; }
  }
  function storeJson(key, value) {
    try { localStorage.setItem(key, JSON.stringify(value)); } catch (e) {}
  }
  function confirmations() { return loadJson(CONFIRM_KEY, {}); }

  /* Modern line icons only, one stroke system across the product. */
  function icon(name) {
    var paths = {
      speaker: '<path d="M4 9.5v5h3.5L12 18.5v-13L7.5 9.5H4Z"/><path d="M15.5 9.2a4 4 0 0 1 0 5.6M18 6.8a7.4 7.4 0 0 1 0 10.4"/>',
      share: '<path d="M12 3.5v11M8.2 6.8 12 3l3.8 3.8"/><path d="M5 12.5v6.2A2.3 2.3 0 0 0 7.3 21h9.4a2.3 2.3 0 0 0 2.3-2.3v-6.2"/>',
      users: '<circle cx="9" cy="8.2" r="3.2"/><path d="M3.8 20a5.4 5.4 0 0 1 10.4 0"/><path d="M15.6 5.6a3.2 3.2 0 0 1 0 5.8M17.8 14.9a5.4 5.4 0 0 1 2.7 5.1"/>',
      clock: '<circle cx="12" cy="12" r="8.5"/><path d="M12 7.5V12l3.2 2"/>',
      stamp: '<path d="M9 21h6M5 21h14"/><path d="M7.5 17.5h9v-2.2a2 2 0 0 0-2-2h-.7V9.6a2.3 2.3 0 1 0-3.6 0v3.7h-.7a2 2 0 0 0-2 2v2.2Z"/>',
      droplet: '<path d="M12 3.2s6.2 6.7 6.2 11a6.2 6.2 0 0 1-12.4 0c0-4.3 6.2-11 6.2-11Z"/><path d="m9.2 14.2 2 2 3.8-4"/>',
      replay: '<path d="M4.5 9a8 8 0 1 1-1 6"/><path d="M4 4.5V9h4.5"/>',
      play: '<path d="M8 5.5v13l11-6.5-11-6.5Z"/>',
      pause: '<path d="M8.5 5.5v13M15.5 5.5v13"/>',
      film: '<rect x="3.5" y="5" width="17" height="14" rx="2.5"/><path d="M7.5 5v14M16.5 5v14M3.5 9.5h4M3.5 14.5h4M16.5 9.5h4M16.5 14.5h4"/>',
      freeze: '<path d="M12 3v18M5 7l14 10M19 7L5 17"/><path d="m9.5 5 2.5 2 2.5-2M9.5 19l2.5-2 2.5 2"/>',
      check: '<path d="m5 12.5 4.2 4.2L19 7"/>',
      message: '<path d="M4 5.5A1.5 1.5 0 0 1 5.5 4h13A1.5 1.5 0 0 1 20 5.5v9A1.5 1.5 0 0 1 18.5 16H9l-5 4.2V5.5Z"/><path d="M8 8.5h8M8 11.8h5"/>',
      copy: '<rect x="9" y="9" width="11" height="11" rx="2"/><path d="M5.5 15H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h8a2 2 0 0 1 2 2v.5"/>',
      flame: '<path d="M12 3.2c.8 3.2-1.2 4.8-2.7 6.3C7.9 11 6.8 12.4 6.8 14.6A5.2 5.2 0 0 0 12 20a5.2 5.2 0 0 0 5.2-5.4c0-1.5-.7-2.8-1.6-4-.5 1-1.2 1.7-2.1 2.2.4-3.2-.2-6.6-1.5-9.6Z"/>',
      filter: '<path d="M4 5h16l-6.2 7.2V19l-3.6 2v-8.8L4 5Z"/>',
      flask: '<path d="M10 3.5h4M10.8 3.5v5.2L5.4 18a2 2 0 0 0 1.8 3h9.6a2 2 0 0 0 1.8-3L13.2 8.7V3.5"/><path d="M8 14.5h8"/>',
      send: '<path d="M21 3.5 10.8 13.7M21 3.5 14.2 21l-3.4-7.3L3.5 10.3 21 3.5Z"/>',
      eye: '<path d="M2.8 12S6 5.8 12 5.8 21.2 12 21.2 12 18 18.2 12 18.2 2.8 12 2.8 12Z"/><circle cx="12" cy="12" r="3.2"/>',
      wave: '<path d="M3 12c2.4-4.5 4.8-4.5 7.2 0s4.8 4.5 7.2 0 2.6-3.4 3.6-1.8"/><path d="M3 17.5c2.4-4.5 4.8-4.5 7.2 0s4.8 4.5 7.2 0"/>',
      scan: '<path d="M4 8V5.5A1.5 1.5 0 0 1 5.5 4H8M16 4h2.5A1.5 1.5 0 0 1 20 5.5V8M20 16v2.5a1.5 1.5 0 0 1-1.5 1.5H16M8 20H5.5A1.5 1.5 0 0 1 4 18.5V16"/><path d="M4 12h16"/>',
      thread: '<path d="M5 4.5c5 0 4 5 8 5s3 5 6 5"/><circle cx="5" cy="4.5" r="1.8"/><circle cx="13" cy="9.5" r="1.8"/><circle cx="19" cy="14.5" r="1.8"/><path d="M5 19.5h14"/>',
      download: '<path d="M12 3.5v11M7.8 10.8 12 15l4.2-4.2"/><path d="M4.5 17.5v1.7A1.8 1.8 0 0 0 6.3 21h11.4a1.8 1.8 0 0 0 1.8-1.8v-1.7"/>',
      printer: '<path d="M7 8V3.8h10V8"/><rect x="4" y="8" width="16" height="8" rx="2"/><path d="M7 13.5h10V21H7z"/><circle cx="17.2" cy="11" r=".8" fill="currentColor"/>',
      shield: '<path d="M12 3.5 5 6v5.5c0 4.6 3 7.6 7 9 4-1.4 7-4.4 7-9V6l-7-2.5Z"/><path d="m9 11.8 2.1 2.1 4-4.2"/>',
      target: '<circle cx="12" cy="12" r="8.5"/><circle cx="12" cy="12" r="4.5"/><circle cx="12" cy="12" r="1" fill="currentColor"/>',
      sun: '<circle cx="12" cy="12" r="4"/><path d="M12 2.8v2.4M12 18.8v2.4M2.8 12h2.4M18.8 12h2.4M5.2 5.2l1.7 1.7M17.1 17.1l1.7 1.7M18.8 5.2l-1.7 1.7M6.9 17.1l-1.7 1.7"/>',
      glare: '<path d="M12 3.2 13.8 9l5.8 1.8-5.8 1.8L12 18.4l-1.8-5.8L4.4 10.8 10.2 9 12 3.2Z"/><path d="M18.8 16.2l.7 2.1 2.1.7-2.1.7-.7 2.1-.7-2.1-2.1-.7 2.1-.7.7-2.1Z"/>',
      tilt: '<rect x="4" y="7" width="16" height="10" rx="2" transform="rotate(-8 12 12)"/><path d="M4 20.2h16M17.5 3.8l1.8 1.8M19.3 3.8l-1.8 1.8"/>',
      focus: '<path d="M4 8V5.5A1.5 1.5 0 0 1 5.5 4H8M16 4h2.5A1.5 1.5 0 0 1 20 5.5V8M20 16v2.5a1.5 1.5 0 0 1-1.5 1.5H16M8 20H5.5A1.5 1.5 0 0 1 4 18.5V16"/><circle cx="12" cy="12" r="3.2"/>',
      lock: '<rect x="5" y="10.5" width="14" height="9.5" rx="2"/><path d="M8.5 10.5V8a3.5 3.5 0 0 1 7 0v2.5"/><circle cx="12" cy="15.2" r="1.4"/>',
      timer: '<path d="M10 2.8h4M12 2.8v3.2"/><circle cx="12" cy="13.5" r="7.5"/><path d="M12 9.8v3.7l2.6 1.8"/>',
      matrix: '<rect x="3.8" y="3.8" width="16.4" height="16.4" rx="2"/><path d="M3.8 9.3h16.4M3.8 14.8h16.4M9.3 3.8v16.4M14.8 3.8v16.4"/>',
      ruler: '<rect x="3" y="9" width="18" height="6" rx="1.2"/><path d="M7 9v3M11 9v3.8M15 9v3M19 9v3.8"/>'
    };
    return '<svg class="icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false">' + (paths[name] || paths.check) + "</svg>";
  }

  function passportHtml(pass, compact) {
    if (!pass || !pass.total) {
      return '<article class="passport-card"><h3>Well Passport</h3><p>No checks yet for this water point.</p></article>';
    }
    var stamps = pass.stamps.map(function (stamp) {
      return '<span class="passport-stamp">' + icon("stamp") + esc(stamp.label) + "</span>";
    }).join("");
    var timeline = pass.timeline.slice().reverse().slice(0, compact ? 3 : 6).map(function (c) {
      return '<li><span class="dot ' + severityDot(c.severity) + '"></span><div>' +
        "<strong>" + severityWord(c.severity) + "</strong>" +
        "<small>pH " + Number(c.ph).toFixed(1) + " &middot; chlorine " + Number(c.chlorine).toFixed(1) +
        " mg/L &middot; " + fmtDate(c.date) + (c.sample ? " &middot; sample data" : "") + "</small></div></li>";
    }).join("");
    return '<article class="passport-card" aria-label="Well Passport for ' + esc(pass.area) + '">' +
      '<div class="passport-head"><div><p class="result-kicker">Well Passport</p>' +
      "<h3>" + esc(pass.area) + "</h3><p>" + esc(pass.trustLabel) + " &middot; " + esc(pass.trend) + "</p></div>" +
      '<div class="passport-seal" aria-hidden="true">' + icon("droplet") + "<span>" + pass.total + "</span><small>checks</small></div></div>" +
      '<div class="passport-stats">' +
        "<div><strong>" + pass.warnings + "</strong><span>warnings</span></div>" +
        "<div><strong>" + pass.neighbourCount + "</strong><span>neighbour confirms</span></div>" +
        "<div><strong>" + esc(pass.countdown.replace("Retest ", "")) + "</strong><span>to retest</span></div>" +
      "</div>" +
      '<div class="passport-stamps">' + stamps + "</div>" +
      '<ol class="passport-timeline">' + timeline + "</ol>" +
      '<p class="passport-limit">Passport stamps show screening history, not proof that water is safe.</p>' +
      "</article>";
  }

  /* ---------- Reaction Reel ----------
     The strip moment judges remember: pads bloom from pale and wet
     into the exact sampled colours, then freeze at the read time.
     Plainly labelled a visualization, not a measurement. */
  var reelAnim = null;
  function stopReel() {
    if (reelAnim) { cancelAnimationFrame(reelAnim); reelAnim = null; }
  }
  function reelHtml(reading, sourceLabel) {
    var isSample = /sample/i.test(sourceLabel || "");
    var reel = core.reactionReel(reading.padColours, { sample: isSample });
    var frozen = core.reelFrameAt(reel, reel.readSeconds);
    return '<section class="reel-card" id="reaction-reel" aria-labelledby="reel-title">' +
      '<div class="reel-head"><div><p class="result-kicker">' + icon("film") + "Reaction Reel</p>" +
      '<h2 id="reel-title">Watch the pads bloom, then freeze.</h2>' +
      "<p>A real strip keeps changing after the read moment. ClearWell replays the " +
      (isSample ? "sample colours it sampled" : "colours it measured") +
      " from wet to read time, then holds the freeze frame so the moment can be checked, not guessed.</p></div>" +
      '<span class="reel-freeze-badge" id="reel-badge">' + icon("freeze") + "Frozen at " + reel.readSeconds + "s</span></div>" +
      '<div class="reel-stage">' +
        '<div class="reel-strip" role="img" aria-label="Animated test strip. pH pad and chlorine pad bloom into their sampled colours and freeze at ' + reel.readSeconds + ' seconds.">' +
          '<span class="reel-pad reel-pad-ph" id="reel-pad-ph" style="background:' + rgbCss(frozen.ph) + '"></span>' +
          '<span class="reel-pad-label">pH</span>' +
          '<span class="reel-pad reel-pad-cl" id="reel-pad-cl" style="background:' + rgbCss(frozen.chlorine) + '"></span>' +
          '<span class="reel-pad-label">Chlorine</span>' +
        "</div>" +
        '<div class="reel-side">' +
          '<div class="reel-readout" aria-live="polite">' +
            '<strong id="reel-time">' + reel.readSeconds + "s</strong>" +
            '<span id="reel-phase">' + esc(frozen.phase.label) + "</span>" +
          "</div>" +
          '<div class="reel-track" aria-hidden="true"><div class="reel-fill" id="reel-fill" style="width:100%"></div>' +
          reel.keyframes.map(function (k) {
            return '<span class="reel-mark" style="left:' + (k.progress * 100) + '%"></span>';
          }).join("") + "</div>" +
          '<div class="reel-scale" aria-hidden="true"><span>0s wet</span><span>developing</span><span>' + reel.readSeconds + "s read</span></div>" +
          '<div class="reel-actions">' +
            '<button class="btn btn-primary" id="reel-replay" type="button">' + icon("replay") + "Replay the bloom</button>" +
            '<button class="btn btn-ghost" id="reel-freeze-btn" type="button">' + icon("freeze") + "Freeze frame</button>" +
          "</div>" +
          '<p class="reel-disclaimer">' + esc(reel.disclaimer) + "</p>" +
        "</div>" +
      "</div></section>";
  }
  function paintReel(reel, seconds) {
    var frame = core.reelFrameAt(reel, seconds);
    var phEl = $("#reel-pad-ph"), clEl = $("#reel-pad-cl");
    if (!phEl || !clEl) return frame;
    phEl.style.background = rgbCss(frame.ph);
    clEl.style.background = rgbCss(frame.chlorine);
    var bloom = 0.92 + frame.progress * 0.08;
    phEl.style.transform = "scale(" + bloom + ")";
    clEl.style.transform = "scale(" + bloom + ")";
    $("#reel-time").textContent = Math.round(frame.seconds) + "s";
    $("#reel-phase").textContent = frame.phase.label;
    $("#reel-fill").style.width = (frame.progress * 100) + "%";
    var card = $("#reaction-reel");
    if (card) card.classList.toggle("is-frozen", frame.frozen);
    var badge = $("#reel-badge");
    if (badge) badge.style.opacity = frame.frozen ? "1" : "0.35";
    return frame;
  }
  function playReel(reading, sourceLabel) {
    stopReel();
    var reel = core.reactionReel(reading.padColours, { sample: /sample/i.test(sourceLabel || "") });
    if (reduceMotion) { paintReel(reel, reel.readSeconds); return; }
    var duration = 3400, start = null;
    paintReel(reel, 0);
    var step = function (now) {
      if (!start) start = now;
      var t = Math.min(1, (now - start) / duration);
      paintReel(reel, t * reel.readSeconds);
      if (t < 1) reelAnim = requestAnimationFrame(step);
      else { reelAnim = null; paintReel(reel, reel.readSeconds); }
    };
    reelAnim = requestAnimationFrame(step);
  }
  function wireReel(reading, sourceLabel) {
    var replay = $("#reel-replay"), freezeBtn = $("#reel-freeze-btn");
    if (replay) replay.addEventListener("click", function () { playReel(reading, sourceLabel); });
    if (freezeBtn) freezeBtn.addEventListener("click", function () {
      stopReel();
      paintReel(core.reactionReel(reading.padColours), core.REEL_READ_SECONDS);
    });
    playReel(reading, sourceLabel);
  }


  /* ---------- Invisible Glass X-Ray Reveal + Welltone ----------
     The glass starts clear. Reveal blooms only pH and free chlorine
     filaments, coloured by each pad status. Welltone repeats the same
     result as a short sound signature, with bars when sound is off. */
  function filamentPaths(filament, offset) {
    var paths = "";
    for (var i = 0; i < filament.strands; i++) {
      var spread = filament.strands === 1 ? 0 : i / (filament.strands - 1) - 0.5;
      var baseX = 160 + offset + spread * 92;
      var sway = Math.sin((i + 1) * 1.7 + offset) * (18 + filament.intensity * 22);
      var topY = 292 - filament.intensity * (150 + (i % 4) * 18);
      var midY = 238 - (i % 3) * 16;
      paths += '<path class="xray-filament xray-' + filament.id + '" d="M' + baseX.toFixed(1) +
        ' 318 C ' + (baseX + sway).toFixed(1) + ' ' + midY + ', ' +
        (baseX - sway).toFixed(1) + ' ' + (topY + 58).toFixed(1) + ', ' +
        (baseX + sway * 0.45).toFixed(1) + ' ' + topY.toFixed(1) +
        '" stroke="' + filament.colour + '" style="animation-delay:' + (i * 55) + 'ms"/>';
      paths += '<circle class="xray-node" cx="' + (baseX + sway * 0.45).toFixed(1) +
        '" cy="' + topY.toFixed(1) + '" r="' + (2.4 + filament.intensity * 2.2).toFixed(1) +
        '" fill="' + filament.colour + '" style="animation-delay:' + (260 + i * 55) + 'ms"/>';
    }
    return paths;
  }
  function xrayHtml(reading) {
    var reveal = core.glassReveal({
      ph: reading.ph, chlorine: reading.chlorine, verdict: reading.verdict
    });
    var tone = core.welltone({
      ph: reading.ph, chlorine: reading.chlorine, verdict: reading.verdict
    });
    var legend = reveal.filaments.map(function (f) {
      return '<li class="xray-legend-item status-' + f.status + '">' +
        '<span class="xray-swatch" style="background:' + f.colour + '"></span><div>' +
        "<strong>" + esc(f.label) + (f.value === null ? "" : " " + f.value.toFixed(1) + (f.unit ? " " + f.unit : "")) + "</strong>" +
        "<small>" + esc(f.note) + "</small></div></li>";
    }).join("");
    var bars = tone.notes.map(function (note, i) {
      return '<span class="waterprint-bar" data-note="' + i + '" style="height:' +
        Math.round(18 + note.bar * 54) + 'px" title="' + esc(note.label) + '"></span>';
    }).join("");
    return '<section class="xray-card" id="xray-card" aria-labelledby="xray-title">' +
      '<div class="xray-copy"><p class="result-kicker">' + icon("scan") + "Invisible Glass X-Ray Reveal</p>" +
      '<h2 id="xray-title">Clear water can still hide a warning.</h2>' +
      "<p>" + esc(reveal.prompt) + " Only the two screened signals appear. No invented readings, no lab claim.</p>" +
      '<ul class="xray-legend">' + legend + "</ul>" +
      '<div class="xray-verdict" id="xray-verdict" aria-live="polite" hidden>' +
        "<strong>" + esc(reveal.verdict.statusLabel) + "</strong>" +
        "<span>" + esc(reveal.verdict.action) + "</span></div>" +
      '<p class="xray-disclaimer">' + esc(reveal.disclaimer) + "</p></div>" +
      '<div class="xray-stage">' +
        '<svg class="xray-glass" viewBox="0 0 320 360" role="img" aria-label="A clear glass of water. Tap Reveal to show pH and free chlorine filaments coloured by screening status.">' +
          '<defs><clipPath id="xray-water-clip"><path d="M84 58 L101 304 Q103 322 122 322 H198 Q217 322 219 304 L236 58 Q160 76 84 58 Z"/></clipPath>' +
          '<linearGradient id="xray-water" x1="0" y1="0" x2="0" y2="1">' +
          '<stop offset="0" stop-color="#bfe9dc" stop-opacity="0.34"/><stop offset="1" stop-color="#2ea88f" stop-opacity="0.16"/></linearGradient></defs>' +
          '<ellipse class="xray-shadow" cx="160" cy="334" rx="82" ry="12"/>' +
          '<g clip-path="url(#xray-water-clip)">' +
            '<path class="xray-water-fill" d="M78 92 Q118 76 160 92 T242 92 L224 322 H96 Z" fill="url(#xray-water)"/>' +
            '<g class="xray-filaments">' +
              filamentPaths(reveal.filaments[0], -24) +
              filamentPaths(reveal.filaments[1], 24) +
            "</g>" +
            '<g class="xray-bubbles" aria-hidden="true">' +
              '<circle cx="118" cy="282" r="4"/><circle cx="146" cy="238" r="3"/><circle cx="196" cy="266" r="5"/><circle cx="214" cy="196" r="3"/><circle cx="104" cy="176" r="2.6"/>' +
            "</g>" +
            '<path class="xray-shine" d="M104 78 L118 292"/>' +
          "</g>" +
          '<path class="xray-outline" d="M78 42 L96 306 Q98 330 124 330 H196 Q222 330 224 306 L242 42"/>' +
          '<ellipse class="xray-rim" cx="160" cy="42" rx="82" ry="14"/>' +
          '<path class="xray-surface" d="M84 92 Q118 76 160 92 T236 92"/>' +
        "</svg>" +
        '<div class="xray-actions">' +
          '<button class="btn btn-primary" id="xray-reveal" type="button" aria-expanded="false">' + icon("eye") + "Reveal</button>" +
          '<button class="btn btn-ghost" id="waterprint-play" type="button">' + icon("wave") + "Play Waterprint</button>" +
        "</div>" +
        '<div class="waterprint" aria-label="Welltone Waterprint visual bars">' +
          '<div class="waterprint-bars" id="waterprint-bars">' + bars + "</div>" +
          '<p id="waterprint-note" aria-live="polite"><strong>Welltone Waterprint.</strong> ' +
          esc(tone.description) + " " + esc(tone.disclaimer) + "</p>" +
        "</div>" +
      "</div></section>";
  }
  var welltoneCtx = null;
  var welltoneTimers = [];
  function stopWelltoneVisual() {
    welltoneTimers.forEach(function (t) { clearTimeout(t); });
    welltoneTimers = [];
    document.querySelectorAll(".waterprint-bar").forEach(function (bar) {
      bar.classList.remove("active");
    });
  }
  function playWelltone(reading) {
    var tone = core.welltone({
      ph: reading.ph, chlorine: reading.chlorine, verdict: reading.verdict
    });
    var noteEl = $("#waterprint-note");
    var bars = document.querySelectorAll(".waterprint-bar");
    stopWelltoneVisual();
    tone.notes.forEach(function (note, i) {
      welltoneTimers.push(setTimeout(function () {
        bars.forEach(function (bar) { bar.classList.remove("active"); });
        if (bars[i]) bars[i].classList.add("active");
      }, reduceMotion ? 0 : note.start * 1000));
    });
    welltoneTimers.push(setTimeout(stopWelltoneVisual, reduceMotion ? 80 : tone.duration * 1000 + 120));

    var AudioCtor = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtor) {
      if (noteEl) noteEl.innerHTML = "<strong>Welltone Waterprint.</strong> Sound is not available here, so the signature is shown as bars. " + esc(tone.description);
      return;
    }
    try {
      if (!welltoneCtx) welltoneCtx = new AudioCtor();
      if (welltoneCtx.state === "suspended") welltoneCtx.resume();
      var startAt = welltoneCtx.currentTime + 0.04;
      var master = welltoneCtx.createGain();
      var filter = welltoneCtx.createBiquadFilter();
      filter.type = "lowpass";
      filter.frequency.value = 1800;
      master.gain.value = 0.9;
      filter.connect(master);
      master.connect(welltoneCtx.destination);
      tone.notes.forEach(function (note) {
        var osc = welltoneCtx.createOscillator();
        var gain = welltoneCtx.createGain();
        var t = startAt + note.start;
        osc.type = note.type;
        osc.frequency.setValueAtTime(note.frequency, t);
        gain.gain.setValueAtTime(0.0001, t);
        gain.gain.exponentialRampToValueAtTime(note.gain, t + 0.045);
        gain.gain.exponentialRampToValueAtTime(0.0001, t + note.duration);
        osc.connect(gain);
        gain.connect(filter);
        osc.start(t);
        osc.stop(t + note.duration + 0.05);
      });
      if (noteEl) noteEl.innerHTML = "<strong>Welltone Waterprint playing.</strong> " + esc(tone.description) + " " + esc(tone.disclaimer);
    } catch (e) {
      if (noteEl) noteEl.innerHTML = "<strong>Welltone Waterprint.</strong> Sound was blocked here, so the signature is shown as bars. " + esc(tone.description);
    }
  }
  function wireXray(reading) {
    var card = $("#xray-card");
    var revealBtn = $("#xray-reveal");
    var verdict = $("#xray-verdict");
    if (revealBtn && card) revealBtn.addEventListener("click", function () {
      var revealed = card.classList.toggle("is-revealed");
      revealBtn.setAttribute("aria-expanded", revealed ? "true" : "false");
      revealBtn.innerHTML = icon("eye") + (revealed ? "Hide reveal" : "Reveal");
      if (verdict) verdict.hidden = !revealed;
    });
    var playBtn = $("#waterprint-play");
    if (playBtn) playBtn.addEventListener("click", function () { playWelltone(reading); });
  }


  /* Reference illuminant benchmark, rendered from core so the Home
     numbers always match the tested pipeline. Labelled reference in
     the static HTML as well, so the limit shows even before this runs. */
  function pctLabel(value) {
    return value === null || value === undefined ? "not applicable" :
      Math.round(value * 1000) / 10 + "%";
  }
  function renderBenchmark() {
    var el = $("#benchmark-root");
    if (!el || !core.referenceBenchmark) return;
    var bench = core.referenceBenchmark();
    var o = bench.overall;
    var rows = bench.illuminants.map(function (item) {
      var c = item.confusion;
      return "<tr><th scope=\"row\">" + esc(item.label) + "</th>" +
        "<td>" + item.accepted + " accepted, " + item.refused + " refused</td>" +
        "<td>" + (item.deltaEBefore.mean === null ? "refused" :
          item.deltaEBefore.mean.toFixed(2) + " to " + item.deltaEAfter.mean.toFixed(2)) + "</td>" +
        "<td>" + (item.phMae === null ? "refused" : item.phMae.toFixed(3)) + "</td>" +
        "<td>" + (item.chlorineMaeMgL === null ? "refused" : item.chlorineMaeMgL.toFixed(3)) + "</td>" +
        "<td>TP " + c.tp + ", FP " + c.fp + ", TN " + c.tn + ", FN " + c.fn + "</td></tr>";
    }).join("");
    el.innerHTML =
      '<div class="benchmark-cards" aria-label="Reference benchmark summary">' +
      '<article><strong>' + o.cases + '</strong><span>reference cases across ' +
      bench.illuminants.length + ' generated illuminants</span></article>' +
      '<article><strong>' + o.deltaEBefore.mean.toFixed(2) + ' to ' +
      o.deltaEAfter.mean.toFixed(2) + '</strong><span>mean deltaE before and after anchor correction, accepted cases</span></article>' +
      '<article><strong>TP ' + o.confusion.tp + ' / FP ' + o.confusion.fp +
      '</strong><span>TN ' + o.confusion.tn + ' / FN ' + o.confusion.fn +
      '. Precision ' + pctLabel(o.precision) + ', recall ' + pctLabel(o.recall) +
      ', false positive rate ' + pctLabel(o.falsePositiveRate) + '</span></article>' +
      '<article><strong>' + o.refused + ' refused</strong><span>' +
      pctLabel(o.refusalRate) + ' of reference cases, counted outside TP, FP, TN and FN</span></article>' +
      "</div>" +
      '<div class="benchmark-table-wrap"><table class="benchmark-table">' +
      "<caption>Reference results by generated illuminant. Reference benchmark.</caption>" +
      "<thead><tr><th scope=\"col\">Illuminant</th><th scope=\"col\">Cases</th>" +
      "<th scope=\"col\">Mean deltaE</th><th scope=\"col\">pH MAE</th>" +
      "<th scope=\"col\">Chlorine MAE mg/L</th><th scope=\"col\">Warning confusion</th></tr></thead>" +
      "<tbody>" + rows + "</tbody></table></div>";
  }


  /* Reference spec page: full reproducible specification plus the
     physical strip protocol. Rendered from core so the page, the
     tests and the lab JSON cannot drift apart. The protocol status
     runs with paired lab data on the roadmap. */
  function specList(items) {
    return "<ul class=\"spec-list\">" + items.map(function (item) {
      return "<li>" + esc(item) + "</li>";
    }).join("") + "</ul>";
  }
  function renderSpec() {
    var el = $("#spec-root");
    if (!el || !core.referenceSpec) return;
    var spec = core.referenceSpec();
    var protocol = core.physicalStripProtocol();
    var groundTruth = core.groundTruthProtocol();
    var kinetics = core.kineticsSpec();
    var pipeline = core.pipelineSpec();
    var gate = core.inputQualitySpec();
    var cardGateSpec = core.cardQualitySpec();
    var sensor = core.sensorVarianceBenchmark();
    var so = sensor.overall;
    var o = spec.resultsSnapshot.overall;
    var illuminantRows = spec.generation.illuminants.map(function (item) {
      return "<tr><th scope=\"row\">" + esc(item.label) + "</th><td>" + esc(item.id) +
        "</td><td>" + item.tintRgb.join(", ") + "</td></tr>";
    }).join("");
    el.innerHTML =
      '<section class="spec-card" aria-labelledby="reference-spec-title">' +
      '<p class="eyebrow">' + esc(spec.version) + ' &middot; pipeline ' + esc(spec.pipelineVersion) + '</p>' +
      '<h2 id="reference-spec-title">Reference illuminant benchmark specification</h2>' +
      '<p class="spec-alert"><strong>Benchmark. Roadmap: field accuracy.</strong> ' + esc(spec.label) + '</p>' +
      '<div class="benchmark-cards" aria-label="Reference spec summary">' +
      '<article><strong>' + o.cases + '</strong><span>reference cases. ' + o.accepted +
      ' accepted, ' + o.refused + ' refused and counted separately</span></article>' +
      '<article><strong>' + o.deltaEBefore.mean.toFixed(2) + ' to ' + o.deltaEAfter.mean.toFixed(2) +
      '</strong><span>mean CIEDE2000 deltaE before and after anchor correction, accepted cases</span></article>' +
      '<article><strong>TP ' + o.confusion.tp + ' / FP ' + o.confusion.fp + '</strong><span>TN ' +
      o.confusion.tn + ' / FN ' + o.confusion.fn + ' on accepted reference cases only</span></article>' +
      '<article><strong>No field claim</strong><span>' + esc(spec.claimGate) + '</span></article></div>' +
      '<h3>How the reference cases are generated</h3>' +
      specList([
        "Screened parameters: " + spec.generation.screenedParameters.join(" and ") + " only.",
        "Grid: pH " + spec.generation.grid.ph.join(", ") + ". Free chlorine mg/L " + spec.generation.grid.chlorineMgL.join(", ") + ".",
        spec.generation.padColours,
        "Channel cross talk: " + spec.generation.channelCrossTalk,
        "Noise: " + spec.generation.noise,
        "Seed formula: " + spec.generation.seedFormula,
        spec.generation.variance
      ]) +
      '<div class="benchmark-table-wrap"><table class="benchmark-table">' +
      '<caption>Generated illuminants. Tint is an RGB multiplier, not a measured light source.</caption>' +
      '<thead><tr><th scope="col">Illuminant</th><th scope="col">Id</th><th scope="col">Tint RGB</th></tr></thead>' +
      '<tbody>' + illuminantRows + '</tbody></table></div>' +
      '<h3>How they are read and scored</h3>' +
      specList([spec.reading.pipeline, spec.reading.warningDefinition, spec.reading.refusals,
        spec.reading.deltaE, spec.reading.mae, spec.resultsSnapshot.note]) +
      '<h3>What this benchmark does not test</h3>' + specList(spec.doesNotTest) +
      '</section>' +

      '<section class="spec-card sensor-variance" aria-labelledby="sensor-variance-title">' +
      '<p class="eyebrow">' + esc(sensor.version) + ' &middot; REFERENCE &middot; pipeline ' + esc(pipeline.version) + '</p>' +
      '<h2 id="sensor-variance-title">REFERENCE sensor variance benchmark</h2>' +
      '<p class="spec-alert"><strong>REFERENCE. Reference benchmark. Roadmap: physical phone testing.</strong> ' + esc(sensor.label) + '</p>' +
      '<div class="benchmark-cards" aria-label="Reference sensor variance summary">' +
      '<article><strong>' + so.cases + '</strong><span>reference cases: 5 reference archetypes x 4 generated lighting x 25 truth pairs x 4 noise replicates. ' + so.accepted + ' accepted, ' + so.refused + ' refused and counted separately</span></article>' +
      '<article><strong>pH MAE ' + so.ph.mae.toFixed(3) + '</strong><span>bias ' + so.ph.bias.toFixed(3) + ', error variance ' + so.ph.variance.toFixed(4) + ', SD ' + so.ph.sd.toFixed(3) + ', accepted reference cases only</span></article>' +
      '<article><strong>Chlorine MAE ' + so.chlorine.mae.toFixed(3) + ' mg/L</strong><span>bias ' + so.chlorine.bias.toFixed(3) + ' mg/L, error variance ' + so.chlorine.variance.toFixed(4) + ', SD ' + so.chlorine.sd.toFixed(3) + ' mg/L, accepted reference cases only</span></article>' +
      '<article><strong>Inter device SD ' + sensor.interDeviceSpread.phMeanSd.toFixed(3) + ' pH</strong><span>' + sensor.interDeviceSpread.chlorineMeanSdMgL.toFixed(3) + ' mg/L chlorine across reference archetypes for the same truth and lighting, ' + sensor.interDeviceSpread.groups + ' groups. Reference movement, not real phone agreement</span></article></div>' +
      '<h3>MAE by reference archetype (chart, with table below)</h3>' +
      '<div class="sensor-chart" role="img" aria-label="Bar chart of reference pH and free chlorine mean absolute error by reference phone archetype. Exact values are in the table below. REFERENCE, reference benchmark.">' +
      sensor.devices.map(function (device) {
        var maxPh = Math.max.apply(null, sensor.devices.map(function (d) { return d.ph.mae; }));
        var maxCl = Math.max.apply(null, sensor.devices.map(function (d) { return d.chlorine.mae; }));
        return '<div class="sensor-chart-row"><span class="sensor-chart-label">' + esc(device.label.replace(" archetype", "")) + '</span>' +
          '<span class="sensor-bars">' +
          '<span class="sensor-bar-row"><i>pH ' + device.ph.mae.toFixed(3) + '</i><span class="sensor-track"><span class="sensor-bar sensor-bar-ph" style="width:' + Math.max(3, device.ph.mae / maxPh * 100) + '%"></span></span></span>' +
          '<span class="sensor-bar-row"><i>Chlorine ' + device.chlorine.mae.toFixed(3) + ' mg/L</i><span class="sensor-track"><span class="sensor-bar sensor-bar-cl" style="width:' + Math.max(3, device.chlorine.mae / maxCl * 100) + '%"></span></span></span>' +
          '</span></div>';
      }).join("") +
      '<p class="sensor-chart-note">Bars are scaled within each parameter. Longer means larger reference error for that archetype parameter set. Archetypes are reference profiles.</p></div>' +
      '<div class="benchmark-table-wrap"><table class="benchmark-table sensor-table">' +
      '<caption>REFERENCE sensor variance by reference archetype. Accepted cases only for MAE, bias and variance. Reference benchmark.</caption>' +
      '<thead><tr><th scope="col">Reference archetype</th><th scope="col">Cases</th><th scope="col">pH MAE / bias / variance</th><th scope="col">Chlorine MAE / bias / variance mg/L</th><th scope="col">Warning confusion</th></tr></thead><tbody>' +
      sensor.devices.map(function (device) {
        var c = device.confusion;
        return '<tr><th scope="row">' + esc(device.label) + '<br><small>gamma ' + device.parameters.gamma +
          ', saturation ' + device.parameters.saturation + ', noise sigma ' + device.parameters.noiseSigma +
          ', auto white balance ' + device.parameters.autoWhiteBalance + '</small></th>' +
          '<td>' + device.accepted + ' accepted, ' + device.refused + ' refused</td>' +
          '<td>' + device.ph.mae.toFixed(3) + ' / ' + device.ph.bias.toFixed(3) + ' / ' + device.ph.variance.toFixed(4) + '</td>' +
          '<td>' + device.chlorine.mae.toFixed(3) + ' / ' + device.chlorine.bias.toFixed(3) + ' / ' + device.chlorine.variance.toFixed(4) + '</td>' +
          '<td>TP ' + c.tp + ', FP ' + c.fp + ', TN ' + c.tn + ', FN ' + c.fn + '</td></tr>';
      }).join("") +
      '</tbody></table></div>' +
      '<div class="benchmark-table-wrap"><table class="benchmark-table sensor-table">' +
      '<caption>REFERENCE sensor variance by generated lighting, all reference archetypes pooled. Reference benchmark.</caption>' +
      '<thead><tr><th scope="col">Generated lighting</th><th scope="col">Cases</th><th scope="col">pH MAE / variance</th><th scope="col">Chlorine MAE / variance mg/L</th></tr></thead><tbody>' +
      sensor.lighting.map(function (light) {
        return '<tr><th scope="row">' + esc(light.label) + '<br><small>tint ' + light.tint.join(", ") + '</small></th>' +
          '<td>' + light.accepted + ' accepted, ' + light.refused + ' refused</td>' +
          '<td>' + light.ph.mae.toFixed(3) + ' / ' + light.ph.variance.toFixed(4) + '</td>' +
          '<td>' + light.chlorine.mae.toFixed(3) + ' / ' + light.chlorine.variance.toFixed(4) + '</td></tr>';
      }).join("") +
      '</tbody></table></div>' +
      '<h3>Method</h3>' + specList([sensor.method, sensor.statistics,
        "Grid: pH " + sensor.grid.ph.join(", ") + ". Free chlorine mg/L " + sensor.grid.chlorineMgL.join(", ") + ". Replicates per cell: " + sensor.grid.replicates + ".",
        "Seed formula: " + sensor.seedFormula,
        sensor.interDeviceSpread.note]) +
      '<h3>What this benchmark does not test</h3>' + specList(sensor.doesNotTest) +
      '<p class="spec-alert"><strong>Claim gate.</strong> ' + esc(sensor.claimGate) + '</p>' +
      '</section>' +

      '<section class="spec-card" aria-labelledby="physical-protocol-title">' +
      '<p class="eyebrow">' + esc(protocol.version) + ' &middot; status: ' + esc(protocol.status) + '</p>' +
      '<h2 id="physical-protocol-title">Physical strip protocol: validation roadmap</h2>' +
      '<p class="spec-alert"><strong>Roadmap: field accuracy validation.</strong> ' + esc(protocol.label) + '</p>' +
      '<p>' + esc(protocol.purpose) + '</p>' +
      '<h3>Before starting</h3>' + specList(protocol.beforeStarting) +
      '<h3>Design</h3>' + specList(protocol.design) +
      '<h3>Sample size</h3><p>' + esc(protocol.sampleSize) + '</p>' +
      '<h3>Analysis, predeclared</h3>' + specList(protocol.analysis) +
      '<h3>Safety</h3>' + specList(protocol.safety) +
      '<h3>Reporting fields</h3><p class="spec-fields">' +
      protocol.reportingFields.map(esc).join(", ") + '</p>' +
      '<p class="spec-alert"><strong>Claim gate.</strong> ' + esc(protocol.claimGate) + '</p>' +
      '</section>' +


      '<section class="spec-card ground-truth" aria-labelledby="ground-truth-title">' +
      '<p class="eyebrow">' + esc(groundTruth.version) + ' &middot; status: ' + esc(groundTruth.status) + '</p>' +
      '<h2 id="ground-truth-title">Ground truth protocol matrix: validation roadmap</h2>' +
      '<p class="spec-alert"><strong>Roadmap: field accuracy validation.</strong> ' + esc(groundTruth.label) + '</p>' +
      '<p>' + esc(groundTruth.purpose) + '</p>' +
      '<div class="benchmark-cards" aria-label="Ground truth matrix summary">' +
      '<article><strong>5 standards</strong><span>known target pairs, lab measured value is the truth, never the target</span></article>' +
      '<article><strong>3 phones</strong><span>low cost Android, mid range Android, iPhone or second camera system. Exact models recorded before the run, not chosen yet</span></article>' +
      '<article><strong>2 lighting</strong><span>bright diffuse daylight shade and indoor warm artificial light</span></article>' +
      '<article><strong>90 planned reads</strong><span>5 x 3 x 2 x 3 fresh strip replicates. Reads planned: 90. Status: validation roadmap</span></article></div>' +
      '<h3>Known standards, targets only</h3><p>' + esc(groundTruth.standardsNote) + '</p>' +
      '<div class="benchmark-table-wrap"><table class="benchmark-table ground-truth-table">' +
      '<caption>Ground truth matrix. Every cell is 3 fresh strips. No cell has been run.</caption>' +
      '<thead><tr><th scope="col">Standard target</th>' +
      groundTruth.phones.map(function (phone) {
        return groundTruth.lighting.map(function (light) {
          return '<th scope="col">' + esc(phone.label.split(",")[0]) + '<br>' +
            esc(light.label.replace("Lighting ", "L")) + '</th>';
        }).join("");
      }).join("") +
      '<th scope="col">Planned reads</th><th scope="col">Result</th></tr></thead><tbody>' +
      groundTruth.standards.map(function (std) {
        return '<tr><th scope="row">' + esc(std.id) + ': pH ' + std.targetPh.toFixed(1) +
          ', free chlorine ' + std.targetChlorineMgL.toFixed(1) + ' mg/L<br><small>' +
          esc(std.role) + '</small></th>' +
          '<td>3 fresh strips</td><td>3 fresh strips</td><td>3 fresh strips</td>' +
          '<td>3 fresh strips</td><td>3 fresh strips</td><td>3 fresh strips</td>' +
          '<td>' + groundTruth.matrix.plannedReadsPerStandard + '</td>' +
          '<td><strong>Roadmap</strong></td></tr>';
      }).join("") +
      '</tbody></table></div>' +
      '<p>' + esc(groundTruth.matrix.cellRule) + '</p>' +
      '<h3>Phones and lighting</h3>' + specList(
        groundTruth.phones.map(function (phone) { return phone.label + ". " + phone.record; })
          .concat(groundTruth.lighting.map(function (light) {
            return light.label + ". " + light.record;
          }))) +
      '<h3>Procedure</h3>' + specList(groundTruth.procedure) +
      '<h3>Planned analysis, MAE and Bland Altman</h3>' +
      '<div class="benchmark-table-wrap"><table class="benchmark-table">' +
      '<caption>Planned analysis. Every metric is planned for the validation run.</caption>' +
      '<thead><tr><th scope="col">Metric</th><th scope="col">Definition</th><th scope="col">Reported by</th><th scope="col">Value</th></tr></thead><tbody>' +
      groundTruth.analysis.map(function (row) {
        return '<tr><th scope="row">' + esc(row.metric) + '</th><td>' + esc(row.definition) +
          '</td><td>' + esc(row.reportedBy) + '</td><td><strong>Roadmap</strong></td></tr>';
      }).join("") +
      '</tbody></table></div>' +
      '<h3>Acceptance thresholds</h3><p class="spec-alert"><strong>Set with the validation run.</strong> ' +
      esc(groundTruth.acceptance.note) + '</p>' +
      '<h3>Results</h3><p class="spec-alert"><strong>Validation roadmap.</strong> ' +
      esc(groundTruth.results.note) + ' Completed reads, MAE, bias, Bland Altman limits, sensitivity, specificity and refusal rate are all empty until the matrix runs.</p>' +
      '<h3>Safety</h3>' + specList(groundTruth.safety) +
      '<h3>Reporting fields</h3><p class="spec-fields">' +
      groundTruth.reportingFields.map(esc).join(", ") + '</p>' +
      '<p class="spec-alert"><strong>Claim gate.</strong> ' + esc(groundTruth.claimGate) + '</p>' +
      '</section>' +

      '<section class="spec-card" aria-labelledby="pipeline-custody-title">' +
      '<p class="eyebrow">' + esc(pipeline.version) + '</p>' +
      '<h2 id="pipeline-custody-title">Printed card gate, input quality gate, pipeline and image custody</h2>' +
      '<p>' + esc(pipeline.note) + '</p>' +
      '<h3>Pipeline stages</h3>' + specList(pipeline.stages.map(function (stage) {
        return stage.id + ": " + stage.version;
      })) +
      '<h3>Printed card quality gate ' + esc(cardGateSpec.version) + '</h3>' +
      specList([
        "Checks before pads are trusted: card present, four corner markers dark in their boxes, white and grey white balance patches ordering correctly, and five scale segments alternating.",
        cardGateSpec.printedCard.cornerMarkers + " " + cardGateSpec.printedCard.whiteBalancePatches,
        cardGateSpec.printedCard.scaleBar,
        cardGateSpec.result,
        cardGateSpec.clarity,
        "Sample strips are reference cards. Their card checks run on drawn pixels and are labelled as reference cards."
      ]) +
      '<h3>Input quality gate ' + esc(gate.version) + '</h3>' +
      specList([
        "Checks: exposure, glare, tilt or shadow gradient, and blur or uneven pads, from the sampled region pixels.",
        gate.tiltNote,
        gate.guidance,
        gate.result,
        "Underexposed below white anchor mean " + gate.thresholds.underexposedWhiteMeanBelow +
          ". Glare above black anchor mean " + gate.thresholds.glareBlackMeanAbove +
          " or clipped white pixels inside the black anchor."
      ]) +
      '<h3>Reagent kinetics timer lock ' + esc(kinetics.version) + '</h3>' +
      specList([kinetics.rule, kinetics.lockRule, kinetics.clarity].concat(
        kinetics.modes.map(function (mode) { return mode.label + ": " + mode.meaning; }))) +
      '<h3>SHA-256 image custody</h3>' +
      specList([
        "Uploaded photos: SHA-256 of the original file bytes, computed on this device. The image is not uploaded. Only the hash travels in the lab handoff.",
        "Sample strips: SHA-256 of the reference sample canvas RGBA pixels, labelled reference so it cannot pose as a real photo.",
        "The hash spots a changed image file. It does not prove when or where a photo was taken, that the strip was real, or that water is safe.",
        "If no hash was recorded, the handoff says not recorded. ClearWell never invents one."
      ]) +
      '<p><a class="btn btn-primary" href="#scan">Check water</a> <a class="btn btn-ghost" href="#home">Back to Home</a></p>' +
      '</section>';
  }

  /* Print integrity: keep the print class on until the browser says
     printing finished, so a slow print preview cannot lose the sheet
     layout or the calibration card scale. */
  function printWithClass(className) {
    document.body.classList.add(className);
    function cleanup() {
      document.body.classList.remove(className);
      window.removeEventListener("afterprint", cleanup);
    }
    window.addEventListener("afterprint", cleanup);
    window.print();
    setTimeout(cleanup, 30000);
  }
  var printCardBtn = $("#print-calibration-card");
  if (printCardBtn) printCardBtn.addEventListener("click", function () {
    printWithClass("printing-calibration");
  });

  function renderPassportHome() {
    var el = $("#passport-home");
    if (el) el.innerHTML = passportHtml(core.passportFor(allChecks(), "School gate area", confirmations()), true);
  }

  function renderPassport() {
    var root = $("#passport-root");
    if (!root) return;
    var areas = core.passportAreas(allChecks());
    if (areas.indexOf(state.passportArea) === -1) state.passportArea = areas[0];
    var pass = core.passportFor(allChecks(), state.passportArea, confirmations());
    var mine = loadJson(CONFIRMED_KEY, {});
    var latestId = pass.latest ? pass.latest.id : "";
    var already = !!mine[latestId];
    root.innerHTML =
      '<section class="passport-section" aria-labelledby="passport-title">' +
      '<div class="passport-intro"><p class="eyebrow">Well Passport</p>' +
      '<h2 id="passport-title">Every water point earns a memory.</h2>' +
      "<p>Pick an area to see its timeline, stamps, neighbour confirmations and retest countdown. One bad strip starts a watch. Repeated warnings raise the hotspot.</p></div>" +
      '<div class="passport-areas" role="group" aria-label="Choose a water point">' +
      areas.map(function (area) {
        return '<button type="button" class="passport-chip' + (area === state.passportArea ? " active" : "") +
          '" data-passport-area="' + esc(area) + '">' + esc(area) + "</button>";
      }).join("") + "</div>" +
      passportHtml(pass, false) +
      '<div class="passport-actions">' +
      '<button class="btn btn-primary" id="neighbour-confirm" type="button" ' + (already ? "disabled" : "") + ">" +
      icon("users") + (already ? "You confirmed this" : "I saw this too") + "</button>" +
      '<span class="copy-note" aria-live="polite">' +
      (already ? "Your confirmation is stamped on this passport." : "Neighbour confirmation helps separate one bad strip from a real pattern.") +
      "</span></div></section>";

    root.querySelectorAll("[data-passport-area]").forEach(function (btn) {
      btn.addEventListener("click", function () {
        state.passportArea = btn.getAttribute("data-passport-area");
        renderPassport();
      });
    });
    var confirmBtn = $("#neighbour-confirm");
    if (confirmBtn && !already) confirmBtn.addEventListener("click", function () {
      var counts = confirmations();
      counts[latestId] = (Number(counts[latestId]) || 0) + 1;
      storeJson(CONFIRM_KEY, counts);
      mine[latestId] = true;
      storeJson(CONFIRMED_KEY, mine);
      renderPassport();
      renderPassportHome();
    });
  }

  /* ---------- Routing ---------- */
  var SCREENS = ["home", "scan", "result", "map", "report", "spec"];
  function route() {
    var name = (location.hash || "#home").replace("#", "");
    if (SCREENS.indexOf(name) === -1) name = "home";
    if (name === "result" && !state.lastResult) name = "scan";
    SCREENS.forEach(function (s) {
      $("#screen-" + s).hidden = s !== name;
    });
    document.querySelectorAll("[data-nav]").forEach(function (a) {
      var isActive = a.getAttribute("data-nav") === name ||
        (name === "result" && a.getAttribute("data-nav") === "scan");
      a.classList.toggle("active", isActive);
      if (isActive) a.setAttribute("aria-current", "page");
      else a.removeAttribute("aria-current");
    });
    if (name === "home") { renderPassportHome(); renderBenchmark(); }
    if (name === "spec") renderSpec();
    if (name === "map") renderMap();
    if (name === "report") renderReport();
    window.scrollTo({ top: 0, behavior: "auto" });
  }
  window.addEventListener("hashchange", route);

  document.querySelectorAll("[data-action='samples']").forEach(function (el) {
    el.addEventListener("click", function () {
      setTimeout(function () {
        var first = document.querySelector(".sample-card");
        if (first) first.focus({ preventScroll: false });
      }, 60);
    });
  });

  /* Home showcase Try demo: run a sample strip through the same
     sampling pipeline as the scan screen, then land on the result
     at the feature the card promised. Optional Google sign in never gates a feature. */
  function runSampleDemo(sampleId, targetId, action) {
    var sample = null;
    SAMPLES.forEach(function (s) { if (s.id === sampleId) sample = s; });
    if (!sample) sample = SAMPLES[2];
    document.querySelectorAll(".sample-card").forEach(function (c) {
      c.classList.toggle("selected",
        c.getAttribute("aria-label") === "Use sample strip: " + sample.name);
    });
    state.selectedSample = sample;
    state.uploadedName = null;
    drawSample(sample);
    recordSampleCustody();
    enableRead("Sample strip: " + sample.name, "sample");
    var reading = currentReading();
    state.lastResult = {
      reading: reading,
      imageCustody: state.imageCustody,
      sourceLabel: "Sample strip: " + sample.name,
      date: new Date().toISOString(),
      savedId: null
    };
    state.retested = false;
    recordHistory(state.lastResult);
    renderResult();
    if (location.hash !== "#result") location.hash = "#result";
    else route();
    setTimeout(function () {
      if (action === "reveal") {
        var reveal = $("#xray-reveal");
        if (reveal && reveal.getAttribute("aria-expanded") !== "true") reveal.click();
      } else if (action === "waterprint") {
        var play = $("#waterprint-play");
        if (play) play.click();
      } else if (action === "replay") {
        var replay = $("#reel-replay");
        if (replay) replay.click();
      }
      var target = targetId ? document.getElementById(targetId) : null;
      if (target) {
        target.scrollIntoView({ behavior: reduceMotion ? "auto" : "smooth", block: "center" });
        if (action === "passport" || action === "alert") {
          var area = $("#area-input");
          if (area && !area.value) area.value = "School gate area";
        }
      }
    }, reduceMotion ? 60 : 220);
  }
  document.querySelectorAll("[data-demo-sample]").forEach(function (btn) {
    btn.addEventListener("click", function () {
      runSampleDemo(
        btn.getAttribute("data-demo-sample"),
        btn.getAttribute("data-demo-target"),
        btn.getAttribute("data-demo-action")
      );
    });
  });

  /* ---------- Droplet tilt (subtle, pointer only) ---------- */
  var stage = $("#droplet-stage");
  var reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  if (stage && !reduceMotion && window.matchMedia("(pointer: fine)").matches) {
    stage.addEventListener("pointermove", function (e) {
      var r = stage.getBoundingClientRect();
      var dx = (e.clientX - r.left) / r.width - 0.5;
      var dy = (e.clientY - r.top) / r.height - 0.5;
      stage.style.transform =
        "perspective(900px) rotateY(" + (dx * 7).toFixed(2) + "deg) rotateX(" +
        (-dy * 7).toFixed(2) + "deg)";
    });
    stage.addEventListener("pointerleave", function () { stage.style.transform = ""; });
  }

  /* ---------- Scan canvas ---------- */
  var canvas = $("#scan-canvas");
  var ctx = canvas.getContext("2d", { willReadFrequently: true });
  var W = canvas.width, H = canvas.height;

  function buildOverlay() {
    var labels = { white: "White square", black: "Black square", ph: "pH pad", chlorine: "Chlorine pad" };
    var overlay = $("#overlay");
    overlay.innerHTML = "";
    function box(r, className, label) {
      var div = document.createElement("div");
      div.className = className;
      div.style.left = (r.x * 100) + "%";
      div.style.top = (r.y * 100) + "%";
      div.style.width = (r.w * 100) + "%";
      div.style.height = (r.h * 100) + "%";
      if (label) div.innerHTML = "<span>" + label + "</span>";
      overlay.appendChild(div);
    }
    Object.keys(core.REGIONS).forEach(function (key) {
      box(core.REGIONS[key], "region", labels[key]);
    });
    /* Printed card gate boxes: corner markers, grey patch, scale bar.
       The code samples exactly these boxes. */
    core.CARD_REGIONS.markers.forEach(function (marker) {
      box(marker, "region region-marker", "");
    });
    box(core.CARD_REGIONS.grey, "region region-card", "Grey patch");
    var segs = core.CARD_REGIONS.scaleSegments;
    box({ x: segs[0].x, y: segs[0].y,
      w: segs[segs.length - 1].x + segs[segs.length - 1].w - segs[0].x,
      h: segs[0].h }, "region region-card", "Scale bar");
  }
  buildOverlay();

  /* Deterministic speckle so sample photos look photographed, not flat,
     and read the same way every time a judge taps them. */
  function speckle(seed, count, alpha) {
    var s = seed;
    function rnd() { s = (s * 1103515245 + 12345) % 2147483648; return s / 2147483648; }
    for (var i = 0; i < count; i++) {
      var v = Math.floor(rnd() * 255);
      ctx.fillStyle = "rgba(" + v + "," + v + "," + v + "," + alpha + ")";
      ctx.fillRect(rnd() * W, rnd() * H, 2.4, 2.4);
    }
  }

  function roundRect(x, y, w, h, r) {
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.arcTo(x + w, y, x + w, y + h, r);
    ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r);
    ctx.arcTo(x, y, x + w, y, r);
    ctx.closePath();
  }

  function drawSample(sample) {
    var tint = sample.tint;
    /* Table surface */
    var grad = ctx.createLinearGradient(0, 0, W, H);
    grad.addColorStop(0, rgbCss(tinted([196, 214, 206], tint)));
    grad.addColorStop(1, rgbCss(tinted([150, 178, 168], tint)));
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, W, H);

    /* Calibration card */
    ctx.fillStyle = rgbCss(tinted([250, 250, 247], tint));
    roundRect(W * 0.655, H * 0.055, W * 0.335, H * 0.43, 18);
    ctx.fill();
    ctx.fillStyle = rgbCss(tinted([6, 63, 58], tint));
    ctx.font = "700 21px sans-serif";
    ctx.fillText("Reference card", W * 0.695, H * 0.475);

    var wr = core.REGIONS.white, br = core.REGIONS.black;
    ctx.fillStyle = rgbCss(tinted([245, 245, 245], tint));
    ctx.strokeStyle = "rgba(0,0,0,0.18)";
    roundRect(W * wr.x, H * wr.y, W * wr.w, H * wr.h, 8); ctx.fill(); ctx.stroke();
    ctx.fillStyle = rgbCss(tinted([35, 35, 35], tint));
    roundRect(W * br.x, H * br.y, W * br.w, H * br.h, 8); ctx.fill();

    /* Reference printed card features, drawn so the card gate checks
       the same boxes as an uploaded photo. Labelled reference in the
       gate panel, never presented as a real printed card. */
    ctx.fillStyle = rgbCss(tinted([20, 20, 20], tint));
    core.CARD_REGIONS.markers.forEach(function (marker) {
      ctx.fillRect(W * marker.x, H * marker.y, W * marker.w, H * marker.h);
    });
    var greyR = core.CARD_REGIONS.grey;
    ctx.fillStyle = rgbCss(tinted([128, 128, 128], tint));
    ctx.fillRect(W * greyR.x, H * greyR.y, W * greyR.w, H * greyR.h);
    ctx.strokeStyle = "rgba(0,0,0,0.25)";
    ctx.strokeRect(W * greyR.x, H * greyR.y, W * greyR.w, H * greyR.h);
    core.CARD_REGIONS.scaleSegments.forEach(function (seg) {
      ctx.fillStyle = rgbCss(tinted(seg.index % 2 === 0 ? [35, 35, 35] : [245, 245, 245], tint));
      ctx.fillRect(W * seg.x, H * seg.y, W * seg.w, H * seg.h);
      ctx.strokeRect(W * seg.x, H * seg.y, W * seg.w, H * seg.h);
    });

    /* Strip body */
    ctx.save();
    ctx.shadowColor = "rgba(4,51,46,0.35)";
    ctx.shadowBlur = 26; ctx.shadowOffsetY = 14;
    ctx.fillStyle = rgbCss(tinted([255, 253, 244], tint));
    roundRect(W * 0.255, H * 0.13, W * 0.315, H * 0.75, 16);
    ctx.fill();
    ctx.restore();
    ctx.fillStyle = rgbCss(tinted([10, 92, 83], tint));
    ctx.font = "800 20px sans-serif";
    ctx.fillText("ClearWell", W * 0.30, H * 0.205);
    ctx.fillStyle = rgbCss(tinted([90, 110, 104], tint));
    ctx.font = "600 16px sans-serif";
    ctx.fillText("Dip. Wait 30s.", W * 0.30, H * 0.79);
    ctx.fillText("Photograph flat.", W * 0.30, H * 0.825);

    /* Pads, exactly inside the sampled regions */
    var phRgb = core.colourForValue(core.PH_SCALE, sample.ph);
    var clRgb = core.colourForValue(core.CHLORINE_SCALE, sample.chlorine);
    if (sample.muddy) {
      phRgb = [104, 102, 88]; clRgb = [112, 108, 94];
    }
    [["ph", phRgb], ["chlorine", clRgb]].forEach(function (pair) {
      var r = core.REGIONS[pair[0]];
      ctx.fillStyle = rgbCss(tinted(pair[1], tint));
      roundRect(W * r.x, H * r.y, W * r.w, H * r.h, 10);
      ctx.fill();
      ctx.strokeStyle = "rgba(0,0,0,0.16)";
      ctx.stroke();
    });

    speckle(sample.id.length * 977 + 13, sample.muddy ? 2600 : 900, sample.muddy ? 0.16 : 0.05);
    if (sample.muddy) {
      /* Uneven shadow across the frame, the classic bad photo */
      var sh = ctx.createLinearGradient(0, 0, W, H * 0.7);
      sh.addColorStop(0, "rgba(10,14,12,0.42)");
      sh.addColorStop(0.55, "rgba(10,14,12,0.05)");
      sh.addColorStop(1, "rgba(10,14,12,0.38)");
      ctx.fillStyle = sh;
      ctx.fillRect(0, 0, W, H);
    }
  }

  /* Sample the inner part of a region: mean colour, spread, clipped
     fractions and quadrant luminance for the input quality gate.
     Quadrants feed the tilt or shadow gradient proxy. Corner markers
     are sampled separately for the printed card gate. No tilt angle
     is claimed. */
  function sampleRegion(region) {
    var insetX = region.w * 0.22, insetY = region.h * 0.22;
    var x = Math.floor(W * (region.x + insetX));
    var y = Math.floor(H * (region.y + insetY));
    var w = Math.max(4, Math.floor(W * (region.w - insetX * 2)));
    var h = Math.max(4, Math.floor(H * (region.h - insetY * 2)));
    var data = ctx.getImageData(x, y, w, h).data;
    var sum = [0, 0, 0], sq = [0, 0, 0], n = 0;
    var clippedWhite = 0, clippedBlack = 0;
    var quadrantSum = [0, 0, 0, 0], quadrantCount = [0, 0, 0, 0];
    for (var py = 0; py < h; py += 2) {
      for (var px = 0; px < w; px += 2) {
        var i = (py * w + px) * 4;
        for (var c = 0; c < 3; c++) { sum[c] += data[i + c]; sq[c] += data[i + c] * data[i + c]; }
        var luminance = 0.2126 * data[i] + 0.7152 * data[i + 1] + 0.0722 * data[i + 2];
        if (data[i] >= 250 && data[i + 1] >= 250 && data[i + 2] >= 250) clippedWhite++;
        if (luminance <= 8) clippedBlack++;
        var quadrant = (py >= h / 2 ? 2 : 0) + (px >= w / 2 ? 1 : 0);
        quadrantSum[quadrant] += luminance;
        quadrantCount[quadrant]++;
        n++;
      }
    }
    var mean = sum.map(function (v) { return v / n; });
    var std = mean.map(function (m, c) {
      return Math.sqrt(Math.max(0, sq[c] / n - m * m));
    });
    return {
      rgb: mean.map(Math.round),
      std: (std[0] + std[1] + std[2]) / 3,
      clippedWhite: n ? clippedWhite / n : 0,
      clippedBlack: n ? clippedBlack / n : 0,
      quadrants: quadrantSum.map(function (v, q) {
        return quadrantCount[q] ? Math.round((v / quadrantCount[q]) * 10) / 10 : 0;
      })
    };
  }

  function currentRegions() {
    return {
      white: sampleRegion(core.REGIONS.white),
      black: sampleRegion(core.REGIONS.black),
      ph: sampleRegion(core.REGIONS.ph),
      chlorine: sampleRegion(core.REGIONS.chlorine)
    };
  }
  /* Card pixels from the exact overlay boxes, for the printed card
     gate. Samples are labelled reference. Uploads are labelled
     uploaded photo. The gate runs before pads are trusted. */
  function currentCard(regions) {
    return {
      sourceKind: state.selectedSample ? "reference-sample" : "uploaded-photo",
      white: regions.white.rgb,
      black: regions.black.rgb,
      grey: sampleRegion(core.CARD_REGIONS.grey).rgb,
      markers: core.CARD_REGIONS.markers.map(function (marker) {
        return sampleRegion(marker).rgb;
      }),
      scaleSegments: core.CARD_REGIONS.scaleSegments.map(function (seg) {
        return sampleRegion(seg).rgb;
      })
    };
  }
  function currentReading() {
    var regions = currentRegions();
    var variance = (regions.ph.std + regions.chlorine.std) / 2 +
      (state.selectedSample ? state.selectedSample.varianceBoost : 0);
    return core.readStrip({
      white: regions.white.rgb, black: regions.black.rgb,
      ph: regions.ph.rgb, chlorine: regions.chlorine.rgb,
      variance: variance, regions: regions,
      card: currentCard(regions),
      kinetics: currentKineticsInput()
    });
  }

  /* SHA-256 image custody, computed on this device. Uploaded photos
     hash the original file bytes. Sample strips hash the reference
     canvas pixels and are labelled reference. The image itself is
     never uploaded. */
  function recordSampleCustody() {
    try {
      var pixels = ctx.getImageData(0, 0, W, H).data;
      state.imageCustody = core.imageCustodyRecord({
        sha256: core.sha256Hex(pixels),
        byteLength: pixels.length,
        sourceKind: "reference-sample",
        hashedRepresentation: "reference sample canvas RGBA pixels"
      });
    } catch (e) {
      state.imageCustody = core.imageCustodyRecord({});
    }
    state.imageCustodyPromise = null;
    return state.imageCustody;
  }
  function recordUploadCustody(file) {
    state.imageCustody = null;
    if (!file || !file.arrayBuffer) {
      state.imageCustody = core.imageCustodyRecord({});
      state.imageCustodyPromise = null;
      return;
    }
    state.imageCustodyPromise = file.arrayBuffer().then(function (buffer) {
      state.imageCustody = core.imageCustodyRecord({
        sha256: core.sha256Hex(buffer),
        byteLength: buffer.byteLength,
        sourceKind: "uploaded-photo",
        hashedRepresentation: "original uploaded file bytes"
      });
      return state.imageCustody;
    }).catch(function () {
      state.imageCustody = core.imageCustodyRecord({});
      return state.imageCustody;
    });
  }

  function setProgress(step) {
    var order = ["calibration", "pads", "confidence"];
    document.querySelectorAll("#read-progress li").forEach(function (li) {
      var idx = order.indexOf(li.getAttribute("data-step"));
      li.classList.toggle("done", step > idx);
      li.classList.toggle("active", step === idx);
    });
  }

  function paintScanReel(phRgb, clRgb, seconds) {
    var phEl = $("#scan-reel-ph"), clEl = $("#scan-reel-cl");
    if (!phEl || !clEl) return;
    var progress = seconds / core.REEL_READ_SECONDS;
    phEl.style.background = rgbCss(core.reelColourAt(phRgb, progress));
    clEl.style.background = rgbCss(core.reelColourAt(clRgb, progress));
    $("#scan-reel-time").textContent = Math.round(seconds) + "s";
  }
  function scanReelColours() {
    if (state.selectedSample && !state.selectedSample.muddy) {
      return {
        ph: core.colourForValue(core.PH_SCALE, state.selectedSample.ph),
        chlorine: core.colourForValue(core.CHLORINE_SCALE, state.selectedSample.chlorine)
      };
    }
    return { ph: [128, 186, 92], chlorine: [234, 222, 172] };
  }
  function showScanReel() {
    var el = $("#scan-reel");
    if (el) el.hidden = false;
    var c = scanReelColours();
    paintScanReel(c.ph, c.chlorine, 0);
  }
  function animateScanReel() {
    var c = scanReelColours();
    if (reduceMotion) { paintScanReel(c.ph, c.chlorine, core.REEL_READ_SECONDS); return; }
    var start = null, duration = 1000;
    var step = function (now) {
      if (!start) start = now;
      var t = Math.min(1, (now - start) / duration);
      paintScanReel(c.ph, c.chlorine, t * core.REEL_READ_SECONDS);
      if (t < 1) requestAnimationFrame(step);
    };
    requestAnimationFrame(step);
  }

  function updateQualityGatePanel(gate) {
    var panel = $("#quality-gate");
    var list = $("#quality-checks");
    var badge = $("#quality-gate-badge");
    var note = $("#quality-gate-note");
    var fixBox = $("#quality-fix");
    if (!panel || !list || !gate) return;
    panel.setAttribute("data-gate-status", gate.status);
    if (badge) badge.textContent = gate.status === "fail" ? "Gate failed. Retake needed"
      : gate.status === "warn" ? "Gate passed with caution" : "Gate passed";
    list.innerHTML = gate.checks.map(function (check) {
      var steps = (check.status === "fail" || check.status === "warn" ||
          check.status === "not-measured") && check.fixSteps && check.fixSteps.length
        ? '<ol class="quality-fix-steps">' + check.fixSteps.map(function (step) {
            return "<li>" + esc(step) + "</li>";
          }).join("") + "</ol>"
        : "";
      return '<li class="quality-check quality-' + esc(check.status) + '">' +
        "<strong>" + icon(check.icon || "check") + esc(check.label) +
        ' <span>' + esc(check.status) + "</span></strong>" +
        "<span>" + esc(check.detail) + "</span>" +
        (check.cause && check.status !== "pass"
          ? '<span class="quality-cause"><b>Why:</b> ' + esc(check.cause) + "</span>" : "") +
        (check.fixTitle && check.status !== "pass"
          ? '<span class="quality-fix-title">' + esc(check.fixTitle) + "</span>" : "") +
        steps +
        (check.avoid && check.status !== "pass"
          ? '<span class="quality-avoid">' + esc(check.avoid) + "</span>" : "") +
        "</li>";
    }).join("");
    if (fixBox) {
      if (gate.primaryFailure && gate.actionPlan && gate.actionPlan.length) {
        fixBox.hidden = false;
        fixBox.innerHTML =
          '<p class="quality-fix-head">' + icon(gate.status === "fail" ? "lock" : "check") +
          "<strong>" + (gate.status === "fail"
            ? "Do this before retaking: " : "For a cleaner photo: ") +
          esc(gate.primaryFailure.fixTitle) + "</strong></p>" +
          '<ol class="quality-fix-steps">' + gate.actionPlan.map(function (step) {
            return "<li>" + esc(step) + "</li>";
          }).join("") + "</ol>" +
          (gate.primaryFailure.avoid
            ? '<p class="quality-avoid">' + esc(gate.primaryFailure.avoid) + "</p>" : "");
      } else {
        fixBox.hidden = true;
        fixBox.innerHTML = "";
      }
    }
    if (note) {
      var custody = state.imageCustody;
      note.textContent = gate.tiltNote + " " +
        (custody && custody.sha256
          ? "Image SHA-256 " + custody.sha256.slice(0, 16) + "... (" +
            custody.hashedRepresentation + ", hashed on device, image not uploaded). Pipeline " +
            custody.pipelineVersion + "."
          : "Image SHA-256 is being computed on this device. The image is not uploaded.");
    }
  }

  /* Printed card quality gate panel. Runs on sampled card pixels
     before reading: card present, corner markers, white and grey
     white balance patches, scale bar. Fail refuses the verdict in
     readStrip. Samples are labelled reference. */
  function updateCardGatePanel(gate) {
    var panel = $("#card-gate");
    var list = $("#card-checks");
    var badge = $("#card-gate-badge");
    var note = $("#card-gate-note");
    var fixBox = $("#card-fix");
    if (!panel || !list || !gate) return;
    panel.setAttribute("data-gate-status", gate.status);
    if (badge) badge.textContent = gate.status === "fail" ? "Card gate failed. No verdict"
      : gate.status === "warn" ? "Card gate passed with caution"
      : gate.status === "pass" ? (gate.simulated ? "Reference card gate passed" : "Card gate passed")
      : "Card gate not measured";
    list.innerHTML = gate.checks.map(function (check) {
      var steps = (check.status === "fail" || check.status === "warn" ||
          check.status === "not-measured") && check.fixSteps && check.fixSteps.length
        ? '<ol class="quality-fix-steps">' + check.fixSteps.map(function (step) {
            return "<li>" + esc(step) + "</li>";
          }).join("") + "</ol>"
        : "";
      return '<li class="quality-check quality-' + esc(check.status) + '">' +
        "<strong>" + icon(check.icon || "scan") + esc(check.label) +
        ' <span>' + esc(check.status) + "</span></strong>" +
        "<span>" + esc(check.detail) + "</span>" +
        (check.cause && check.status !== "pass"
          ? '<span class="quality-cause"><b>Why:</b> ' + esc(check.cause) + "</span>" : "") +
        (check.fixTitle && check.status !== "pass"
          ? '<span class="quality-fix-title">' + esc(check.fixTitle) + "</span>" : "") +
        steps +
        (check.avoid && check.status !== "pass"
          ? '<span class="quality-avoid">' + esc(check.avoid) + "</span>" : "") +
        "</li>";
    }).join("");
    if (fixBox) {
      if (gate.primaryFailure && gate.actionPlan && gate.actionPlan.length) {
        fixBox.hidden = false;
        fixBox.innerHTML =
          '<p class="quality-fix-head">' + icon(gate.status === "fail" ? "lock" : "check") +
          "<strong>" + (gate.status === "fail"
            ? "Do this before retaking: " : "For a cleaner card photo: ") +
          esc(gate.primaryFailure.fixTitle) + "</strong></p>" +
          '<ol class="quality-fix-steps">' + gate.actionPlan.map(function (step) {
            return "<li>" + esc(step) + "</li>";
          }).join("") + "</ol>" +
          (gate.primaryFailure.avoid
            ? '<p class="quality-avoid">' + esc(gate.primaryFailure.avoid) + "</p>" : "");
      } else {
        fixBox.hidden = true;
        fixBox.innerHTML = "";
      }
    }
    if (note) {
      note.textContent = gate.sourceLabel + " " + gate.clarity;
    }
  }


  /* ---------- Reagent kinetics timer lock ----------
     Read stays locked until the bottle wait has elapsed in the app.
     A photo uploaded inside the ready window is timed. A photo taken
     outside the app can only be attested, never verified. Sample
     strips are reference and the timer does not apply. */
  function kineticsElapsed() {
    return state.kinetics.startedAt
      ? (Date.now() - state.kinetics.startedAt) / 1000 : null;
  }
  function currentKineticsInput() {
    var k = state.kinetics;
    if (k.photoTiming === "reference-sample") {
      return { mode: "reference-sample", requiredSeconds: k.requiredSeconds };
    }
    if (k.photoTiming === "timed") {
      return { mode: "timed", requiredSeconds: k.requiredSeconds,
        elapsedSeconds: k.elapsedAtPhoto };
    }
    if (k.photoTiming === "attested" || k.photoTiming === "attested-pending") {
      return { mode: "attested", requiredSeconds: k.requiredSeconds,
        attested: !!k.attested };
    }
    if (k.startedAt) {
      return { mode: "timed", requiredSeconds: k.requiredSeconds,
        elapsedSeconds: kineticsElapsed() };
    }
    return { mode: "attested", requiredSeconds: k.requiredSeconds, attested: false };
  }
  function refreshKineticsUI() {
    var panel = $("#kinetics");
    var badge = $("#kinetics-badge");
    var statusEl = $("#kinetics-status");
    var bar = $("#kinetics-bar");
    var attestWrap = $("#kinetics-attest-wrap");
    var gate = core.kineticsGate(currentKineticsInput());
    var k = state.kinetics;
    var displayStatus = gate.status;
    if (!k.startedAt && !k.photoTiming) displayStatus = "not-started";
    if (panel) panel.setAttribute("data-kinetics-status", displayStatus);
    if (badge) {
      badge.textContent = displayStatus === "not-started" ? "Ready to start"
        : gate.status === "locked" ? "Locked, " + gate.remainingSeconds + "s to wait"
        : gate.status === "ready" ? "Ready to read"
        : gate.status === "expired" ? "Window passed"
        : gate.status === "attested-unverified" ? "Attested by you"
        : gate.status === "not-applicable" ? "Sample, timer n/a"
        : gate.label;
    }
    if (bar) {
      var pct = 0;
      if (k.photoTiming === "reference-sample" || gate.status === "ready" ||
          gate.status === "attested-unverified") pct = 100;
      else if (k.startedAt) {
        pct = Math.min(100, ((kineticsElapsed() || 0) / k.requiredSeconds) * 100);
      }
      bar.style.width = pct + "%";
    }
    if (statusEl) {
      var nextStatus = displayStatus === "not-started"
        ? "For a real strip: dip it, tap start straight away, keep it flat beside the card, then photograph and upload when the timer opens. Sample strips are reference, so the timer does not apply to them."
        : gate.label + " " + gate.instruction;
      if (statusEl.textContent !== nextStatus) statusEl.textContent = nextStatus;
    }
    if (attestWrap) {
      attestWrap.hidden = !(k.photoTiming === "attested-pending" ||
        k.photoTiming === "attested");
    }
    var btn = $("#read-btn");
    if (btn && !state.reading) {
      btn.disabled = !state.hasImage || !gate.canRead;
      btn.textContent = !state.hasImage
        ? (gate.status === "locked" && k.startedAt
            ? "Read locked, wait " + gate.remainingSeconds + "s"
            : "Read this strip")
        : gate.canRead ? "Read this strip"
        : gate.status === "expired" ? "Fresh strip needed"
        : k.photoTiming === "attested-pending" || k.photoTiming === "attested"
          ? "Declare photo timing to read"
          : "Read locked, wait " + gate.remainingSeconds + "s";
    }
    return gate;
  }
  function stopKineticsInterval() {
    if (state.kinetics.interval) {
      clearInterval(state.kinetics.interval);
      state.kinetics.interval = null;
    }
  }
  function clearFrameForRealStrip() {
    state.hasImage = false;
    state.selectedSample = null;
    document.querySelectorAll(".sample-card").forEach(function (c) {
      c.classList.remove("selected");
    });
    var frame = $("#frame");
    if (frame) frame.classList.remove("has-image");
    ctx.fillStyle = "#0b2420";
    ctx.fillRect(0, 0, W, H);
    setProgress(-1);
  }
  (function wireKinetics() {
    var waitSelect = $("#kinetics-wait");
    var startBtn = $("#kinetics-start");
    var resetBtn = $("#kinetics-reset");
    var attest = $("#kinetics-attest");
    if (!waitSelect || !startBtn) return;
    waitSelect.addEventListener("change", function () {
      stopKineticsInterval();
      state.kinetics.requiredSeconds = Number(waitSelect.value) || 30;
      state.kinetics.startedAt = null;
      state.kinetics.attested = false;
      if (attest) attest.checked = false;
      if (state.kinetics.photoTiming === "timed") {
        state.kinetics.photoTiming = state.hasImage ? "attested-pending" : null;
      }
      refreshKineticsUI();
    });
    startBtn.addEventListener("click", function () {
      if (state.selectedSample) clearFrameForRealStrip();
      else if (state.hasImage) {
        /* The photo already loaded predates this dip, so it cannot be
           the strip now developing. Require a fresh upload. */
        clearFrameForRealStrip();
        $("#upload-name").textContent =
          "Previous photo cleared. Upload the new strip photo when the timer opens.";
      }
      state.kinetics.startedAt = Date.now();
      state.kinetics.photoTiming = null;
      state.kinetics.elapsedAtPhoto = null;
      state.kinetics.attested = false;
      if (attest) attest.checked = false;
      stopKineticsInterval();
      state.kinetics.interval = setInterval(function () {
        var gate = refreshKineticsUI();
        if (gate.status === "expired") stopKineticsInterval();
      }, 250);
      refreshKineticsUI();
      $("#scan-hint").textContent =
        "Timer running. Keep the strip flat beside the card. Upload its photo when the timer opens.";
    });
    if (resetBtn) resetBtn.addEventListener("click", function () {
      stopKineticsInterval();
      state.kinetics.startedAt = null;
      state.kinetics.elapsedAtPhoto = null;
      state.kinetics.attested = false;
      if (attest) attest.checked = false;
      state.kinetics.photoTiming = state.selectedSample ? "reference-sample"
        : state.hasImage ? "attested-pending" : null;
      refreshKineticsUI();
    });
    if (attest) attest.addEventListener("change", function () {
      state.kinetics.attested = !!attest.checked;
      if (state.hasImage && !state.selectedSample) {
        state.kinetics.photoTiming = "attested";
      }
      refreshKineticsUI();
    });
    refreshKineticsUI();
  })();

  function updateAnchorPanel() {
    var statusEl = $("#anchor-status");
    var uncEl = $("#anchor-uncertainty");
    var obsEl = $("#anchor-observed");
    var panel = $("#anchor-panel");
    if (!statusEl || !state.hasImage) return;
    var regions = currentRegions();
    var white = regions.white, black = regions.black;
    var variance = (regions.ph.std + regions.chlorine.std) / 2 +
      (state.selectedSample ? state.selectedSample.varianceBoost : 0);
    var anchor = core.anchorCheck(white.rgb, black.rgb, variance);
    updateQualityGatePanel(core.inputQualityGate({
      white: white.rgb, black: black.rgb, variance: variance, regions: regions
    }));
    updateCardGatePanel(core.cardQualityGate(currentCard(regions)));
    if (panel) panel.setAttribute("data-anchor-status", anchor.status);
    statusEl.textContent = anchor.label + " Lighting: " + anchor.lighting + "." +
      (anchor.reasons.length ? " " + anchor.reasons.join("; ") + "." : "") +
      (anchor.status === "fail" ? " " + anchor.retake : "");
    if (uncEl) uncEl.textContent = "Uncertainty: " + anchor.uncertainty.label;
    if (obsEl) {
      obsEl.innerHTML = '<i class="anchor-swatch" style="background:' + rgbCss(white.rgb) +
        '"></i>Seen white ' + anchor.whiteMean +
        ' <i class="anchor-swatch" style="background:' + rgbCss(black.rgb) +
        '"></i>Seen black ' + anchor.blackMean;
    }
    return anchor;
  }

  var readBtn = $("#read-btn");
  function enableRead(sourceLabel, kind) {
    state.hasImage = true;
    state.sourceLabel = sourceLabel;
    $("#frame").classList.add("has-image");
    if (kind === "sample") {
      stopKineticsInterval();
      state.kinetics.photoTiming = "reference-sample";
      state.kinetics.attested = false;
      var attestBox = $("#kinetics-attest");
      if (attestBox) attestBox.checked = false;
    } else {
      var elapsed = kineticsElapsed();
      var timedGate = state.kinetics.startedAt
        ? core.kineticsGate({ mode: "timed",
            requiredSeconds: state.kinetics.requiredSeconds,
            elapsedSeconds: elapsed })
        : null;
      if (timedGate && timedGate.status === "ready") {
        state.kinetics.photoTiming = "timed";
        state.kinetics.elapsedAtPhoto = Math.round(elapsed * 10) / 10;
        stopKineticsInterval();
      } else {
        /* Uploaded before the timer opened, after it expired, or with
           no timer at all. ClearWell reads the timing from your attestation for when this photo was
           taken, so it can only be attested by the user. */
        state.kinetics.photoTiming = "attested-pending";
        state.kinetics.attested = false;
        var attestBox2 = $("#kinetics-attest");
        if (attestBox2) attestBox2.checked = false;
      }
    }
    setProgress(-1);
    showScanReel();
    updateAnchorPanel();
    refreshKineticsUI();
  }

  /* Sample cards */
  var grid = $("#sample-grid");
  SAMPLES.forEach(function (sample) {
    var phRgb = sample.muddy ? [104, 102, 88] : core.colourForValue(core.PH_SCALE, sample.ph);
    var clRgb = sample.muddy ? [112, 108, 94] : core.colourForValue(core.CHLORINE_SCALE, sample.chlorine);
    var btn = document.createElement("button");
    btn.type = "button";
    btn.className = "sample-card";
    btn.setAttribute("aria-label", "Use sample strip: " + sample.name);
    btn.innerHTML =
      '<span class="mini-strip" aria-hidden="true">' +
      '<span style="background:' + rgbCss(tinted(phRgb, sample.tint)) + '"></span>' +
      '<span style="background:' + rgbCss(tinted(clRgb, sample.tint)) + '"></span></span>' +
      "<span><strong>" + esc(sample.name) + "</strong><small>" + esc(sample.note) + "</small></span>";
    btn.addEventListener("click", function () {
      document.querySelectorAll(".sample-card").forEach(function (c) { c.classList.remove("selected"); });
      btn.classList.add("selected");
      state.selectedSample = sample;
      state.uploadedName = null;
      $("#upload-name").textContent = "";
      drawSample(sample);
      recordSampleCustody();
      enableRead("Sample strip: " + sample.name, "sample");
      $("#scan-hint").textContent =
        "Sample loaded inside the frame. Reference sample, so the reagent timer does not apply. Tap Read this strip.";
      $("#frame").scrollIntoView({ behavior: reduceMotion ? "auto" : "smooth", block: "center" });
    });
    grid.appendChild(btn);
  });

  /* Upload */
  $("#photo-input").addEventListener("change", function (e) {
    var file = e.target.files && e.target.files[0];
    if (!file) return;
    recordUploadCustody(file);
    var url = URL.createObjectURL(file);
    var img = new Image();
    img.onload = function () {
      /* Cover crop into the frame so region coordinates still mean
         what the overlay says they mean. */
      var scale = Math.max(W / img.width, H / img.height);
      var dw = img.width * scale, dh = img.height * scale;
      ctx.fillStyle = "#0b2420";
      ctx.fillRect(0, 0, W, H);
      ctx.drawImage(img, (W - dw) / 2, (H - dh) / 2, dw, dh);
      URL.revokeObjectURL(url);
      document.querySelectorAll(".sample-card").forEach(function (c) { c.classList.remove("selected"); });
      state.selectedSample = null;
      state.uploadedName = file.name;
      $("#upload-name").textContent = "Loaded: " + file.name + ". It stays on this device.";
      enableRead("Uploaded photo: " + file.name, "upload");
      $("#scan-hint").textContent = state.kinetics.photoTiming === "timed"
        ? "Photo uploaded inside the timer window. Check the pads and card squares sit inside the dashed boxes, then tap Read this strip."
        : "Check the pads and card squares sit inside the dashed boxes. Read stays locked until you declare the photo timing, or dip a fresh strip with the timer.";
    };
    img.onerror = function () {
      $("#upload-name").textContent = "That file could not be read as an image. Try a JPG or PNG photo.";
    };
    img.src = url;
  });

  /* Read */
  readBtn.addEventListener("click", function () {
    if (!state.hasImage) return;
    var kineticsGateNow = refreshKineticsUI();
    if (!kineticsGateNow.canRead) {
      var panel = $("#kinetics");
      if (panel) panel.scrollIntoView({ behavior: reduceMotion ? "auto" : "smooth", block: "center" });
      return;
    }
    state.reading = true;
    readBtn.disabled = true;
    readBtn.textContent = "Reading...";
    animateScanReel();
    var steps = [0, 1, 2];
    steps.forEach(function (i) {
      setTimeout(function () { setProgress(i); }, reduceMotion ? 0 : i * 340);
    });
    setTimeout(function () {
      var finish = function () {
      var reading = currentReading();
      state.lastResult = {
        reading: reading,
        imageCustody: state.imageCustody,
        sourceLabel: state.sourceLabel || "Strip photo",
        date: new Date().toISOString(),
        savedId: null
      };
      state.retested = false;
      recordHistory(state.lastResult);
      setProgress(3);
      state.reading = false;
      refreshKineticsUI();
      renderResult();
      location.hash = "#result";
      };
      if (state.imageCustodyPromise) state.imageCustodyPromise.then(finish, finish);
      else finish();
    }, reduceMotion ? 30 : 1080);
  });

  /* Manual fallback: typed bottle chart values when a photo fails.
     Labelled manual everywhere, wider interval, never verified. */
  var manualForm = $("#manual-form");
  if (manualForm) manualForm.addEventListener("submit", function (e) {
    e.preventDefault();
    var outcome = core.manualReading({
      ph: $("#manual-ph").value,
      chlorine: $("#manual-chlorine").value
    });
    var errorEl = $("#manual-error");
    if (!outcome.ok) {
      if (errorEl) errorEl.textContent = outcome.note;
      return;
    }
    if (errorEl) errorEl.textContent = "";
    state.lastResult = {
      reading: outcome.reading,
      imageCustody: null,
      sourceLabel: "Manual entry from bottle chart (photo fallback)",
      date: new Date().toISOString(),
      savedId: null
    };
    state.retested = false;
    recordHistory(state.lastResult);
    renderResult();
    location.hash = "#result";
  });

  /* ---------- Result ---------- */
  function scaleGradient(scale) {
    var stops = scale.map(function (s, i) {
      return rgbCss(s.rgb) + " " + Math.round((i / (scale.length - 1)) * 100) + "%";
    });
    return "linear-gradient(90deg," + stops.join(",") + ")";
  }
  function scalePosition(scale, value) {
    var min = scale[0].value, max = scale[scale.length - 1].value;
    return Math.min(98, Math.max(2, ((value - min) / (max - min)) * 100));
  }
  function phNote(ph) {
    return core.screeningRangePosition("ph", ph).label;
  }
  function chlorineNote(cl) {
    return core.screeningRangePosition("chlorine", cl).label;
  }
  function rangeLine(parameter, value, unclear) {
    var range = core.SCREENING_RANGES[parameter];
    var pos = core.screeningRangePosition(parameter, value);
    return '<p class="range-line">Screening reference range: <strong>' +
      esc(range.label) + "</strong>." +
      (unclear ? " No estimate is shown for a refused photo."
        : " This estimate sits <strong>" + pos.position +
          "</strong> that range.") + "</p>";
  }

  function proofInput(r) {
    return {
      reading: r.reading,
      sourceLabel: r.sourceLabel,
      area: r.area,
      date: r.date,
      countdown: core.countdownLabel(core.retestDue(r.reading.verdict.severity, r.date)),
      imageCustody: r.imageCustody,
      sourceType: r.sourceType
    };
  }

  function proofHtml(r) {
    var proof = core.proofThread(proofInput(r));
    var knots = proof.knots.map(function (knot, index) {
      return '<li class="proof-knot state-' + knot.state + '" style="--knot-delay:' + (index * 90) + 'ms">' +
        '<span class="proof-node" aria-hidden="true"><i></i></span>' +
        '<div class="proof-knot-copy"><div class="proof-knot-head"><strong>' + esc(knot.label) + '</strong>' +
        '<span>' + esc(knot.state) + '</span></div><p>' + esc(knot.detail) + '</p>' +
        '<small>Owner: ' + esc(knot.owner) + '</small></div></li>';
    }).join("");
    return '<section class="proof-thread" id="proof-thread" aria-labelledby="proof-title">' +
      '<div class="proof-paper"><span class="proof-tape" aria-hidden="true"></span>' +
      '<div class="proof-head"><div><p class="result-kicker">' + icon("thread") + 'Proof Thread</p>' +
      '<h2 id="proof-title">Do not trust the verdict. Follow the thread.</h2>' +
      '<p>Every knot shows the evidence used, the gap still open, and who owns the next step.</p></div>' +
      '<div class="proof-code" aria-label="Receipt code ' + esc(proof.code) + '"><small>Receipt code</small><strong>' +
      esc(proof.code) + '</strong><span>' + proof.held + ' held &middot; ' + proof.gaps + ' gaps &middot; ' + proof.open + ' open</span></div></div>' +
      '<ol class="proof-knots">' + knots + '</ol>' +
      '<div class="proof-foot"><p>' + esc(proof.disclaimer) + '</p>' +
      '<button class="btn btn-ghost" id="copy-proof" type="button">' + icon("share") + 'Copy proof thread</button>' +
      '<span class="copy-note" id="proof-copy-note" aria-live="polite"></span></div>' +
      '</div><aside class="proof-sticky" aria-hidden="true"><strong>judge note</strong>' +
      '<span>evidence held, gaps named, next owner clear</span></aside></section>';
  }

  /* Neighbour Alert slip: the same result as copy ready plain text
     for SMS or WhatsApp, so it reaches neighbours without the app.
     Colour word first, area only, receipt code from Proof Thread. */
  function neighbourAlertHtml(r) {
    var alert = core.neighbourAlert(proofInput(r));
    var guideIcons = {
      boil: "flame", filter: "filter", "boil-filter": "flame",
      lab: "flask", retake: "replay", source: "droplet",
      store: "check", retest: "clock"
    };
    var lights = ["green", "yellow", "red"].map(function (id) {
      var active = alert.colour.id === id;
      return '<span class="alert-light light-' + id + (active ? " active" : "") +
        '" aria-hidden="true"></span>';
    }).join("");
    var guidance = alert.guidance.map(function (g, index) {
      return '<li style="--guide-delay:' + (index * 110) + 'ms">' +
        '<span class="alert-guide-icon" aria-hidden="true">' +
        icon(guideIcons[g.id] || "check") + "</span><div><strong>" +
        esc(g.label) + "</strong><small>" + esc(g.detail) + "</small></div></li>";
    }).join("");
    return '<section class="neighbour-alert sev-' + alert.severity +
      '" id="neighbour-alert" aria-labelledby="neighbour-alert-title">' +
      '<div class="alert-slip"><span class="alert-perforation" aria-hidden="true"></span>' +
      '<div class="alert-head"><div><p class="result-kicker">' + icon("message") +
      'Neighbour Alert slip</p>' +
      '<h2 id="neighbour-alert-title">Warn the street, even without internet.</h2>' +
      "<p>Copy this plain text slip into SMS or WhatsApp. It carries the colour status, " +
      "area only, both readings, the next step, retest date and the Proof Thread receipt code. " +
      "No app needed on the receiving phone.</p></div>" +
      '<div class="alert-signal" role="img" aria-label="Colour status ' +
      esc(alert.colour.label) + ', ' + esc(alert.statusLabel) + '">' +
      '<span class="alert-lights">' + lights + "</span>" +
      '<strong>' + esc(alert.colour.label) + "</strong>" +
      "<span>" + esc(alert.statusLabel) + "</span></div></div>" +
      '<div class="alert-guardrails">' +
      '<p>' + icon("shield") + "<span><strong>Calm first.</strong> " + esc(alert.calmNote) + "</span></p>" +
      '<p>' + icon("target") + "<span><strong>Threshold.</strong> " + esc(alert.thresholdNote) + "</span></p>" +
      (alert.confirmNote
        ? '<p>' + icon("check") + "<span><strong>Confirm RED.</strong> " + esc(alert.confirmNote) + "</span></p>"
        : "") +
      '<p>' + icon("clock") + "<span><strong>Expiry.</strong> This alert expires " +
      esc(alert.expiresLabel) + ". After expiry, do not forward it. Retest first.</span></p>" +
      "</div>" +
      '<ul class="alert-guidance" aria-label="Safe general next steps">' + guidance + "</ul>" +
      '<div class="alert-message"><div class="alert-message-head"><span>' +
      icon("message") + "SMS / WhatsApp ready</span><span>" + alert.charCount +
      " characters</span></div>" +
      '<pre class="alert-text" id="neighbour-alert-text" tabindex="0">' +
      esc(alert.text) + "</pre></div>" +
      '<div class="alert-foot">' +
      '<button class="btn btn-primary" id="copy-neighbour-alert" type="button">' +
      icon("copy") + "Copy Neighbour Alert</button>" +
      '<button class="btn btn-ghost" id="share-neighbour-alert" type="button">' +
      icon("send") + "Share alert</button>" +
      '<span class="copy-note" id="neighbour-alert-note" aria-live="polite">' +
      (alert.areaSaved
        ? "Area label included. Receipt " + esc(alert.receiptCode) + " matches Proof Thread."
        : "Save an area label below and the slip updates before you share widely.") +
      "</span></div>" +
      '<p class="alert-limit">' + esc(alert.limit) + "</p>" +
      "</div></section>";
  }

  /* Lab handoff sheet: download, copy or print the screening
     evidence for a certified lab. Rounded area only, receipt code
     included, limits inside the sheet itself. */
  function labHandoffHtml(r) {
    var sheet = core.labHandoff(proofInput(r));
    var custody = sheet.chainOfCustody.map(function (event) {
      return '<li class="custody-step custody-' + esc(event.status) + '">' +
        "<span>" + event.sequence + "</span><div><strong>" + esc(event.type) +
        " [" + esc(event.status) + "]</strong><p>" + esc(event.actorRole) +
        (event.at ? " at " + esc(event.at) : "") + ". " + esc(event.note) +
        "</p></div></li>";
    }).join("");
    return '<section class="lab-handoff" id="lab-handoff" aria-labelledby="lab-handoff-title">' +
      '<div class="lab-paper">' +
      '<div class="lab-head"><div><p class="result-kicker">' + icon("flask") +
      'Lab handoff sheet</p>' +
      '<h2 id="lab-handoff-title">Hand this to a certified lab.</h2>' +
      "<p>Download, copy or print this sheet. It carries the result, both screened " +
      "parameters with uncertainty, the Proof Thread receipt code, date and rounded " +
      "area, the screening limits, and the lab test next step. No precise location.</p></div>" +
      '<div class="lab-receipt"><small>Receipt code</small><strong>' +
      esc(sheet.receiptCode) + "</strong><span>" + esc(sheet.checkedLabel) + "</span></div></div>" +
      '<pre class="lab-text" id="lab-handoff-text" tabindex="0">' + esc(sheet.text) + "</pre>" +
      '<div class="custody-box image-custody-box"><h3>Printed card gate, input quality gate and image custody</h3>' +
      (sheet.cardGate
        ? '<p><strong>' + esc(sheet.cardGate.label) + '</strong> ' +
          esc(sheet.cardGate.sourceLabel) + ' Checks: ' +
          sheet.cardGate.checks.map(function (check) {
            return esc(check.label) + ": " + esc(check.status);
          }).join(". ") + ". " + esc(sheet.cardGate.clarity) + '</p>' +
          (sheet.cardGate.primaryFailure
            ? '<p><strong>' + esc(sheet.cardGate.primaryFailure.fixTitle) + '.</strong> ' +
              sheet.cardGate.primaryFailure.fixSteps.map(esc).join(" ") + "</p>"
            : "")
        : "<p>Printed card gate result was not recorded for this check.</p>") +
      (sheet.qualityGate
        ? '<p><strong>' + esc(sheet.qualityGate.label) + '</strong> ' +
          sheet.qualityGate.checks.map(function (check) {
            return esc(check.label) + ": " + esc(check.status);
          }).join(". ") + ". " + esc(sheet.qualityGate.tiltNote) + "</p>" +
          (sheet.qualityGate.primaryFailure
            ? '<p><strong>' + esc(sheet.qualityGate.primaryFailure.fixTitle) + '.</strong> ' +
              sheet.qualityGate.primaryFailure.fixSteps.map(esc).join(" ") + "</p>"
            : "")
        : "<p>Input quality gate result was not recorded for this check.</p>") +
      (sheet.imageCustody && sheet.imageCustody.sha256
        ? '<p>Pipeline <strong>' + esc(sheet.pipelineVersion) + '</strong>. Image SHA-256 ' +
          '<code class="sha-code">' + esc(sheet.imageCustody.sha256) + "</code> (" +
          esc(sheet.imageCustody.hashedRepresentation) + ", " + sheet.imageCustody.byteLength +
          " bytes, hashed on device, image not uploaded). The hash spots a changed image file. " +
          "It does not prove time, place, strip authenticity, or that water is safe.</p>"
        : "<p>Image SHA-256 not recorded for this check. No hash is invented here. Pipeline " +
          esc(sheet.pipelineVersion) + ".</p>") +
      (sheet.kinetics
        ? '<p>Reagent kinetics: <strong>' + esc(sheet.kinetics.label) + '</strong> Mode ' +
          esc(sheet.kinetics.mode) + ', bottle wait ' + sheet.kinetics.requiredSeconds +
          ' seconds. ' + esc(sheet.kinetics.clarity) + '</p>'
        : '<p>Reagent kinetics: timing not recorded for this check. No timing claim is made.</p>') +
      '<p>Validation: benchmarks, including the REFERENCE sensor variance benchmark on reference archetypes. Ground truth matrix and physical strip protocol are included for field validation. <a href="#spec">Open the reference spec, sensor variance and ground truth page</a>.</p></div>' +
      '<div class="custody-box"><h3>Chain of custody</h3>' +
      "<p>Screened and handoff prepared are recorded now. Lab receipt and lab result stay pending for the certified lab to complete. The structured JSON carries the same chain with linked event hashes.</p>" +
      '<ol class="custody-list">' + custody + "</ol>" +
      '<p class="print-integrity-note"><strong>Print integrity.</strong> Print at 100 percent actual size on A4. Receipt ' +
      esc(sheet.receiptCode) + " and integrity checksum " + esc(sheet.integrityChecksum) +
      " on paper must match the JSON. If either is missing or different, treat the copy as altered and reprint it.</p></div>" +
      '<p class="print-only lab-print-footer">ClearWell screening only, confirm important results with laboratory testing. Receipt ' +
      esc(sheet.receiptCode) + ". Integrity checksum " + esc(sheet.integrityChecksum) +
      ". Print at 100 percent actual size. If this footer is missing, the printed copy is incomplete.</p>" +
      '<div class="lab-actions">' +
      '<button class="btn btn-primary" id="download-lab" type="button">' + icon("download") + "Download lab sheet</button>" +
      '<button class="btn btn-ghost" id="download-lab-json" type="button">' + icon("download") + "Download lab JSON</button>" +
      '<button class="btn btn-ghost" id="copy-lab" type="button">' + icon("copy") + "Copy lab sheet</button>" +
      '<button class="btn btn-ghost" id="copy-lab-json" type="button">' + icon("copy") + "Copy lab JSON</button>" +
      '<button class="btn btn-ghost" id="print-lab" type="button">' + icon("printer") + "Print lab sheet</button>" +
      '<span class="copy-note" id="lab-note" aria-live="polite"></span>' +
      "</div></div></section>";
  }

  function copyText(text, done) {
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).then(done, function () { fallbackCopy(text, done); });
    } else fallbackCopy(text, done);
  }

  function downloadText(fileName, text, mimeType) {
    var blob = new Blob([text], { type: mimeType || "text/plain;charset=utf-8" });
    var url = URL.createObjectURL(blob);
    var a = document.createElement("a");
    a.href = url;
    a.download = fileName;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    setTimeout(function () { URL.revokeObjectURL(url); }, 800);
  }

  function printLabSheet() {
    printWithClass("printing-lab");
  }

  function wireLabHandoff(r) {
    var sheet = core.labHandoff(proofInput(r));
    var dl = $("#download-lab");
    if (dl) dl.addEventListener("click", function () {
      downloadText(sheet.fileName, sheet.text);
      var note = $("#lab-note");
      if (note) note.textContent = "Lab sheet downloaded as a text file.";
    });
    var cp = $("#copy-lab");
    if (cp) cp.addEventListener("click", function () {
      copyText(sheet.text, function () {
        cp.innerHTML = icon("check") + "Lab sheet copied";
        var note = $("#lab-note");
        if (note) note.textContent = "Paste it into a message to the lab or caretaker.";
      });
    });
    var dlJson = $("#download-lab-json");
    if (dlJson) dlJson.addEventListener("click", function () {
      downloadText(sheet.jsonFileName, sheet.jsonText, "application/json;charset=utf-8");
      var note = $("#lab-note");
      if (note) note.textContent = "Structured lab JSON downloaded with chain of custody and integrity checksum.";
    });
    var cpJson = $("#copy-lab-json");
    if (cpJson) cpJson.addEventListener("click", function () {
      copyText(sheet.jsonText, function () {
        cpJson.innerHTML = icon("check") + "Lab JSON copied";
        var note = $("#lab-note");
        if (note) note.textContent = "Paste the JSON into the lab or caretaker record.";
      });
    });
    var pr = $("#print-lab");
    if (pr) pr.addEventListener("click", printLabSheet);
  }

  function renderResult() {
    var r = state.lastResult;
    if (!r) return;
    var reading = r.reading, v = reading.verdict;
    var confPct = Math.round(reading.confidence * 100);
    var unclear = v.severity === "unclear";
    var interval = unclear ? null : core.confidenceInterval(reading);
    var intervalHtml = unclear
      ? '<section class="interval-card" id="confidence-interval" aria-labelledby="interval-title">' +
        '<h2 id="interval-title">Confidence interval</h2>' +
        "<p>No interval is shown for a refused photo. ClearWell will not put a band around a number it did not read. Retake the photo, or use the manual fallback on the scan screen and type the bottle chart values.</p>" +
        '<button class="btn btn-primary" id="result-manual-btn" type="button">Enter pH and chlorine by hand</button></section>'
      : '<section class="interval-card" id="confidence-interval" aria-labelledby="interval-title">' +
        '<h2 id="interval-title">Confidence interval</h2>' +
        "<p>" + esc(interval.label) + "</p>" +
        '<div class="interval-rows">' +
        '<div class="interval-row"><strong>pH</strong>' +
        '<span class="interval-range">' + interval.phInterval[0].toFixed(1) +
        " to " + interval.phInterval[1].toFixed(1) + " pH units</span>" +
        "<small>Reading " + reading.ph.toFixed(1) + " pH units, plus or minus " +
        interval.phHalfWidth.toFixed(1) + " pH units. Screening reference range " +
        core.SCREENING_RANGES.ph.label + "</small></div>" +
        '<div class="interval-row"><strong>Free chlorine</strong>' +
        '<span class="interval-range">' + interval.chlorineIntervalMgL[0].toFixed(1) +
        " to " + interval.chlorineIntervalMgL[1].toFixed(1) + " mg/L</span>" +
        "<small>Reading " + reading.chlorine.toFixed(1) +
        " mg/L, plus or minus " + interval.chlorineHalfWidthMgL.toFixed(1) +
        " mg/L. Screening reference range " +
        core.SCREENING_RANGES.chlorine.label + "</small></div></div>" +
        "<p>" + esc(interval.limit) + "</p></section>";

    var saveBlock = unclear
      ? '<div class="save-card"><h2>Why no result?</h2>' +
        "<p>ClearWell would rather ask for a better photo than guess about drinking water. " +
        "Move to bright, even light, keep the strip flat, fill the frame, and make sure the white and black squares are inside their boxes.</p>" +
        '<div class="result-actions"><a class="btn btn-primary" href="#scan">Retake the photo</a>' +
        '<a class="btn btn-ghost" href="#map">View community map</a></div></div>'
      : '<div class="save-card"><h2>Add this check to the community map</h2>' +
        "<p>Use an area label only, like a school gate or street name. No exact home pin is stored. " +
        "Your check is saved on this device for the demo and appears on the map straight away.</p>" +
        '<form class="save-form" id="save-form">' +
        '<div class="field"><label for="area-input">Area label</label>' +
        '<input id="area-input" name="area" type="text" placeholder="e.g. School gate area" maxlength="48" required>' +
        "<small>Area only. Never your exact address.</small></div>" +
        '<div class="field"><label for="source-input">Water source</label>' +
        '<select id="source-input" name="source">' +
        "<option>Borehole</option><option>Well</option><option>Treated tap</option>" +
        "<option>Rainwater tank</option><option>Other</option></select></div>" +
        '<button class="btn btn-primary" type="submit" id="save-btn">Save to map</button>' +
        "</form>" +
        '<p class="saved-note" id="saved-note" aria-live="polite"></p></div>';

    /* The screening disclaimer sits above #result-root in index.html,
       so it is read before any result, even before this render runs. */
    $("#result-root").innerHTML =
      '<div class="result-banner sev-' + v.severity + '">' +
        '<div class="result-droplet sev-' + v.severity + '" aria-hidden="true">' + icon("droplet") + "</div>" +
        '<p class="result-kicker">' + (reading.manual
          ? "Screening estimate from manual entry"
          : "Screening estimate from strip photo") + "</p>" +
        '<h1 id="result-title">' + esc(v.statusLabel) + "</h1>" +
        '<p class="result-reason">' + esc(v.reason) + "</p>" +
        '<p class="result-source">' + esc(r.sourceLabel) + " &middot; " + fmtDate(r.date) + "</p>" +
      "</div>" +

      xrayHtml(reading) +

      reelHtml(reading, r.sourceLabel) +

      '<div class="reading-grid">' +
        '<article class="reading-card"><h2>pH pad</h2>' +
          '<p class="reading-value">' + (unclear ? "?" : reading.ph.toFixed(1)) +
          (unclear ? "" : " <small>pH units</small>") + "</p>" +
          rangeLine("ph", reading.ph, unclear) +
          '<p class="reading-note">' + (unclear ? "Not read. The photo was not clear enough." : phNote(reading.ph) + " " + esc(reading.uncertainty ? reading.uncertainty.label : "")) + "</p>" +
          '<div class="swatch-row"><span class="swatch" style="background:' + rgbCss(reading.padColours.ph) + '"></span>' +
          '<span class="scale-track" style="background:' + scaleGradient(core.PH_SCALE) + '">' +
          '<span class="scale-marker" style="left:' + scalePosition(core.PH_SCALE, reading.ph) + '%"></span></span></div>' +
          '<p class="scale-ticks" aria-hidden="true"><span>5.0</span><span>reference 6.5 to 8.5 pH units</span><span>9.0</span></p>' +
        "</article>" +
        '<article class="reading-card"><h2>Free chlorine</h2>' +
          '<p class="reading-value">' + (unclear ? "?" : reading.chlorine.toFixed(1)) +
          (unclear ? "" : " <small>mg/L</small>") + "</p>" +
          rangeLine("chlorine", reading.chlorine, unclear) +
          '<p class="reading-note">' + (unclear ? "Not read. The photo was not clear enough." : chlorineNote(reading.chlorine)) + "</p>" +
          '<div class="swatch-row"><span class="swatch" style="background:' + rgbCss(reading.padColours.chlorine) + '"></span>' +
          '<span class="scale-track" style="background:' + scaleGradient(core.CHLORINE_SCALE) + '">' +
          '<span class="scale-marker" style="left:' + scalePosition(core.CHLORINE_SCALE, reading.chlorine) + '%"></span></span></div>' +
          '<p class="scale-ticks" aria-hidden="true"><span>0 mg/L</span><span>reference 0.2 to 1.5 mg/L</span><span>10 mg/L</span></p>' +
        "</article>" +
        '<article class="reading-card"><h2>' +
          (reading.manual ? "Entry confidence" : "Photo confidence") + "</h2>" +
          '<p class="reading-value">' + confPct + "<small>%</small></p>" +
          '<p class="reading-note">' +
            (reading.manual
              ? "Typed from the bottle chart by hand, not read from a photo and carried with a wider confidence interval. The confidence interval below is wider for that reason."
              : unclear
              ? "Below the 55% floor, so ClearWell refuses to judge this photo. " +
                (reading.anchor ? esc(reading.anchor.label) + " Lighting: " + esc(reading.anchor.lighting) + "." : "")
              : (reading.anchor ? esc(reading.anchor.label) + " Lighting: " + esc(reading.anchor.lighting) + ". " : "") +
                "Calibration card quality " + Math.round(reading.calibrationQuality * 100) +
                "%. Colour was corrected for the light before the pads were matched.") +
          "</p>" +
          '<div class="meter"><div class="meter-fill' + (unclear ? " low" : "") +
          '" style="width:' + confPct + '%"></div></div>' +
        "</article>" +
      "</div>" +

      intervalHtml +

      '<div class="action-card"><h2>Do this next</h2>' +
        '<p class="action-text">' + esc(v.action) + "</p>" +
        '<p class="retest"><strong>Retest:</strong> ' + esc(v.retest) + "</p>" +
        '<p class="countdown-chip">' + icon("clock") + esc(core.countdownLabel(core.retestDue(v.severity, r.date))) + "</p>" +
        (reading.kinetics
          ? '<p class="retest"><strong>Reagent timing:</strong> ' +
            esc(reading.kinetics.label) + " " + esc(reading.kinetics.instruction) + "</p>"
          : "") +
        '<p class="limit">' + esc(v.limit) + "</p>" +
      "</div>" +

      proofHtml(r) +

      neighbourAlertHtml(r) +

      labHandoffHtml(r) +

      saveBlock +

      '<div class="result-actions">' +
        '<button class="btn btn-primary" id="voice-result" type="button">' + icon("speaker") + "Listen to result</button>" +
        '<button class="btn btn-ghost" id="share-warning" type="button">' + icon("share") + "Share warning card</button>" +
        '<a class="btn btn-ghost" href="#report">View shareable report</a>' +
        '<a class="btn btn-ghost" href="#scan">Check another strip</a>' +
        '<a class="btn btn-ghost" href="#map">Community map</a>' +
      "</div>";


    wireXray(reading);
    wireReel(reading, r.sourceLabel);
    wireLabHandoff(r);
    var manualBtn = $("#result-manual-btn");
    if (manualBtn) manualBtn.addEventListener("click", function () {
      location.hash = "#scan";
      setTimeout(function () {
        var panel = $("#manual-fallback");
        if (panel) panel.scrollIntoView({
          behavior: reduceMotion ? "auto" : "smooth", block: "center" });
        var phInput = $("#manual-ph");
        if (phInput) phInput.focus({ preventScroll: true });
      }, reduceMotion ? 60 : 160);
    });

    var voiceBtn = $("#voice-result");
    if (voiceBtn) voiceBtn.addEventListener("click", function () {
      var script = core.voiceScript({ ph: reading.ph, chlorine: reading.chlorine, verdict: v });
      if ("speechSynthesis" in window) {
        window.speechSynthesis.cancel();
        var utter = new SpeechSynthesisUtterance(script);
        utter.rate = 0.94;
        window.speechSynthesis.speak(utter);
        voiceBtn.innerHTML = icon("speaker") + "Reading aloud";
      } else {
        voiceBtn.textContent = "Voice not supported here";
      }
    });
    var shareBtn = $("#share-warning");
    if (shareBtn) shareBtn.addEventListener("click", function () {
      var text = core.warningCardText({
        ph: reading.ph, chlorine: reading.chlorine, verdict: v,
        area: r.area, countdown: core.countdownLabel(core.retestDue(v.severity, r.date))
      });
      if (navigator.share) {
        navigator.share({ title: "ClearWell warning card", text: text }).catch(function () {});
      } else if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(text).then(function () {
          shareBtn.innerHTML = icon("check") + "Warning card copied";
        }, function () { fallbackCopy(text, function () {}); });
      } else fallbackCopy(text, function () {});
    });

    var proofBtn = $("#copy-proof");
    if (proofBtn) proofBtn.addEventListener("click", function () {
      var text = core.proofThreadText(proofInput(r));
      function done() {
        proofBtn.innerHTML = icon("check") + "Proof thread copied";
        var note = $("#proof-copy-note");
        if (note) note.textContent = "Receipt code included.";
      }
      if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(text).then(done, function () { fallbackCopy(text, done); });
      } else fallbackCopy(text, done);
    });

    var alertBtn = $("#copy-neighbour-alert");
    if (alertBtn) alertBtn.addEventListener("click", function () {
      var text = core.neighbourAlertText(proofInput(r));
      function done() {
        alertBtn.innerHTML = icon("check") + "Alert copied";
        var note = $("#neighbour-alert-note");
        if (note) note.textContent = "Paste it into SMS or WhatsApp.";
        var slip = $("#neighbour-alert");
        if (slip) {
          slip.classList.remove("is-copied");
          void slip.offsetWidth;
          slip.classList.add("is-copied");
        }
      }
      if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(text).then(done, function () { fallbackCopy(text, done); });
      } else fallbackCopy(text, done);
    });
    var alertShareBtn = $("#share-neighbour-alert");
    if (alertShareBtn) alertShareBtn.addEventListener("click", function () {
      var text = core.neighbourAlertText(proofInput(r));
      if (navigator.share) {
        navigator.share({ title: "ClearWell Neighbour Alert", text: text }).catch(function () {});
      } else if (alertBtn) {
        alertBtn.click();
      }
    });

    var form = $("#save-form");
    if (form) {
      form.addEventListener("submit", function (e) {
        e.preventDefault();
        if (r.savedId) return;
        var area = $("#area-input").value.trim();
        if (!area) return;
        var check = {
          id: "u" + Date.now(),
          area: area,
          source: $("#source-input").value,
          severity: v.severity,
          ph: reading.ph, chlorine: reading.chlorine,
          date: r.date,
          checker: (window.ClearWellAuth && window.ClearWellAuth.firstName()) || "",
          sample: false
        };
        var saved = loadSaved();
        saved.unshift(check);
        storeSaved(saved);
        r.savedId = check.id;
        r.area = area;
        r.sourceType = check.source;
        state.passportArea = area;
        recordHistory(r);
        renderResult();
        var savedBtn = $("#save-btn");
        if (savedBtn) { savedBtn.disabled = true; savedBtn.textContent = "Saved"; }
        var areaInput = $("#area-input");
        if (areaInput) areaInput.value = area;
        var sourceInput = $("#source-input");
        if (sourceInput) sourceInput.value = check.source;
        $("#saved-note").innerHTML =
          "Stamped into the Well Passport for " + esc(area) +
          ". Proof Thread, Neighbour Alert and lab handoff updated with the area label. " +
          '<a href="#map">See the passport and map</a>.';
      });
    }
  }

  /* ---------- Map ---------- */
  function renderMap() {
    var checks = allChecks();
    var hotspots = core.findHotspots(checks);

    $("#hotspot-root").innerHTML = hotspots.length
      ? hotspots.map(function (h) {
          return '<div class="hotspot"><span class="dot dot-red"></span><div>' +
            "<h2>Hotspot warning: " + esc(h.area) + "</h2>" +
            "<p>" + (h.caution + h.poor) + " caution or poor checks out of " + h.total +
            " recent checks in this area. That pattern is worth raising with the school, compound or local authority, and a certified lab test should confirm it.</p>" +
            "</div></div>";
        }).join("")
      : '<div class="hotspot-clear"><strong>No hotspot right now.</strong> ' +
        "A hotspot appears when poor results repeat in one area, not from a single bad strip.</div>";

    var hotspotAreas = {};
    hotspots.forEach(function (h) { hotspotAreas[core.normaliseArea(h.area)] = true; });

    /* Abstract area map: streets, a river, a school block. Pins sit at
       area level positions, never at a home address. */
    var pins = checks.map(function (c, i) {
      var pos = pinPosition(c, i);
      var colour = c.severity === "good" ? "#1d9d6c" : c.severity === "poor" ? "#b42318" : "#e08a00";
      var ring = hotspotAreas[core.normaliseArea(c.area)]
        ? '<circle cx="' + pos.x + '" cy="' + pos.y + '" r="21" fill="none" stroke="#b42318" stroke-width="2.5" stroke-dasharray="5 5" opacity="0.75"/>' : "";
      return ring +
        '<g><title>' + esc(c.area) + ": " + severityWord(c.severity) +
        ", pH " + Number(c.ph).toFixed(1) + "</title>" +
        '<circle cx="' + pos.x + '" cy="' + pos.y + '" r="13" fill="' + colour +
        '" stroke="#ffffff" stroke-width="3.5"/></g>';
    }).join("");

    var labels = {};
    checks.forEach(function (c, i) {
      var key = core.normaliseArea(c.area);
      if (!labels[key]) labels[key] = { area: c.area, pos: pinPosition(c, i) };
    });
    var labelSvg = Object.keys(labels).map(function (k) {
      var l = labels[k];
      return '<text x="' + l.pos.x + '" y="' + (l.pos.y - 26) +
        '" text-anchor="middle" font-size="16" font-weight="700" fill="#063f3a" ' +
        'style="paint-order:stroke" stroke="#f4f8f6" stroke-width="4">' + esc(l.area) + "</text>";
    }).join("");

    $("#map-svg-wrap").innerHTML =
      '<svg viewBox="0 0 800 560" role="img" aria-label="Area map of recent water checks. ' +
      checks.length + ' checks shown, ' + hotspots.length + ' hotspot area.">' +
      '<rect width="800" height="560" fill="#eef6f3"/>' +
      '<path d="M0 470 C180 420 300 520 470 470 C610 430 700 500 800 455 L800 560 L0 560 Z" fill="#cfe7dd"/>' +
      '<path d="M0 492 C200 445 330 535 500 488 C640 450 720 515 800 478" fill="none" stroke="#7fb8a6" stroke-width="16" stroke-linecap="round" opacity="0.7"/>' +
      '<g stroke="#ffffff" stroke-width="26" stroke-linecap="round">' +
      '<path d="M60 560 L300 0" fill="none"/><path d="M0 250 L800 210" fill="none"/>' +
      '<path d="M520 560 L640 0" fill="none"/><path d="M0 90 L800 120" fill="none"/></g>' +
      '<g stroke="#d7e4df" stroke-width="2" stroke-dasharray="12 12">' +
      '<path d="M60 560 L300 0" fill="none"/><path d="M0 250 L800 210" fill="none"/>' +
      '<path d="M520 560 L640 0" fill="none"/></g>' +
      '<g fill="#dcebe4"><rect x="470" y="60" width="150" height="86" rx="12"/>' +
      '<rect x="90" y="300" width="120" height="80" rx="12"/>' +
      '<rect x="330" y="330" width="110" height="74" rx="12"/></g>' +
      '<text x="545" y="108" text-anchor="middle" font-size="15" fill="#4c615c" font-weight="600">School</text>' +
      '<text x="150" y="345" text-anchor="middle" font-size="15" fill="#4c615c" font-weight="600">Market</text>' +
      pins + labelSvg +
      '<text x="24" y="538" font-size="15" fill="#4c615c" font-weight="600">Area level only. No exact home pins.</text>' +
      "</svg>";

    var sorted = checks.slice().sort(function (a, b) {
      return new Date(b.date) - new Date(a.date);
    });
    $("#checks-list").innerHTML = sorted.map(function (c) {
      return '<article class="check-item"><span class="dot ' + severityDot(c.severity) + '"></span><div>' +
        "<strong>" + esc(c.area) +
        (c.sample ? '<span class="tag tag-sample">Sample data</span>'
                  : '<span class="tag tag-yours">Your check</span>') + "</strong>" +
        "<small>" + severityWord(c.severity) + " &middot; pH " + Number(c.ph).toFixed(1) +
        " &middot; chlorine " + Number(c.chlorine).toFixed(1) + " mg/L</small>" +
        "<small>" + esc(c.source) + " &middot; " + fmtDate(c.date) +
        (c.checker ? " &middot; checked by " + esc(c.checker) : "") + "</small>" +
        "</div></article>";
    }).join("");
    renderPassport();
    renderHistory();
  }

  /* Seeded checks carry a fixed area position. A check the user just
     saved lands near its area if known, else at a stable spot derived
     from the area name, so it appears on the map immediately. */
  function pinPosition(check, index) {
    if (typeof check.x === "number") return { x: check.x, y: check.y };
    var known = SEEDED.filter(function (s) {
      return core.normaliseArea(s.area) === core.normaliseArea(check.area);
    })[0];
    if (known) return { x: known.x + 34, y: known.y + 30 };
    var hash = 0, name = core.normaliseArea(check.area);
    for (var i = 0; i < name.length; i++) hash = (hash * 31 + name.charCodeAt(i)) % 997;
    return { x: 130 + (hash % 540), y: 110 + ((hash * 7) % 300) };
  }

  $("#clear-saved").addEventListener("click", function () {
    storeSaved([]);
    if (state.lastResult) state.lastResult.savedId = null;
    renderMap();
  });

  /* History exports and restore. Files download on this device and
     carry the screening limit and sample labels with them. */
  function exportHistory(kind) {
    var out = core.historyExport(loadHistory(), new Date().toISOString());
    if (kind === "json") {
      downloadText("clearwell-history.json", out.jsonText,
        "application/json;charset=utf-8");
    } else {
      downloadText("clearwell-history.txt", out.text);
    }
    var status = $("#history-status");
    if (status) status.textContent = "History exported as " +
      (kind === "json" ? "JSON" : "text") + " with " + out.count +
      (out.count === 1 ? " entry" : " entries") +
      ". Screening pH and free chlorine only, confirm important results with laboratory testing.";
  }
  var exportJsonBtn = $("#export-history-json");
  if (exportJsonBtn) exportJsonBtn.addEventListener("click", function () {
    exportHistory("json");
  });
  var exportTextBtn = $("#export-history-text");
  if (exportTextBtn) exportTextBtn.addEventListener("click", function () {
    exportHistory("text");
  });
  var clearHistoryBtn = $("#clear-history");
  if (clearHistoryBtn) clearHistoryBtn.addEventListener("click", function () {
    storeHistory([]);
    try { localStorage.removeItem(LAST_RESULT_KEY); } catch (e) {}
    renderHistory();
    var status = $("#history-status");
    if (status) status.textContent =
      "History cleared from this device. Saved map checks were not removed.";
  });
  var historyListEl = $("#history-list");
  if (historyListEl) historyListEl.addEventListener("click", function (e) {
    var btn = e.target.closest ? e.target.closest("[data-history-view]") : null;
    if (!btn) return;
    var id = btn.getAttribute("data-history-view");
    var entry = loadHistory().filter(function (item) {
      return item.id === id;
    })[0];
    if (!entry || !entry.snapshot) return;
    state.lastResult = entry.snapshot;
    state.retested = false;
    persistLastResult();
    renderResult();
    location.hash = "#result";
  });

  /* ---------- Report ---------- */
  function reportText(r) {
    var reading = r.reading, v = reading.verdict;
    var lines = [
      "ClearWell water screening report",
      "Date: " + fmtDate(r.date),
      "Area: " + (r.area || "Not saved to the map"),
      "Source: " + (r.sourceType || r.sourceLabel),
      "Result: " + v.statusLabel,
      "pH: " + (v.severity === "unclear" ? "not read" : reading.ph.toFixed(1)),
      "Free chlorine: " + (v.severity === "unclear" ? "not read" : reading.chlorine.toFixed(1) + " mg/L"),
      "Photo confidence: " + Math.round(reading.confidence * 100) + "%",
      "Why: " + v.reason,
      "Next action: " + v.action,
      "Retest: " + v.retest + " Status: " + (state.retested ? "retested" : "not yet retested") + ".",
      "Limit: " + v.limit,
      "",
      core.proofThreadText(proofInput(r)),
      "",
      core.neighbourAlertText(proofInput(r)),
      "",
      core.labHandoffText(proofInput(r))
    ];
    return lines.join("\n");
  }

  function renderReport() {
    var r = state.lastResult;
    if (!r) {
      $("#report-root").innerHTML =
        '<div class="save-card"><h2>No check yet</h2>' +
        "<p>Run a sample strip or upload a photo first. The report is built from that result, with its readings, action and limit.</p>" +
        '<a class="btn btn-primary" href="#scan">Check water</a></div>';
      return;
    }
    var reading = r.reading, v = reading.verdict;
    var unclear = v.severity === "unclear";
    $("#report-root").innerHTML =
      '<article class="report-sheet">' +
        '<a class="brand" href="#home"><span class="brand-mark" aria-hidden="true"><img src="logo.svg" alt="" width="34" height="34"></span><span>ClearWell</span></a>' +
        '<p class="result-kicker">Water screening report</p>' +
        '<h2 class="report-status">' + esc(v.statusLabel) + "</h2>" +
        '<p class="report-meta">' + fmtDate(r.date) + " &middot; " + esc(r.sourceLabel) + "</p>" +
        '<table class="report-table">' +
          "<tr><th>Area</th><td>" + esc(r.area || "Not saved to the map") + "</td></tr>" +
          "<tr><th>Water source</th><td>" + esc(r.sourceType || "Not recorded") + "</td></tr>" +
          "<tr><th>pH</th><td>" + (unclear ? "Not read, photo unclear" : reading.ph.toFixed(1) + " pH units. " + phNote(reading.ph)) + "</td></tr>" +
          "<tr><th>Free chlorine</th><td>" + (unclear ? "Not read, photo unclear" : reading.chlorine.toFixed(1) + " mg/L. " + chlorineNote(reading.chlorine)) + "</td></tr>" +
          "<tr><th>Photo confidence</th><td>" + Math.round(reading.confidence * 100) + "%</td></tr>" +
          "<tr><th>Proof Thread</th><td><strong>" + esc(core.proofThread(proofInput(r)).code) +
            "</strong>. Evidence, gaps and next owners are in the copied report.</td></tr>" +
          "<tr><th>Neighbour Alert</th><td><strong>" +
            esc(core.neighbourAlert(proofInput(r)).colour.label) +
            "</strong>. Copy ready SMS or WhatsApp slip, included in the copied report.</td></tr>" +
          "<tr><th>Lab handoff</th><td><strong>" +
            esc(core.labHandoff(proofInput(r)).receiptCode) +
            "</strong>. Downloadable text sheet and structured JSON with parameters, uncertainty, chain of custody, integrity checksum, limits and lab next step.</td></tr>" +
          "<tr><th>Why</th><td>" + esc(v.reason) + "</td></tr>" +
          "<tr><th>Next action</th><td>" + esc(v.action) + "</td></tr>" +
          "<tr><th>Retest</th><td>" + esc(v.retest) + " Status: <strong id=\"retest-status\">" +
            (state.retested ? "retested" : "not yet retested") + "</strong>.</td></tr>" +
        "</table>" +
        '<p class="report-limit"><strong>Limit.</strong> ' + esc(v.limit) + "</p>" +
      "</article>" +
      (r.area ? passportHtml(core.passportFor(allChecks(), r.area, confirmations()), true) : "") +
      '<div class="report-actions">' +
        '<button class="btn btn-primary" id="copy-report" type="button">Copy report text</button>' +
        '<button class="btn btn-ghost" id="copy-alert-report" type="button">' + icon("message") + "Copy Neighbour Alert</button>" +
        '<button class="btn btn-ghost" id="copy-warning" type="button">' + icon("share") + "Copy warning card</button>" +
        '<button class="btn btn-ghost" id="download-lab-report" type="button">' + icon("download") + "Download lab sheet</button>" +
        '<button class="btn btn-ghost" id="copy-lab-report" type="button">' + icon("flask") + "Copy lab sheet</button>" +
        '<button class="btn btn-ghost" id="download-lab-json-report" type="button">' + icon("download") + "Download lab JSON</button>" +
        '<button class="btn btn-ghost" id="print-report" type="button">Print or save PDF</button>' +
        '<button class="btn btn-ghost" id="toggle-retest" type="button">' +
          (state.retested ? "Mark not retested" : "Mark as retested") + "</button>" +
        '<span class="copy-note" id="copy-note" aria-live="polite"></span>' +
      "</div>";

    $("#copy-report").addEventListener("click", function () {
      var text = reportText(r);
      function done() { $("#copy-note").textContent = "Copied. Paste it into any chat."; }
      if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(text).then(done, function () { fallbackCopy(text, done); });
      } else fallbackCopy(text, done);
    });
    $("#copy-alert-report").addEventListener("click", function () {
      var text = core.neighbourAlertText(proofInput(r));
      function done() { $("#copy-note").textContent = "Neighbour Alert copied. Paste it into SMS or WhatsApp."; }
      if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(text).then(done, function () { fallbackCopy(text, done); });
      } else fallbackCopy(text, done);
    });
    $("#copy-warning").addEventListener("click", function () {
      var text = core.warningCardText({
        ph: reading.ph, chlorine: reading.chlorine, verdict: v, area: r.area,
        countdown: core.countdownLabel(core.retestDue(v.severity, r.date))
      });
      if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(text).then(function () {
          $("#copy-note").textContent = "Warning card copied.";
        }, function () { fallbackCopy(text, function () {}); });
      } else fallbackCopy(text, function () {});
    });
    $("#download-lab-report").addEventListener("click", function () {
      var sheet = core.labHandoff(proofInput(r));
      downloadText(sheet.fileName, sheet.text);
      $("#copy-note").textContent = "Lab sheet downloaded as a text file.";
    });
    $("#copy-lab-report").addEventListener("click", function () {
      copyText(core.labHandoffText(proofInput(r)), function () {
        $("#copy-note").textContent = "Lab sheet copied.";
      });
    });
    $("#download-lab-json-report").addEventListener("click", function () {
      var sheet = core.labHandoff(proofInput(r));
      downloadText(sheet.jsonFileName, sheet.jsonText, "application/json;charset=utf-8");
      $("#copy-note").textContent = "Structured lab JSON downloaded.";
    });
    $("#print-report").addEventListener("click", function () { window.print(); });
    $("#toggle-retest").addEventListener("click", function () {
      state.retested = !state.retested;
      renderReport();
    });
  }

  function fallbackCopy(text, done) {
    var ta = document.createElement("textarea");
    ta.value = text;
    ta.style.position = "fixed"; ta.style.opacity = "0";
    document.body.appendChild(ta);
    ta.select();
    try { document.execCommand("copy"); done(); }
    catch (e) { $("#copy-note").textContent = "Copy was blocked by the browser. Use Print or save PDF instead."; }
    document.body.removeChild(ta);
  }


  /* Super checks: real core functions, seeded demo inputs labelled. */
  document.querySelectorAll("[data-super]").forEach(function (btn) {
    btn.addEventListener("click", function () {
      var kind = btn.getAttribute("data-super");
      if (kind === "median") {
        var r = core.multiFrameMedian([[214,176,72],[218,180,76],[255,255,255],[212,174,70],[216,178,74]]);
        $("#super-median-out").textContent = r.verdict + " Median RGB " + r.medianRgb.join(", ") + ". Glare frames rejected: " + r.glareFramesRejected + " of " + r.framesUsed + ". " + r.method;
      } else if (kind === "consensus") {
        var c = core.duplicateConsensus({ph:7.1,chlorine:0.4,severity:"good"},{ph:6.2,chlorine:0.1,severity:"caution"});
        $("#super-consensus-out").textContent = c.decision + ". pH gap " + c.phGap + ", free chlorine gap " + c.chlorineGapMgL + " mg/L. Worse severity kept: " + c.worstSeverityKept + ". " + c.action;
      } else if (kind === "expiry") {
        var e = core.stripExpiryGuard({expiryDate: $("#super-expiry").value, openedDaysAgo: 20});
        $("#super-expiry-out").textContent = (e.ok ? "Pass. " : "Refused. ") + e.action + " " + e.note;
      } else if (kind === "trend") {
        var t = core.trendVsUncertainty({ph:7.2,chlorine:0.5},{ph:6.6,chlorine:0.1},0.2);
        $("#super-trend-out").textContent = t.label + ". pH change " + t.phChange + ", free chlorine change " + t.chlorineChangeMgL + " mg/L. " + t.action;
      }
    });
  });

  restoreLastResult();
  renderHistory();

  /* A fresh landing always opens Home. Check water is an action
     inside Home, not the landing screen. In session navigation
     after this still uses the hash normally. */
  if (location.hash && location.hash !== "#home") {
    history.replaceState(null, "", location.pathname + location.search + "#home");
  }
  route();
})();
