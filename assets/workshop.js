/* Felix' Workshop — Drawers, Pinned Strip & Quick-Launcher
   Keeps localStorage['workshop-pinned'] synced with every tool page. */
(function () {
  "use strict";

  var PIN_KEY = "workshop-pinned";
  var DRAWER_KEY = "workshop-drawer";
  var RECENT_KEY = "workshop-recent";

  var DRAWERS = {
    media: {
      title: "Media",
      colorVar: "var(--enamel-media)",
      compartments: ["Visual & Spatial", "Audio & Signal"]
    },
    documents: {
      title: "Documents",
      colorVar: "var(--enamel-documents)",
      compartments: null
    },
    maths: {
      title: "Maths & Code",
      colorVar: "var(--enamel-maths)",
      compartments: null
    },
    sky: {
      title: "Sky & Network",
      colorVar: "var(--enamel-sky)",
      compartments: null
    },
    all: {
      title: "All tools",
      colorVar: "var(--enamel-all)",
      compartments: null
    }
  };

  var ICONS = {
    "draw-svg":
      '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="square">' +
      '<rect x="3" y="3" width="6" height="6" fill="var(--drawer-color)" stroke="none"/>' +
      '<rect x="9" y="9" width="6" height="6" fill="currentColor" stroke="none"/>' +
      '<rect x="15" y="15" width="6" height="6" fill="currentColor" stroke="none"/>' +
      '<rect x="15" y="3" width="6" height="6"/><rect x="3" y="15" width="6" height="6"/></svg>',

    "metadata-cleaner":
      '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round">' +
      '<path d="M3 8V5h18v14h-4"/><path d="M3 19l5.5-5.5 4 4L17 13"/><circle cx="8.5" cy="9" r="1.4" fill="currentColor" stroke="none"/>' +
      '<path d="M3 3l18 18" stroke="var(--drawer-color)" stroke-width="1.8"/></svg>',

    "chiptune-tracker":
      '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="square">' +
      '<path d="M2 15h3.5V6h5.5v12h5.5V9H22"/>' +
      '<rect x="7" y="8" width="2.4" height="2.4" fill="var(--drawer-color)" stroke="none"/></svg>',

    "fourier-bench":
      '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round">' +
      '<path d="M4 19v-5M8 19v-9M16 19v-11M20 19v-6"/>' +
      '<path d="M12 19V4" stroke="var(--drawer-color)" stroke-width="2.1"/>' +
      '<path d="M2.5 19.5h19" stroke-width="1.3"/></svg>',

    "overprint":
      '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5">' +
      '<circle cx="9.5" cy="10" r="6"/><circle cx="14.5" cy="14" r="6"/>' +
      '<path d="M12 8.2a6 6 0 0 1 0 7.6 6 6 0 0 1 0-7.6Z" fill="var(--drawer-color)" stroke="none"/></svg>',

    "morse-key":
      '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round">' +
      '<circle cx="4.5" cy="11" r="2.2" fill="var(--drawer-color)" stroke="none"/>' +
      '<path d="M9.5 11h6"/><circle cx="19.5" cy="11" r="2.2" fill="currentColor" stroke="none"/>' +
      '<path d="M3 17.5h18" stroke-width="1.2" opacity="0.45"/></svg>',

    "morse-bench":
      '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round">' +
      '<path d="M3 7h5M12 7h9"/><path d="M3 12.5h3" stroke="var(--drawer-color)" stroke-width="2.2"/><path d="M9.5 12.5h8.5"/>' +
      '<path d="M3 18h18M6 16v2M12 16v2M18 16v2" stroke-width="1.3"/></svg>',

    "portrait":
      '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linejoin="round">' +
      '<rect x="3" y="3" width="18" height="18" rx="1"/>' +
      '<circle cx="12" cy="9.5" r="3.2" fill="var(--drawer-color)" stroke="none"/>' +
      '<path d="M6.5 21v-2.2c0-2.1 2.4-3.6 5.5-3.6s5.5 1.5 5.5 3.6V21"/></svg>',

    "fourier-atelier":
      '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.45">' +
      '<circle cx="10.5" cy="12" r="7.5"/><circle cx="16.5" cy="8.5" r="3.2"/>' +
      '<path d="M10.5 12l6-3.5 2.6-1.5"/>' +
      '<circle cx="19.1" cy="7" r="1.8" fill="var(--drawer-color)" stroke="none"/></svg>',

    "room-planner":
      '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="square">' +
      '<path d="M3 3h18v18h-7M8 21H3V3"/><path d="M14 21a6 6 0 0 0-6-6v6" stroke-dasharray="2 2" stroke-width="1.2"/>' +
      '<path d="M3 11.5h7.5V3"/><rect x="14.5" y="6" width="3.5" height="3.5" fill="var(--drawer-color)" stroke="none"/></svg>',

    "pdf-toolkit":
      '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linejoin="round">' +
      '<path d="M5 3h9l5 5v13H5V3Z"/><path d="M14 3v5h5"/>' +
      '<path d="M8.5 12.5h7" stroke="var(--drawer-color)" stroke-width="2.2" stroke-linecap="round"/>' +
      '<path d="M8.5 16.5h5" stroke-linecap="round"/></svg>',

    "bingo-cards":
      '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.4">' +
      '<rect x="3" y="3" width="18" height="18" rx="1"/>' +
      '<path d="M9 3v18M15 3v18M3 9h18M3 15h18"/>' +
      '<rect x="10.2" y="10.2" width="3.6" height="3.6" fill="var(--drawer-color)" stroke="none"/></svg>',

    "route-sheet":
      '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round">' +
      '<path d="M5 19v-6.5l5.5-5.5h4.5v6h4"/>' +
      '<circle cx="5" cy="19" r="2.2" fill="var(--drawer-color)" stroke="none"/>' +
      '<circle cx="19" cy="13" r="2.2" fill="currentColor" stroke="none"/></svg>',

    "random-numbers":
      '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5">' +
      '<rect x="3.5" y="3.5" width="17" height="17" rx="2"/>' +
      '<circle cx="8" cy="8" r="1.4" fill="currentColor" stroke="none"/>' +
      '<circle cx="16" cy="8" r="1.4" fill="currentColor" stroke="none"/>' +
      '<circle cx="12" cy="12" r="1.6" fill="var(--drawer-color)" stroke="none"/>' +
      '<circle cx="8" cy="16" r="1.4" fill="currentColor" stroke="none"/>' +
      '<circle cx="16" cy="16" r="1.4" fill="currentColor" stroke="none"/></svg>',

    "abecedarian":
      '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round">' +
      '<path d="M4 8.5h16M16 4.5l4 4-4 4"/>' +
      '<path d="M20 15.5H4M8 11.5l-4 4 4 4" stroke="var(--drawer-color)"/></svg>',

    "neuron-bench":
      '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.4">' +
      '<path d="M6 6.5L12 12M6 17.5L12 12M12 12l6-4.5M12 12l6 4.5"/>' +
      '<circle cx="5.5" cy="6.5" r="2" fill="currentColor" stroke="none"/>' +
      '<circle cx="5.5" cy="17.5" r="2" fill="currentColor" stroke="none"/>' +
      '<circle cx="12" cy="12" r="2.5" fill="var(--drawer-color)" stroke="none"/>' +
      '<circle cx="18.5" cy="7.5" r="2" fill="currentColor" stroke="none"/>' +
      '<circle cx="18.5" cy="16.5" r="2" fill="currentColor" stroke="none"/></svg>',

    "expression-problem":
      '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5">' +
      '<rect x="3.5" y="3.5" width="7" height="7" fill="var(--drawer-color)" stroke="none"/>' +
      '<rect x="13.5" y="3.5" width="7" height="7"/><rect x="3.5" y="13.5" width="7" height="7"/><rect x="13.5" y="13.5" width="7" height="7"/></svg>',

    "odometer":
      '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5">' +
      '<rect x="2.5" y="6" width="19" height="12" rx="1.5"/><path d="M8.8 6v12M15.2 6v12"/>' +
      '<path d="M5.7 10.5v3M12 10.5v3" stroke-linecap="round"/>' +
      '<rect x="17.3" y="9.8" width="2.2" height="4.4" fill="var(--drawer-color)" stroke="none"/></svg>',

    "bridge-days":
      '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="square">' +
      '<rect x="3" y="5" width="18" height="16" rx="1"/>' +
      '<path d="M3 10h18M8 3v3M16 3v3"/>' +
      '<rect x="6" y="13.5" width="3.2" height="3.2" fill="currentColor" stroke="none"/>' +
      '<rect x="10.4" y="13.5" width="3.2" height="3.2" fill="var(--drawer-color)" stroke="none"/>' +
      '<rect x="14.8" y="13.5" width="3.2" height="3.2" fill="currentColor" stroke="none"/></svg>',

    "star-chart":
      '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.45" stroke-linecap="round">' +
      '<path d="M12 2.5v19M2.5 12h19M6.5 6.5l11 11M17.5 6.5l-11 11"/>' +
      '<circle cx="12" cy="12" r="2.6" fill="var(--drawer-color)" stroke="none"/></svg>',

    "eclipse-recon":
      '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5">' +
      '<circle cx="12" cy="12" r="8" stroke="var(--drawer-color)" stroke-width="1.8"/>' +
      '<circle cx="12.5" cy="12" r="5.6" fill="currentColor" stroke="none"/></svg>',

    "eclipse-countdown":
      '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round">' +
      '<path d="M5 3h14M5 21h14M7 3v3.5l5 5.5 5-5.5V3M7 21v-3.5l5-5.5 5 5.5V21"/>' +
      '<path d="M9.5 19h5l-2.5-3-2.5 3Z" fill="var(--drawer-color)" stroke="none"/></svg>',

    "network-inspector":
      '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round">' +
      '<rect x="2.5" y="7" width="5.5" height="10" rx="1"/><rect x="16" y="7" width="5.5" height="10" rx="1"/>' +
      '<path d="M8 9.5h8M13.5 7l2.5 2.5M16 14.5H8M10.5 17L8 14.5" stroke="var(--drawer-color)"/></svg>'
  };

  var TOOLS = [
    { slug: "draw-svg", name: "Pixel Art Editor", desc: "Draw pixel art and save it as SVG.", drawer: "media", compartment: "Visual & Spatial", custody: "local", keywords: "sprite grid canvas vector image drawing svg pixel art" },
    { slug: "metadata-cleaner", name: "Metadata Cleaner", desc: "See and remove hidden data in photos, like GPS location.", drawer: "media", compartment: "Visual & Spatial", custody: "local", keywords: "exif iptc xmp jpeg png webp photo privacy strip gps" },
    { slug: "overprint", name: "Overprint", desc: "Overlap coloured shapes and see how their colours mix.", drawer: "media", compartment: "Visual & Spatial", custody: "local", keywords: "color colour ink light multiply screen cmyk rgb svg shapes" },
    { slug: "portrait", name: "Portrait", desc: "Turn a photo of a face into a black and white image.", drawer: "media", compartment: "Visual & Spatial", custody: "local", keywords: "dither threshold stencil monochrome png svg face photo" },
    { slug: "fourier-atelier", name: "Fourier Drawing", desc: "Draw an SVG with a chain of rotating circles.", drawer: "media", compartment: "Visual & Spatial", custody: "local", keywords: "epicycles fft animation curve path vector circles svg" },
    { slug: "room-planner", name: "Room Planner", desc: "Draw a floor plan and place furniture to scale.", drawer: "media", compartment: "Visual & Spatial", custody: "local", keywords: "architecture interior layout blueprint house walls doors furniture floor plan" },

    { slug: "chiptune-tracker", name: "Chiptune Tracker", desc: "Write music for the NES sound chip and save it as WAV.", drawer: "media", compartment: "Audio & Signal", custody: "local", keywords: "audio 8bit synth pattern sequencer 2a03 sound nes wav music" },
    { slug: "fourier-bench", name: "Sound Spectrum", desc: "Split a sound into sine waves and rebuild it.", drawer: "media", compartment: "Audio & Signal", custody: "local", keywords: "fft spectrogram audio frequency harmonics wave fourier sine" },
    { slug: "morse-key", name: "Morse Key", desc: "Tap morse code on the space bar and see it decoded.", drawer: "media", compartment: "Audio & Signal", custody: "local", keywords: "telegraph dit dah audio rhythm decoder spacebar" },
    { slug: "morse-bench", name: "Morse Speed Test", desc: "Test how fast you send morse code.", drawer: "media", compartment: "Audio & Signal", custody: "local", keywords: "wpm typing practice telegraph dit dah speed" },

    { slug: "pdf-toolkit", name: "PDF Toolkit", desc: "Merge, split, reorder, rotate and redact PDF pages.", drawer: "documents", custody: "local", keywords: "document highlight blackout metadata combine pages merge split redact pdf" },
    { slug: "bingo-cards", name: "Bingo Cards", desc: "Print bingo cards from your own list of words.", drawer: "documents", custody: "local", keywords: "pdf game generator printable sheet qr words" },
    { slug: "route-sheet", name: "Route Sheet", desc: "Turn a GPX file or map link into a printable route.", drawer: "documents", custody: "fetch", keywords: "gpx kml geojson map navigation directions hike bike pdf printable" },

    { slug: "random-numbers", name: "Random Numbers", desc: "Generate random numbers from 11 distributions.", drawer: "maths", custody: "local", keywords: "rng statistics normal uniform poisson seed csv json distributions" },
    { slug: "abecedarian", name: "Abecedarian Distance", desc: "Count the alphabet swaps that put a word in alphabetical order.", drawer: "maths", custody: "local", keywords: "words language cayley permutation sorting letters alphabet" },
    { slug: "neuron-bench", name: "Neural Network", desc: "Build and train a small neural network.", drawer: "maths", custody: "local", keywords: "mlp machine learning ai perceptron xor training csv neuron" },
    { slug: "expression-problem", name: "Expression Problem", desc: "Compare how objects and functions organise the same code.", drawer: "maths", custody: "local", keywords: "oop fp python dispatch programming architecture objects functions" },
    { slug: "odometer", name: "Odometer", desc: "Count in any base from 2 to 16.", drawer: "maths", custody: "local", keywords: "binary hex octal decimal radix counter numbers base reels" },
    { slug: "bridge-days", name: "Bridge Days", desc: "Find long weekends, bridge days and vacation stretches for any year.", drawer: "maths", custody: "local", keywords: "vacation holiday fenstertag pto leave calendar austria germany switzerland school holidays long weekend" },

    { slug: "star-chart", name: "Star Chart", desc: "See the sky for any place and time.", drawer: "sky", custody: "fetch", keywords: "astronomy constellations planets moon stars night sky" },
    { slug: "eclipse-recon", name: "Eclipse Planner", desc: "Plan where to watch a total solar eclipse.", drawer: "sky", custody: "fetch", wip: true, keywords: "sun moon totality map weather terrain shadow solar eclipse" },
    { slug: "eclipse-countdown", name: "Eclipse Countdown", desc: "Count down to the next solar eclipse at your location.", drawer: "sky", custody: "fetch", keywords: "sun moon timer phases astronomy solar eclipse" },
    { slug: "network-inspector", name: "Network Inspector", desc: "See what your browser reveals to every website.", drawer: "sky", custody: "fetch", keywords: "ip headers fingerprint dns privacy connection browser" }
  ];

  var TOOL_MAP = {};
  TOOLS.forEach(function (t) {
    TOOL_MAP[t.slug] = t;
    t._haystack = (t.name + " " + t.desc + " " + t.slug + " " + t.drawer + " " + t.custody + " " + t.keywords).toLowerCase();
  });

  function readList(key) {
    try {
      var raw = JSON.parse(localStorage.getItem(key));
      return Array.isArray(raw) ? raw.filter(function (x) { return typeof x === "string"; }) : [];
    } catch (err) {
      return [];
    }
  }

  function writeList(key, list) {
    try {
      localStorage.setItem(key, JSON.stringify(list));
    } catch (err) {}
  }

  function readDrawer() {
    try {
      var saved = localStorage.getItem(DRAWER_KEY);
      return saved && DRAWERS[saved] ? saved : "media";
    } catch (err) {
      return "media";
    }
  }

  function writeDrawer(id) {
    try {
      localStorage.setItem(DRAWER_KEY, id);
    } catch (err) {}
  }

  function recordRecent(slug) {
    if (!TOOL_MAP[slug]) return;
    var recent = readList(RECENT_KEY).filter(function (s) { return s !== slug; });
    recent.unshift(slug);
    writeList(RECENT_KEY, recent.slice(0, 4));
  }

  function esc(str) {
    return String(str)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  function init() {
    var tray = document.getElementById("drawerTray");
    var pinnedStrip = document.getElementById("pinnedStrip");
    var pegRail = document.getElementById("pegRail");
    var drawerTabs = Array.prototype.slice.call(document.querySelectorAll("[data-drawer-tab]"));

    var launcherOpenBtn = document.getElementById("launcherOpen");
    var launcherKbd = document.getElementById("launcherKbd");
    var launcherModal = document.getElementById("launcherModal");
    var launcherInput = document.getElementById("launcherInput");
    var launcherResults = document.getElementById("launcherResults");
    var launcherSummary = document.getElementById("launcherSummary");

    var activeDrawer = readDrawer();
    var paletteIndex = 0;
    var paletteList = [];
    var lastFocus = null;

    if (launcherKbd && !/Mac|iPhone|iPad|iPod/i.test(navigator.platform || navigator.userAgent)) {
      launcherKbd.textContent = "Ctrl K";
    }

    function getPinned() {
      return readList(PIN_KEY).filter(function (slug) { return !!TOOL_MAP[slug]; });
    }

    function togglePin(slug) {
      var pinned = getPinned();
      var at = pinned.indexOf(slug);
      if (at >= 0) pinned.splice(at, 1);
      else pinned.push(slug);
      writeList(PIN_KEY, pinned);
      renderPinned();
      renderTray();
    }

    function renderPinned() {
      var pinned = getPinned();
      if (!pinned.length) {
        if (pinnedStrip) pinnedStrip.hidden = true;
        if (pegRail) pegRail.innerHTML = "";
        return;
      }
      if (pinnedStrip) pinnedStrip.hidden = false;
      if (pegRail) {
        pegRail.innerHTML = pinned.map(function (slug) {
          var t = TOOL_MAP[slug];
          var d = DRAWERS[t.drawer];
          return (
            '<div class="peg-chip" style="--drawer-color:' + d.colorVar + '">' +
              '<a class="peg-chip__link" href="' + esc(t.slug) + '/" data-launch="' + esc(t.slug) + '">' +
                '<span class="peg-chip__icon" aria-hidden="true">' + ICONS[t.slug] + '</span>' +
                '<span>' + esc(t.name) + '</span>' +
              '</a>' +
              '<button class="peg-chip__unpin" type="button" data-pin="' + esc(t.slug) + '" aria-label="Unpin ' + esc(t.name) + '" title="Unpin">' +
                '<svg width="12" height="12" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" aria-hidden="true"><path d="M4 4l8 8M12 4l-8 8"/></svg>' +
              '</button>' +
            '</div>'
          );
        }).join("");
      }
    }

    function toolTileHTML(t, pinnedSet) {
      var d = DRAWERS[t.drawer];
      var isPinned = !!pinnedSet[t.slug];
      return (
        '<article class="tool-tile" style="--drawer-color:' + d.colorVar + '">' +
          '<div class="tool-tile__top">' +
            '<span class="tool-tile__icon" aria-hidden="true">' + ICONS[t.slug] + '</span>' +
            '<a class="tool-tile__link" href="' + esc(t.slug) + '/" data-launch="' + esc(t.slug) + '">' +
              '<h3 class="tool-tile__name">' + esc(t.name) + '</h3>' +
            '</a>' +
            '<button class="pin-toggle" type="button" data-pin="' + esc(t.slug) + '" aria-pressed="' + (isPinned ? "true" : "false") + '" aria-label="' + (isPinned ? "Unpin " : "Pin ") + esc(t.name) + '" title="' + (isPinned ? "Unpin" : "Pin to top") + '">' +
              '<span class="pin-mark" aria-hidden="true"></span>' +
            '</button>' +
          '</div>' +
          '<p class="tool-tile__desc">' + esc(t.desc) + '</p>' +
          '<div class="tool-tile__foot">' +
            '<span class="tool-tile__custody" data-custody="' + esc(t.custody) + '">' + esc(t.custody) + '</span>' +
            (t.wip ? '<span class="wip-tag">under construction</span>' : '') +
          '</div>' +
        '</article>'
      );
    }

    function ledgerRowHTML(t, pinnedSet) {
      var d = DRAWERS[t.drawer];
      var isPinned = !!pinnedSet[t.slug];
      return (
        '<div class="ledger-row" style="--drawer-color:' + d.colorVar + '">' +
          '<span class="ledger-row__icon" aria-hidden="true">' + ICONS[t.slug] + '</span>' +
          '<a class="ledger-row__link" href="' + esc(t.slug) + '/" data-launch="' + esc(t.slug) + '">' + esc(t.name) + '</a>' +
          '<span class="ledger-row__desc">' + esc(t.desc) + '</span>' +
          '<span class="ledger-row__custody">' + esc(t.custody) + '</span>' +
          '<button class="pin-toggle" type="button" data-pin="' + esc(t.slug) + '" aria-pressed="' + (isPinned ? "true" : "false") + '" aria-label="' + (isPinned ? "Unpin " : "Pin ") + esc(t.name) + '" title="' + (isPinned ? "Unpin" : "Pin to top") + '">' +
            '<span class="pin-mark" aria-hidden="true"></span>' +
          '</button>' +
        '</div>'
      );
    }

    function renderTray() {
      var meta = DRAWERS[activeDrawer] || DRAWERS.media;
      var pinnedSet = {};
      getPinned().forEach(function (slug) { pinnedSet[slug] = true; });

      drawerTabs.forEach(function (btn) {
        var on = btn.getAttribute("data-drawer-tab") === activeDrawer;
        btn.setAttribute("aria-selected", on ? "true" : "false");
      });

      tray.style.setProperty("--tray-color", meta.colorVar);

      var count = activeDrawer === "all"
        ? TOOLS.length
        : TOOLS.filter(function (t) { return t.drawer === activeDrawer; }).length;

      var headHTML =
        '<div class="tray__head">' +
          '<div class="tray__title-wrap">' +
            '<span class="tray__swatch" aria-hidden="true"></span>' +
            '<h2 class="tray__title">' + esc(meta.title) + '</h2>' +
          '</div>' +
          '<span class="tray__count">' + count + (count === 1 ? ' tool' : ' tools') + '</span>' +
        '</div>';

      if (activeDrawer === "all") {
        var drawerOrder = ["media", "documents", "maths", "sky"];
        var bodyAll = drawerOrder.map(function (key) {
          var list = TOOLS.filter(function (t) { return t.drawer === key; });
          var d = DRAWERS[key];
          return (
            '<div class="compartment">' +
              '<div class="compartment__head">' + esc(d.title) + '</div>' +
              '<div class="ledger">' + list.map(function (t) { return ledgerRowHTML(t, pinnedSet); }).join("") + '</div>' +
            '</div>'
          );
        }).join("");
        tray.innerHTML = headHTML + bodyAll;
        return;
      }

      var drawerTools = TOOLS.filter(function (t) { return t.drawer === activeDrawer; });

      if (meta.compartments && meta.compartments.length) {
        var bodyComp = meta.compartments.map(function (comp) {
          var sub = drawerTools.filter(function (t) { return t.compartment === comp; });
          return (
            '<div class="compartment">' +
              '<div class="compartment__head">' + esc(comp) + '</div>' +
              '<div class="tool-grid">' + sub.map(function (t) { return toolTileHTML(t, pinnedSet); }).join("") + '</div>' +
            '</div>'
          );
        }).join("");
        tray.innerHTML = headHTML + bodyComp;
      } else {
        tray.innerHTML =
          headHTML +
          '<div class="tool-grid">' +
            drawerTools.map(function (t) { return toolTileHTML(t, pinnedSet); }).join("") +
          '</div>';
      }
    }

    function setDrawer(id) {
      if (!DRAWERS[id]) return;
      activeDrawer = id;
      writeDrawer(id);
      renderTray();
    }

    /* ── Quick-Launcher Modal (Cmd+K / "/") ───────────────────────────────── */
    function openLauncher() {
      if (!launcherModal) return;
      lastFocus = document.activeElement;
      launcherModal.hidden = false;
      launcherInput.value = "";
      paletteIndex = 0;
      renderLauncher("");
      launcherInput.focus();
    }

    function closeLauncher() {
      if (!launcherModal || launcherModal.hidden) return;
      launcherModal.hidden = true;
      if (lastFocus && typeof lastFocus.focus === "function") {
        lastFocus.focus();
      }
    }

    function renderLauncher(query) {
      var raw = query.trim().toLowerCase();
      var terms = raw ? raw.split(/\s+/).filter(Boolean) : [];
      paletteList = [];
      var html = "";

      if (!terms.length) {
        var pinned = getPinned().map(function (s) { return TOOL_MAP[s]; });
        var recent = readList(RECENT_KEY)
          .filter(function (s) { return TOOL_MAP[s] && pinned.indexOf(TOOL_MAP[s]) === -1; })
          .map(function (s) { return TOOL_MAP[s]; });

        if (pinned.length) {
          html += '<div class="palette-group-label">Pinned</div>';
          pinned.forEach(function (t) {
            html += paletteItemHTML(t, paletteList.length);
            paletteList.push(t);
          });
        }
        if (recent.length) {
          html += '<div class="palette-group-label">Recent</div>';
          recent.forEach(function (t) {
            html += paletteItemHTML(t, paletteList.length);
            paletteList.push(t);
          });
        }
        html += '<div class="palette-group-label">All tools</div>';
        TOOLS.forEach(function (t) {
          if (paletteList.indexOf(t) >= 0) return;
          html += paletteItemHTML(t, paletteList.length);
          paletteList.push(t);
        });
      } else {
        var matches = TOOLS.filter(function (t) {
          for (var i = 0; i < terms.length; i++) {
            if (t._haystack.indexOf(terms[i]) === -1) return false;
          }
          return true;
        });
        if (!matches.length) {
          launcherResults.innerHTML = '<div class="palette-empty">No tool matches "' + esc(query.trim()) + '".</div>';
          if (launcherSummary) launcherSummary.textContent = "0 matches";
          return;
        }
        matches.forEach(function (t) {
          html += paletteItemHTML(t, paletteList.length);
          paletteList.push(t);
        });
      }

      if (paletteIndex >= paletteList.length) paletteIndex = 0;
      launcherResults.innerHTML = html;
      highlightPaletteItem();
      if (launcherSummary) {
        launcherSummary.textContent = paletteList.length === 1 ? "1 tool" : paletteList.length + " tools";
      }
    }

    function paletteItemHTML(t, idx) {
      var d = DRAWERS[t.drawer];
      return (
        '<a class="palette-item" role="option" href="' + esc(t.slug) + '/" data-launch="' + esc(t.slug) + '" aria-selected="' + (idx === paletteIndex ? "true" : "false") + '" style="--drawer-color:' + d.colorVar + '">' +
          '<span class="palette-item__icon" aria-hidden="true">' + ICONS[t.slug] + '</span>' +
          '<span class="palette-item__body">' +
            '<div class="palette-item__name">' + esc(t.name) + '</div>' +
            '<div class="palette-item__desc">' + esc(t.desc) + '</div>' +
          '</span>' +
          '<span class="palette-item__tag">' + esc(d.title) + '</span>' +
        '</a>'
      );
    }

    function highlightPaletteItem() {
      var items = launcherResults.querySelectorAll(".palette-item");
      items.forEach(function (el, idx) {
        var on = idx === paletteIndex;
        el.setAttribute("aria-selected", on ? "true" : "false");
        if (on && el.scrollIntoView) el.scrollIntoView({ block: "nearest" });
      });
    }

    drawerTabs.forEach(function (btn) {
      btn.addEventListener("click", function () {
        setDrawer(btn.getAttribute("data-drawer-tab"));
      });
    });

    document.addEventListener("click", function (e) {
      var pinBtn = e.target.closest && e.target.closest("[data-pin]");
      if (pinBtn) {
        e.preventDefault();
        e.stopPropagation();
        togglePin(pinBtn.getAttribute("data-pin"));
        return;
      }
      var launchLink = e.target.closest && e.target.closest("[data-launch]");
      if (launchLink) {
        recordRecent(launchLink.getAttribute("data-launch"));
      }
    });

    if (launcherOpenBtn) launcherOpenBtn.addEventListener("click", openLauncher);
    if (launcherModal) {
      launcherModal.addEventListener("click", function (e) {
        if (e.target === launcherModal) closeLauncher();
      });
    }
    if (launcherInput) {
      launcherInput.addEventListener("input", function () {
        paletteIndex = 0;
        renderLauncher(launcherInput.value);
      });
      launcherInput.addEventListener("keydown", function (e) {
        if (e.key === "Escape") {
          e.preventDefault();
          closeLauncher();
        } else if (e.key === "ArrowDown") {
          e.preventDefault();
          if (paletteList.length) {
            paletteIndex = (paletteIndex + 1) % paletteList.length;
            highlightPaletteItem();
          }
        } else if (e.key === "ArrowUp") {
          e.preventDefault();
          if (paletteList.length) {
            paletteIndex = (paletteIndex - 1 + paletteList.length) % paletteList.length;
            highlightPaletteItem();
          }
        } else if (e.key === "Enter") {
          if (paletteList[paletteIndex]) {
            e.preventDefault();
            var target = paletteList[paletteIndex];
            recordRecent(target.slug);
            window.location.href = target.slug + "/";
          }
        }
      });
    }

    document.addEventListener("keydown", function (e) {
      var isModK = (e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k";
      if (isModK) {
        e.preventDefault();
        if (launcherModal && launcherModal.hidden) openLauncher();
        else closeLauncher();
        return;
      }
      if (launcherModal && !launcherModal.hidden) return;

      var tag = (document.activeElement && document.activeElement.tagName) || "";
      if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") return;

      if (e.key === "/" && !e.metaKey && !e.ctrlKey && !e.altKey) {
        e.preventDefault();
        openLauncher();
      } else if (!e.metaKey && !e.ctrlKey && !e.altKey) {
        if (e.key === "1") setDrawer("media");
        else if (e.key === "2") setDrawer("documents");
        else if (e.key === "3") setDrawer("maths");
        else if (e.key === "4") setDrawer("sky");
        else if (e.key === "0") setDrawer("all");
      }
    });

    window.addEventListener("storage", function (e) {
      if (e.key === PIN_KEY) {
        renderPinned();
        renderTray();
      }
    });

    renderPinned();
    renderTray();
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", init);
  } else {
    init();
  }
})();
