/* Felix' Workshop — Open Tool Wall, Honest Topic Filter Tags & Pinned Rail
   Keeps localStorage['workshop-pinned'] synced with every tool page. */
(function () {
  "use strict";

  var PIN_KEY = "workshop-pinned";

  var TAG_ORDER = ["all", "files", "planning", "visual", "sound", "astronomy", "math"];

  var TAGS = {
    all:       { label: "All",           colorVar: "var(--pp-edge)" },
    files:     { label: "Files & Print", colorVar: "var(--pp-plate-1)" },
    planning:  { label: "Planning",      colorVar: "var(--pp-plate-1)" },
    visual:    { label: "Visual",        colorVar: "var(--pp-plate-2)" },
    sound:     { label: "Sound",         colorVar: "var(--pp-plate-2)" },
    astronomy: { label: "Astronomy",     colorVar: "var(--pp-plate-3)" },
    math:      { label: "Math & Code",   colorVar: "var(--pp-plate-3)" }
  };

  var ICONS = {
    "draw-svg":
      '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="square">' +
      '<rect x="3" y="3" width="6" height="6" fill="var(--plate-accent)" stroke="none"/>' +
      '<rect x="9" y="9" width="6" height="6" fill="currentColor" stroke="none"/>' +
      '<rect x="15" y="15" width="6" height="6" fill="currentColor" stroke="none"/>' +
      '<rect x="15" y="3" width="6" height="6"/><rect x="3" y="15" width="6" height="6"/></svg>',

    "metadata-cleaner":
      '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round">' +
      '<path d="M3 8V5h18v14h-4"/><path d="M3 19l5.5-5.5 4 4L17 13"/><circle cx="8.5" cy="9" r="1.4" fill="currentColor" stroke="none"/>' +
      '<path d="M3 3l18 18" stroke="var(--plate-accent)" stroke-width="1.8"/></svg>',

    "chiptune-tracker":
      '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="square">' +
      '<path d="M2 15h3.5V6h5.5v12h5.5V9H22"/>' +
      '<rect x="7" y="8" width="2.4" height="2.4" fill="var(--plate-accent)" stroke="none"/></svg>',

    "fourier-bench":
      '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round">' +
      '<path d="M4 19v-5M8 19v-9M16 19v-11M20 19v-6"/>' +
      '<path d="M12 19V4" stroke="var(--plate-accent)" stroke-width="2.1"/>' +
      '<path d="M2.5 19.5h19" stroke-width="1.3"/></svg>',

    "overprint":
      '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5">' +
      '<circle cx="9.5" cy="10" r="6"/><circle cx="14.5" cy="14" r="6"/>' +
      '<path d="M12 8.2a6 6 0 0 1 0 7.6 6 6 0 0 1 0-7.6Z" fill="var(--plate-accent)" stroke="none"/></svg>',

    "morse-key":
      '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round">' +
      '<circle cx="4.5" cy="11" r="2.2" fill="var(--plate-accent)" stroke="none"/>' +
      '<path d="M9.5 11h6"/><circle cx="19.5" cy="11" r="2.2" fill="currentColor" stroke="none"/>' +
      '<path d="M3 17.5h18" stroke-width="1.2" opacity="0.45"/></svg>',

    "morse-bench":
      '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round">' +
      '<path d="M3 7h5M12 7h9"/><path d="M3 12.5h3" stroke="var(--plate-accent)" stroke-width="2.2"/><path d="M9.5 12.5h8.5"/>' +
      '<path d="M3 18h18M6 16v2M12 16v2M18 16v2" stroke-width="1.3"/></svg>',

    "portrait":
      '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linejoin="round">' +
      '<rect x="3" y="3" width="18" height="18" rx="1"/>' +
      '<circle cx="12" cy="9.5" r="3.2" fill="var(--plate-accent)" stroke="none"/>' +
      '<path d="M6.5 21v-2.2c0-2.1 2.4-3.6 5.5-3.6s5.5 1.5 5.5 3.6V21"/></svg>',

    "fourier-atelier":
      '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.45">' +
      '<circle cx="10.5" cy="12" r="7.5"/><circle cx="16.5" cy="8.5" r="3.2"/>' +
      '<path d="M10.5 12l6-3.5 2.6-1.5"/>' +
      '<circle cx="19.1" cy="7" r="1.8" fill="var(--plate-accent)" stroke="none"/></svg>',

    "room-planner":
      '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="square">' +
      '<path d="M3 3h18v18h-7M8 21H3V3"/><path d="M14 21a6 6 0 0 0-6-6v6" stroke-dasharray="2 2" stroke-width="1.2"/>' +
      '<path d="M3 11.5h7.5V3"/><rect x="14.5" y="6" width="3.5" height="3.5" fill="var(--plate-accent)" stroke="none"/></svg>',

    "pdf-toolkit":
      '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linejoin="round">' +
      '<path d="M5 3h9l5 5v13H5V3Z"/><path d="M14 3v5h5"/>' +
      '<path d="M8.5 12.5h7" stroke="var(--plate-accent)" stroke-width="2.2" stroke-linecap="round"/>' +
      '<path d="M8.5 16.5h5" stroke-linecap="round"/></svg>',

    "bingo-cards":
      '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.4">' +
      '<rect x="3" y="3" width="18" height="18" rx="1"/>' +
      '<path d="M9 3v18M15 3v18M3 9h18M3 15h18"/>' +
      '<rect x="10.2" y="10.2" width="3.6" height="3.6" fill="var(--plate-accent)" stroke="none"/></svg>',

    "route-sheet":
      '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round">' +
      '<path d="M5 19v-6.5l5.5-5.5h4.5v6h4"/>' +
      '<circle cx="5" cy="19" r="2.2" fill="var(--plate-accent)" stroke="none"/>' +
      '<circle cx="19" cy="13" r="2.2" fill="currentColor" stroke="none"/></svg>',

    "random-numbers":
      '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5">' +
      '<rect x="3.5" y="3.5" width="17" height="17" rx="2"/>' +
      '<circle cx="8" cy="8" r="1.4" fill="currentColor" stroke="none"/>' +
      '<circle cx="16" cy="8" r="1.4" fill="currentColor" stroke="none"/>' +
      '<circle cx="12" cy="12" r="1.6" fill="var(--plate-accent)" stroke="none"/>' +
      '<circle cx="8" cy="16" r="1.4" fill="currentColor" stroke="none"/>' +
      '<circle cx="16" cy="16" r="1.4" fill="currentColor" stroke="none"/></svg>',

    "abecedarian":
      '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round">' +
      '<path d="M4 8.5h16M16 4.5l4 4-4 4"/>' +
      '<path d="M20 15.5H4M8 11.5l-4 4 4 4" stroke="var(--plate-accent)"/></svg>',

    "neuron-bench":
      '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.4">' +
      '<path d="M6 6.5L12 12M6 17.5L12 12M12 12l6-4.5M12 12l6 4.5"/>' +
      '<circle cx="5.5" cy="6.5" r="2" fill="currentColor" stroke="none"/>' +
      '<circle cx="5.5" cy="17.5" r="2" fill="currentColor" stroke="none"/>' +
      '<circle cx="12" cy="12" r="2.5" fill="var(--plate-accent)" stroke="none"/>' +
      '<circle cx="18.5" cy="7.5" r="2" fill="currentColor" stroke="none"/>' +
      '<circle cx="18.5" cy="16.5" r="2" fill="currentColor" stroke="none"/></svg>',

    "expression-problem":
      '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5">' +
      '<rect x="3.5" y="3.5" width="7" height="7" fill="var(--plate-accent)" stroke="none"/>' +
      '<rect x="13.5" y="3.5" width="7" height="7"/><rect x="3.5" y="13.5" width="7" height="7"/><rect x="13.5" y="13.5" width="7" height="7"/></svg>',

    "odometer":
      '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5">' +
      '<rect x="2.5" y="6" width="19" height="12" rx="1.5"/><path d="M8.8 6v12M15.2 6v12"/>' +
      '<path d="M5.7 10.5v3M12 10.5v3" stroke-linecap="round"/>' +
      '<rect x="17.3" y="9.8" width="2.2" height="4.4" fill="var(--plate-accent)" stroke="none"/></svg>',

    "bridge-days":
      '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="square">' +
      '<rect x="3" y="5" width="18" height="16" rx="1"/>' +
      '<path d="M3 10h18M8 3v3M16 3v3"/>' +
      '<rect x="6" y="13.5" width="3.2" height="3.2" fill="currentColor" stroke="none"/>' +
      '<rect x="10.4" y="13.5" width="3.2" height="3.2" fill="var(--plate-accent)" stroke="none"/>' +
      '<rect x="14.8" y="13.5" width="3.2" height="3.2" fill="currentColor" stroke="none"/></svg>',

    "star-chart":
      '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.45" stroke-linecap="round">' +
      '<path d="M12 2.5v19M2.5 12h19M6.5 6.5l11 11M17.5 6.5l-11 11"/>' +
      '<circle cx="12" cy="12" r="2.6" fill="var(--plate-accent)" stroke="none"/></svg>',

    "eclipse-recon":
      '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5">' +
      '<circle cx="12" cy="12" r="8" stroke="var(--plate-accent)" stroke-width="1.8"/>' +
      '<circle cx="12.5" cy="12" r="5.6" fill="currentColor" stroke="none"/></svg>',

    "eclipse-countdown":
      '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round">' +
      '<path d="M5 3h14M5 21h14M7 3v3.5l5 5.5 5-5.5V3M7 21v-3.5l5-5.5 5 5.5V21"/>' +
      '<path d="M9.5 19h5l-2.5-3-2.5 3Z" fill="var(--plate-accent)" stroke="none"/></svg>',

    "network-inspector":
      '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round">' +
      '<rect x="2.5" y="7" width="5.5" height="10" rx="1"/><rect x="16" y="7" width="5.5" height="10" rx="1"/>' +
      '<path d="M8 9.5h8M13.5 7l2.5 2.5M16 14.5H8M10.5 17L8 14.5" stroke="var(--plate-accent)"/></svg>'
  };

  /* All 23 tools on one open wall; tags[0] sets the plate's print register colour. */
  var TOOLS = [
    { slug: "pdf-toolkit", name: "PDF Toolkit", desc: "Merge, split, rotate and redact PDFs.", tags: ["files"], custody: "local", keywords: "document highlight blackout metadata combine pages merge split redact rotate pdf" },
    { slug: "metadata-cleaner", name: "Metadata Cleaner", desc: "Inspect and strip EXIF and GPS from photos.", tags: ["files", "visual"], custody: "local", keywords: "exif iptc xmp jpeg png webp photo privacy strip gps image" },
    { slug: "bridge-days", name: "Bridge Days", desc: "Long weekends, bridge days and school holidays.", tags: ["planning"], custody: "local", keywords: "vacation holiday fenstertag brueckentag pto leave calendar austria germany switzerland school holidays long weekend" },
    { slug: "room-planner", name: "Room Planner", desc: "Floor plans and furniture to scale.", tags: ["planning", "visual"], custody: "local", keywords: "architecture interior layout blueprint house walls doors windows furniture floor plan" },
    { slug: "route-sheet", name: "Route Sheet", desc: "Printable route sheet from GPX or map link.", tags: ["planning", "files"], custody: "fetch", keywords: "gpx tcx kml kmz geojson map navigation directions hike bike pdf printable turns" },
    { slug: "bingo-cards", name: "Bingo Cards", desc: "Printable bingo cards from your words.", tags: ["files"], custody: "local", keywords: "pdf game generator printable sheet qr words" },

    { slug: "draw-svg", name: "Pixel Art Editor", desc: "Grid pixel art exported as SVG.", tags: ["visual"], custody: "local", keywords: "sprite grid canvas vector image drawing svg pixel art gameboy nes" },
    { slug: "portrait", name: "Portrait", desc: "Face photo to 1-bit monochrome SVG.", tags: ["visual"], custody: "local", keywords: "dither threshold stencil monochrome otsu sauvola xdog png svg face photo" },
    { slug: "overprint", name: "Overprint", desc: "Mix overlapping ink or light shapes.", tags: ["visual"], custody: "local", keywords: "color colour ink light multiply screen cmyk rgb svg shapes" },
    { slug: "fourier-atelier", name: "Fourier Drawing", desc: "Draw an SVG with rotating circles.", tags: ["visual", "math"], custody: "local", keywords: "epicycles fft animation curve path vector circles svg" },

    { slug: "chiptune-tracker", name: "Chiptune Tracker", desc: "NES sound chip tracker to WAV.", tags: ["sound"], custody: "local", keywords: "audio 8bit synth pattern sequencer 2a03 sound nes wav music" },
    { slug: "fourier-bench", name: "Sound Spectrum", desc: "Spectrogram, partials and sine resynthesis.", tags: ["sound", "math"], custody: "local", keywords: "fft spectrogram audio frequency harmonics wave fourier sine wav microphone" },
    { slug: "morse-key", name: "Morse Key", desc: "Key and decode Morse on the space bar.", tags: ["sound"], custody: "local", keywords: "telegraph dit dah audio rhythm decoder spacebar" },
    { slug: "morse-bench", name: "Morse Speed Test", desc: "Timed Morse sending test.", tags: ["sound"], custody: "local", keywords: "wpm typing practice telegraph dit dah speed" },

    { slug: "star-chart", name: "Star Chart", desc: "Sky map for any place and time.", tags: ["astronomy"], custody: "fetch", keywords: "astronomy constellations planets moon stars night sky horizon" },
    { slug: "eclipse-countdown", name: "Eclipse Countdown", desc: "Countdown to your next solar eclipse.", tags: ["astronomy"], custody: "fetch", keywords: "sun moon timer phases astronomy solar eclipse horizon totality" },
    { slug: "eclipse-recon", name: "Eclipse Planner", desc: "Scout spots for a total solar eclipse.", tags: ["astronomy"], custody: "fetch", wip: true, keywords: "sun moon totality map weather terrain shadow solar eclipse besselian" },

    { slug: "network-inspector", name: "Network Inspector", desc: "What your browser reveals to websites.", tags: ["math"], custody: "fetch", keywords: "ip headers fingerprint webrtc dns privacy connection browser ports lan web" },
    { slug: "random-numbers", name: "Random Numbers", desc: "Seeded draws from 11 distributions.", tags: ["math"], custody: "local", keywords: "rng statistics normal uniform poisson seed csv json distributions histogram" },
    { slug: "neuron-bench", name: "Neural Network", desc: "Build and train a small network.", tags: ["math"], custody: "local", keywords: "mlp machine learning ai perceptron xor training csv neuron" },
    { slug: "expression-problem", name: "Expression Problem", desc: "Objects vs functions on the same code.", tags: ["math"], custody: "local", keywords: "oop fp python dispatch programming architecture objects functions" },
    { slug: "abecedarian", name: "Abecedarian Distance", desc: "Alphabet swaps to sort a word.", tags: ["math"], custody: "local", keywords: "words language cayley permutation sorting letters alphabet dictionaries" },
    { slug: "odometer", name: "Odometer", desc: "Count in bases 2 to 16.", tags: ["math"], custody: "local", keywords: "binary hex octal decimal radix counter numbers base reels" }
  ];

  var TOOL_MAP = {};
  TOOLS.forEach(function (t) {
    t.primaryTag = t.tags[0];
    TOOL_MAP[t.slug] = t;
    var tagLabels = t.tags.map(function (id) { return TAGS[id] ? TAGS[id].label : id; }).join(" ");
    t._haystack = (t.name + " " + t.desc + " " + t.slug + " " + t.tags.join(" ") + " " + tagLabels + " " + t.custody + " " + t.keywords).toLowerCase();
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

  function esc(str) {
    return String(str)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  function countForTag(tagId) {
    if (tagId === "all") return TOOLS.length;
    var n = 0;
    for (var i = 0; i < TOOLS.length; i++) {
      if (TOOLS[i].tags.indexOf(tagId) !== -1) n++;
    }
    return n;
  }

  function init() {
    var pinnedStrip = document.getElementById("pinnedStrip");
    var pegRail = document.getElementById("pegRail");
    var tagTabsEl = document.getElementById("tagTabs");
    var wallEl = document.getElementById("toolWall");
    var searchInput = document.getElementById("searchInput");
    var searchClear = document.getElementById("searchClear");

    var activeTag = "all";
    var query = "";
    var swallowSlash = false;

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
      renderWall();
    }

    function renderTagTabs() {
      if (!tagTabsEl) return;
      tagTabsEl.innerHTML = TAG_ORDER.map(function (id) {
        var tag = TAGS[id];
        var on = activeTag === id;
        var mark = id === "all"
          ? ""
          : '<span class="tag-btn__mark" aria-hidden="true"></span>';
        return (
          '<button class="tag-btn" type="button" role="tab" aria-selected="' + (on ? "true" : "false") + '" data-tag-tab="' + esc(id) + '" style="--tag-color:' + tag.colorVar + '">' +
            mark +
            '<span class="tag-btn__label">' + esc(tag.label) + '</span>' +
            '<span class="tag-btn__count">' + countForTag(id) + '</span>' +
          '</button>'
        );
      }).join("");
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
          var accent = TAGS[t.primaryTag].colorVar;
          return (
            '<div class="peg-chip" style="--plate-accent:' + accent + '">' +
              '<a class="peg-chip__link" href="' + esc(t.slug) + '/">' +
                '<span class="peg-chip__icon" aria-hidden="true">' + ICONS[t.slug] + '</span>' +
                '<span>' + esc(t.name) + '</span>' +
              '</a>' +
              '<button class="peg-chip__unpin" type="button" data-pin="' + esc(t.slug) + '" aria-label="Unpin ' + esc(t.name) + '">' +
                '<svg width="12" height="12" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" aria-hidden="true"><path d="M4 4l8 8M12 4l-8 8"/></svg>' +
              '</button>' +
            '</div>'
          );
        }).join("");
      }
    }

    function matchesQuery(tool, terms) {
      for (var i = 0; i < terms.length; i++) {
        if (tool._haystack.indexOf(terms[i]) === -1) return false;
      }
      return true;
    }

    function plateHTML(t, pinnedSet) {
      var accent = TAGS[t.primaryTag].colorVar;
      var topicLabel = TAGS[t.primaryTag].label;
      var isPinned = !!pinnedSet[t.slug];
      return (
        '<article class="tool-plate" style="--plate-accent:' + accent + '">' +
          '<div class="tool-plate__top">' +
            '<span class="tool-plate__icon" aria-hidden="true">' + ICONS[t.slug] + '</span>' +
            '<a class="tool-plate__link" href="' + esc(t.slug) + '/">' +
              '<h2 class="tool-plate__name">' + esc(t.name) + '</h2>' +
            '</a>' +
            '<button class="pin' + (isPinned ? " is-on" : "") + '" type="button" data-pin="' + esc(t.slug) + '" aria-pressed="' + (isPinned ? "true" : "false") + '" aria-label="' + (isPinned ? "Unpin " : "Pin ") + esc(t.name) + '">' +
              '<span class="pin-head" aria-hidden="true"></span>' +
            '</button>' +
          '</div>' +
          '<p class="tool-plate__desc">' + esc(t.desc) + '</p>' +
          '<div class="tool-plate__foot">' +
            '<span class="tool-plate__topic">' +
              '<span class="tool-plate__swatch" aria-hidden="true"></span>' +
              esc(topicLabel) +
            '</span>' +
            '<span class="tool-plate__meta">' +
              (t.wip ? '<span class="wip-tag">wip</span>' : '') +
              '<span class="tool-plate__custody" data-custody="' + esc(t.custody) + '">' + esc(t.custody) + '</span>' +
            '</span>' +
          '</div>' +
        '</article>'
      );
    }

    function renderWall() {
      renderTagTabs();

      var pinnedSet = {};
      getPinned().forEach(function (slug) { pinnedSet[slug] = true; });

      var raw = query.trim().toLowerCase();
      var terms = raw ? raw.split(/\s+/).filter(Boolean) : [];
      if (searchClear) searchClear.hidden = !raw;

      var visible = TOOLS.filter(function (t) {
        if (activeTag !== "all" && t.tags.indexOf(activeTag) === -1) return false;
        return terms.length ? matchesQuery(t, terms) : true;
      });

      if (!visible.length) {
        var allMatches = terms.length ? TOOLS.filter(function (t) { return matchesQuery(t, terms); }).length : 0;
        if (activeTag !== "all" && allMatches > 0) {
          wallEl.innerHTML =
            '<div class="wall-empty">' +
              '<span>No match in ' + esc(TAGS[activeTag].label) + '.</span>' +
              '<button class="btn-ghost preset" type="button" id="showAllMatchesBtn">Show ' + allMatches + ' across all</button>' +
            '</div>';
        } else {
          wallEl.innerHTML = '<div class="wall-empty"><span>No match.</span></div>';
        }
        return;
      }

      wallEl.innerHTML =
        '<div class="plate-grid">' +
          visible.map(function (t) { return plateHTML(t, pinnedSet); }).join("") +
        '</div>';
    }

    function setTag(id) {
      if (!TAGS[id]) return;
      activeTag = id;
      renderWall();
    }

    if (tagTabsEl) {
      tagTabsEl.addEventListener("click", function (e) {
        var btn = e.target.closest && e.target.closest("[data-tag-tab]");
        if (btn) setTag(btn.getAttribute("data-tag-tab"));
      });
    }

    if (searchInput) {
      searchInput.addEventListener("beforeinput", function (e) {
        if (swallowSlash && e.data === "/") {
          e.preventDefault();
          swallowSlash = false;
        }
      });
      searchInput.addEventListener("input", function () {
        if (swallowSlash && searchInput.value.indexOf("/") === 0) {
          searchInput.value = searchInput.value.slice(1);
        }
        swallowSlash = false;
        query = searchInput.value;
        renderWall();
      });
      searchInput.addEventListener("keydown", function (e) {
        if (e.key === "Escape") {
          e.preventDefault();
          if (searchInput.value) {
            searchInput.value = "";
            query = "";
            renderWall();
          }
          searchInput.blur();
        } else if (e.key === "Enter" && query.trim()) {
          var firstLink = wallEl.querySelector(".tool-plate__link");
          if (firstLink) {
            e.preventDefault();
            window.location.href = firstLink.getAttribute("href");
          }
        }
      });
    }

    if (searchClear) {
      searchClear.addEventListener("click", function () {
        if (searchInput) {
          searchInput.value = "";
          query = "";
          renderWall();
          searchInput.focus();
        }
      });
    }

    document.addEventListener("click", function (e) {
      var pinBtn = e.target.closest && e.target.closest("[data-pin]");
      if (pinBtn) {
        e.preventDefault();
        e.stopPropagation();
        togglePin(pinBtn.getAttribute("data-pin"));
        return;
      }
      if (e.target && e.target.id === "showAllMatchesBtn") {
        setTag("all");
      }
    });

    document.addEventListener("keydown", function (e) {
      var isModK = (e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k";
      if (isModK && searchInput) {
        e.preventDefault();
        searchInput.focus();
        searchInput.select();
        return;
      }

      var tag = (document.activeElement && document.activeElement.tagName) || "";
      if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") return;

      if (e.key === "/" && !e.metaKey && !e.ctrlKey && !e.altKey && searchInput) {
        e.preventDefault();
        swallowSlash = true;
        setTimeout(function () { swallowSlash = false; }, 100);
        searchInput.focus();
        searchInput.select();
      } else if (!e.metaKey && !e.ctrlKey && !e.altKey) {
        var idx = parseInt(e.key, 10);
        if (idx >= 0 && idx < TAG_ORDER.length && String(idx) === e.key) {
          setTag(TAG_ORDER[idx]);
        }
      }
    });

    window.addEventListener("storage", function (e) {
      if (e.key === PIN_KEY) {
        renderPinned();
        renderWall();
      }
    });

    renderPinned();
    renderWall();
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", init);
  } else {
    init();
  }
})();
