/* Felix' Workshop — Privacy-first anonymous visit & tool-use counter.
   Sends ONLY { page, type: "visit" | "use" } to /api/hit.
   No cookies, no storage IDs, no fingerprinting, no IP/referrer/input payload. */
(function () {
  "use strict";

  var PAGES = {
    "index": 1,
    "abecedarian": 1,
    "bingo-cards": 1,
    "bridge-days": 1,
    "chiptune-tracker": 1,
    "draw-svg": 1,
    "eclipse-countdown": 1,
    "eclipse-recon": 1,
    "expression-problem": 1,
    "fourier-atelier": 1,
    "fourier-bench": 1,
    "metadata-cleaner": 1,
    "morse-bench": 1,
    "morse-key": 1,
    "network-inspector": 1,
    "neuron-bench": 1,
    "odometer": 1,
    "overprint": 1,
    "pdf-toolkit": 1,
    "portrait": 1,
    "random-numbers": 1,
    "room-planner": 1,
    "route-sheet": 1,
    "star-chart": 1
  };

  var BOT_RE = /bot|crawler|spider|slurp|bingpreview|duckduckbot|yandex|baidu|facebookexternalhit|twitterbot|whatsapp|telegrambot|curl\/|wget\//i;

  function resolveEndpoint() {
    if (typeof window.WORKSHOP_STATS_URL === "string") {
      return window.WORKSHOP_STATS_URL;
    }
    var meta = document.querySelector('meta[name="workshop-stats"]');
    if (meta && meta.getAttribute("content")) {
      return meta.getAttribute("content");
    }
    return "/api/hit";
  }

  function detectPage() {
    var script = document.currentScript;
    var explicit = script && script.getAttribute("data-page");
    if (explicit && PAGES[explicit]) return explicit;

    var path = (window.location.pathname || "/").replace(/\/index\.html$/i, "/");
    var segs = path.split("/").filter(Boolean);
    if (segs.length === 0) return "index";
    var last = segs[segs.length - 1];
    return PAGES[last] ? last : null;
  }

  var page = detectPage();
  var endpoint = resolveEndpoint();
  var visitSent = false;
  var useSent = false;

  function canSend() {
    if (!page || !endpoint) return false;
    if (window.location.protocol !== "http:" && window.location.protocol !== "https:") return false;
    if (BOT_RE.test(navigator.userAgent || "")) return false;
    return true;
  }

  function send(type) {
    if (!canSend()) return;
    var payload = JSON.stringify({ page: page, type: type });
    try {
      if (navigator.sendBeacon) {
        navigator.sendBeacon(endpoint, new Blob([payload], { type: "text/plain" }));
        return;
      }
    } catch (e) {}
    try {
      fetch(endpoint, {
        method: "POST",
        headers: { "Content-Type": "text/plain" },
        body: payload,
        keepalive: true,
        credentials: "omit"
      }).catch(function () {});
    } catch (e) {}
  }

  function recordVisit() {
    if (visitSent) return;
    visitSent = true;
    send("visit");
  }

  function recordUse() {
    if (useSent || !page || page === "index") return;
    useSent = true;
    send("use");
  }

  window.workshopTrack = {
    page: page,
    visit: recordVisit,
    use: recordUse
  };

  function inChrome(el) {
    if (!el || !el.closest) return false;
    return !!el.closest("header, .masthead, .lamp-switch, [data-pin], [data-share], .back-link");
  }

  function isTypingTarget(el) {
    if (!el) return false;
    var tag = el.tagName || "";
    return tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT" || el.isContentEditable;
  }

  function bindUseHooks() {
    if (!page || page === "index") return;

    function onClick(sel) {
      document.addEventListener("click", function (e) {
        if (useSent || inChrome(e.target)) return;
        if (e.target && e.target.closest && e.target.closest(sel)) recordUse();
      }, true);
    }

    function onEvent(evt, sel, check) {
      document.addEventListener(evt, function (e) {
        if (useSent || inChrome(e.target)) return;
        var hit = e.target && e.target.closest && e.target.closest(sel);
        if (!hit) return;
        if (check && !check(e, hit)) return;
        recordUse();
      }, true);
    }

    function hasFiles(e, el) {
      if (e.type === "drop") {
        return !!(e.dataTransfer && e.dataTransfer.files && e.dataTransfer.files.length);
      }
      return !!(el && el.files && el.files.length);
    }

    switch (page) {
      case "abecedarian":
        onEvent("input", "#word");
        onClick("#tableBtn, #result button, .corpus button, [data-word]");
        break;
      case "bingo-cards":
        onEvent("input", "#items");
        onEvent("change", "#markFile", hasFiles);
        onClick("#build, #example, #newSeed, #copyList, #maxOut");
        break;
      case "bridge-days":
        onEvent("change", "#country, #region, #year, #optStateHolidays, #optEves");
        onClick("[data-year-preset], [data-filter], [data-toggle-opp], #exportIcsBtn");
        break;
      case "chiptune-tracker":
        onClick("#play, #instTry, #patNew, #patClone, #orderAdd, #export, #grid");
        onEvent("keydown", "#grid");
        break;
      case "draw-svg":
        onEvent("pointerdown", "canvas, .stage");
        onClick("#export, #resize, [data-w]");
        break;
      case "eclipse-countdown":
        onEvent("submit", "#whereForm");
        onClick("#here, #play, #hzGo, #choose button, #alts button");
        break;
      case "eclipse-recon":
        onClick("#sweep-btn, #play, #suit-btn, #ecl-add, #map");
        onEvent("change", "#eclipse-select");
        onEvent("input", "#search");
        break;
      case "expression-problem":
        onClick("[data-group], #addVariant, #addOperation, #traceNext, #traceBack, #tracePlay");
        onEvent("input", "#board");
        break;
      case "fourier-atelier":
        onEvent("change", "#file", hasFiles);
        onEvent("drop", "#drop, .dropzone", hasFiles);
        onEvent("input", "#circles, #speed");
        onEvent("change", "#samples");
        onClick("#savePng, #saveSvg, #copyCsv, #copyCode, [data-preset], [data-sample]");
        break;
      case "fourier-bench":
        onEvent("change", "#file", hasFiles);
        onEvent("drop", ".dropzone", hasFiles);
        onClick("#play, #rec, #make, #gram");
        onEvent("change", "#sig, #hear, #win, #size");
        break;
      case "metadata-cleaner":
        onEvent("change", "#file", hasFiles);
        onEvent("drop", "#drop, .dropzone", hasFiles);
        onClick("#dlOne, #dlAll");
        break;
      case "morse-bench":
        onClick("#go");
        onEvent("pointerdown", "#slab");
        document.addEventListener("keydown", function (e) {
          if (!useSent && e.code === "Space" && !isTypingTarget(document.activeElement) && !inChrome(document.activeElement)) {
            recordUse();
          }
        }, true);
        break;
      case "morse-key":
        onEvent("pointerdown", "#slab");
        onClick("#match, #copy");
        document.addEventListener("keydown", function (e) {
          if (!useSent && e.code === "Space" && !isTypingTarget(document.activeElement) && !inChrome(document.activeElement)) {
            recordUse();
          }
        }, true);
        break;
      case "network-inspector":
        onClick("#measure, #lookup, #webrtc, #ports, #scan, #copyReport");
        break;
      case "neuron-bench":
        onClick("#train, #step, #addLayer, #usePaste, [data-lesson]");
        onEvent("change", "#dataset");
        onEvent("change", "#file", hasFiles);
        break;
      case "odometer":
        onClick("#up, #down, #run, #slab");
        onEvent("input", "#base, #wheels, #jump");
        document.addEventListener("keydown", function (e) {
          if (!useSent && (e.code === "Space" || e.key === "ArrowUp" || e.key === "ArrowDown") && !isTypingTarget(document.activeElement) && !inChrome(document.activeElement)) {
            recordUse();
          }
        }, true);
        break;
      case "overprint":
        onEvent("pointerdown", ".stage, .sheet, svg");
        onClick("[data-add], #export, #setSheet, [data-w]");
        onEvent("input", "#shapeColor, #shapeSize, #shapeTurn");
        break;
      case "pdf-toolkit":
        onEvent("change", "#file", hasFiles);
        onEvent("drop", "#drop, .dropzone", hasFiles);
        break;
      case "portrait":
        onEvent("change", "#file", hasFiles);
        onEvent("drop", "#drop, .dropzone", hasFiles);
        onClick("#savePng, #saveSvg");
        break;
      case "random-numbers":
        onClick("#draw, #newSeed, #copy, #csv, #json");
        onEvent("change", "#dist");
        break;
      case "room-planner":
        onEvent("pointerdown", "canvas, svg");
        onEvent("change", "#file", hasFiles);
        onClick("[data-use], [data-item], [data-piece], #save, #exportPng, #exportSvg");
        break;
      case "route-sheet":
        onEvent("change", "#file", hasFiles);
        onEvent("drop", ".dropzone", hasFiles);
        onEvent("input", "#pasted");
        onClick("#read, #example, #download, #copyCues");
        break;
      case "star-chart":
        onEvent("pointerdown", "#sky");
        onEvent("wheel", "#sky");
        onClick("#here, #play, #zoomIn, #zoomOut");
        onEvent("change", "#when");
        onEvent("input", "#place, #find");
        break;
    }
  }

  function start() {
    if (document.prerendering) {
      document.addEventListener("prerenderingchange", function () {
        recordVisit();
      }, { once: true });
    } else {
      recordVisit();
    }
    bindUseHooks();
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", start);
  } else {
    start();
  }
})();
