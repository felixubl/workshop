/* Bridge Days — UI state, strict 1-day bridge & long-weekend list,
   12-month calendar, reference sheets, and .ics export. */
(function () {
  "use strict";

  var BD = window.BridgeDays;
  if (!BD) return;

  var STORAGE_KEY = "workshop-bridge-days";
  var MONTHS_LONG = [
    "January", "February", "March", "April", "May", "June",
    "July", "August", "September", "October", "November", "December"
  ];
  var MONTHS_SHORT = [
    "Jan", "Feb", "Mar", "Apr", "May", "Jun",
    "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"
  ];
  var DOW_SHORT = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
  var DOW_CAL = ["Mo", "Tu", "We", "Th", "Fr", "Sa", "Su"];

  var now = new Date();
  var defaultYear = now.getMonth() >= 10 ? now.getFullYear() + 1 : now.getFullYear();

  var state = {
    country: "AT",
    region: "AT-9",
    year: defaultYear,
    includeStateHolidays: false,
    includeEves: false,
    filter: "all",
    selected: {}
  };

  var countrySelect = document.getElementById("country");
  var regionSelect = document.getElementById("region");
  var regionLabel = document.getElementById("regionLabel");
  var yearInput = document.getElementById("year");
  var yearPresets = Array.prototype.slice.call(document.querySelectorAll("[data-year-preset]"));
  var optStateHolidays = document.getElementById("optStateHolidays");
  var stateHolidaysWrap = document.getElementById("stateHolidaysWrap");
  var optEves = document.getElementById("optEves");

  var clearPlanBtn = document.getElementById("clearPlanBtn");
  var exportIcsBtn = document.getElementById("exportIcsBtn");

  var oppList = document.getElementById("oppList");
  var filterBtns = Array.prototype.slice.call(document.querySelectorAll("[data-filter]"));

  var legendSchoolItem = document.getElementById("legendSchoolItem");
  var yearGrid = document.getElementById("yearGrid");
  var holidaySheetMeta = document.getElementById("holidaySheetMeta");
  var holidayTableBody = document.getElementById("holidayTableBody");
  var schoolSheetWrap = document.getElementById("schoolSheetWrap");
  var schoolSheetMeta = document.getElementById("schoolSheetMeta");
  var schoolTableBody = document.getElementById("schoolTableBody");
  var schoolSheetNote = document.getElementById("schoolSheetNote");
  var schoolMissingNote = document.getElementById("schoolMissingNote");

  var lastOpportunities = [];

  function esc(str) {
    return String(str)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  function formatShortDate(ms) {
    var p = BD.partsOf(ms);
    return DOW_SHORT[p.dow] + " " + p.d + " " + MONTHS_SHORT[p.m - 1];
  }

  function formatRange(startMs, endMs) {
    var a = BD.partsOf(startMs);
    var b = BD.partsOf(endMs);
    if (a.y === b.y && a.m === b.m) {
      return DOW_SHORT[a.dow] + " " + a.d + " – " + DOW_SHORT[b.dow] + " " + b.d + " " + MONTHS_SHORT[b.m - 1];
    }
    if (a.y === b.y) {
      return DOW_SHORT[a.dow] + " " + a.d + " " + MONTHS_SHORT[a.m - 1] + " – " + DOW_SHORT[b.dow] + " " + b.d + " " + MONTHS_SHORT[b.m - 1];
    }
    return DOW_SHORT[a.dow] + " " + a.d + " " + MONTHS_SHORT[a.m - 1] + " " + a.y + " – " + DOW_SHORT[b.dow] + " " + b.d + " " + MONTHS_SHORT[b.m - 1] + " " + b.y;
  }

  function formatCompactRange(startMs, endMs) {
    var a = BD.partsOf(startMs);
    var b = BD.partsOf(endMs);
    if (a.y === b.y && a.m === b.m) {
      return a.d + "–" + b.d + " " + MONTHS_SHORT[b.m - 1];
    }
    return a.d + " " + MONTHS_SHORT[a.m - 1] + " – " + b.d + " " + MONTHS_SHORT[b.m - 1];
  }

  function planBucketKey() {
    return [
      state.country,
      state.region,
      state.year,
      state.includeStateHolidays ? 1 : 0,
      state.includeEves ? 1 : 0
    ].join("|");
  }

  function getSelectedIds() {
    var key = planBucketKey();
    if (!Array.isArray(state.selected[key])) {
      state.selected[key] = [];
    }
    return state.selected[key];
  }

  function saveState() {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify({
        country: state.country,
        region: state.region,
        year: state.year,
        includeStateHolidays: state.includeStateHolidays,
        includeEves: state.includeEves,
        filter: state.filter,
        selected: state.selected
      }));
    } catch (e) {}
  }

  function loadState() {
    try {
      var saved = JSON.parse(localStorage.getItem(STORAGE_KEY));
      if (saved && typeof saved === "object") {
        if (BD.COUNTRIES[saved.country]) state.country = saved.country;
        state.region = BD.resolveRegion(state.country, saved.region);
        if (typeof saved.year === "number" && saved.year >= 2020 && saved.year <= 2040) {
          state.year = saved.year;
        }
        state.includeStateHolidays = !!saved.includeStateHolidays;
        state.includeEves = !!saved.includeEves;
        if (saved.filter === "all" || saved.filter === "bridge" || saved.filter === "long-weekend") {
          state.filter = saved.filter;
        }
        if (saved.selected && typeof saved.selected === "object") {
          state.selected = saved.selected;
        }
      }
    } catch (e) {}

    try {
      var params = new URLSearchParams(window.location.search);
      var qc = params.get("country");
      if (qc && BD.COUNTRIES[qc]) {
        state.country = qc;
        state.region = BD.resolveRegion(qc, params.get("region"));
      } else if (params.get("region")) {
        state.region = BD.resolveRegion(state.country, params.get("region"));
      }
      var qy = parseInt(params.get("year"), 10);
      if (qy >= 2020 && qy <= 2040) state.year = qy;
    } catch (e) {}
  }

  function syncUrl() {
    try {
      var url = new URL(window.location.href);
      url.searchParams.set("country", state.country);
      url.searchParams.set("region", state.region);
      url.searchParams.set("year", String(state.year));
      window.history.replaceState(null, "", url.pathname + url.search);
    } catch (e) {}
  }

  function populateCountries() {
    var codes = Object.keys(BD.COUNTRIES);
    countrySelect.innerHTML = codes.map(function (code) {
      var c = BD.COUNTRIES[code];
      return '<option value="' + esc(c.code) + '">' + esc(c.name) + '</option>';
    }).join("");
    countrySelect.value = state.country;
  }

  function populateRegions() {
    var meta = BD.COUNTRIES[state.country] || BD.COUNTRIES.AT;
    state.region = BD.resolveRegion(state.country, state.region);
    if (regionLabel) {
      regionLabel.textContent = state.country === "CH" ? "Canton" : "State";
    }
    regionSelect.innerHTML = meta.regions.map(function (r) {
      return '<option value="' + esc(r.code) + '">' + esc(r.name) + '</option>';
    }).join("");
    regionSelect.value = state.region;
    regionSelect.dispatchEvent(new Event("change", { bubbles: true }));
  }

  function syncToolbarUI() {
    countrySelect.value = state.country;
    regionSelect.value = state.region;
    yearInput.value = String(state.year);

    var base = defaultYear;
    var presetYears = [base - 1, base, base + 1];
    yearPresets.forEach(function (btn, idx) {
      var yr = presetYears[idx];
      btn.setAttribute("data-year-preset", String(yr));
      btn.textContent = String(yr);
      btn.classList.toggle("is-active", state.year === yr);
    });

    var meta = BD.COUNTRIES[state.country];
    stateHolidaysWrap.hidden = !meta.hasStateHolidays;
    optStateHolidays.checked = state.includeStateHolidays;
    optEves.checked = state.includeEves;

    filterBtns.forEach(function (btn) {
      btn.classList.toggle("is-active", btn.getAttribute("data-filter") === state.filter);
    });
  }

  function render() {
    syncToolbarUI();
    saveState();
    syncUrl();

    var opts = {
      includeStateHolidays: state.includeStateHolidays,
      includeEves: state.includeEves
    };

    var meta = BD.COUNTRIES[state.country];
    var regionObj = meta.regions.filter(function (r) { return r.code === state.region; })[0];
    var regionName = regionObj ? regionObj.name : state.region;

    var holidays = BD.getPublicHolidays(state.country, state.region, state.year, opts);
    var schoolPeriods = BD.getSchoolHolidays(state.country, state.region, state.year);
    var allOpps = BD.findOpportunities(state.country, state.region, state.year, opts);
    lastOpportunities = allOpps;

    // Prune stale selected IDs
    var validIds = Object.create(null);
    allOpps.forEach(function (o) { validIds[o.id] = true; });
    var selectedIds = getSelectedIds().filter(function (id) { return !!validIds[id]; });
    state.selected[planBucketKey()] = selectedIds;
    var selectedSet = Object.create(null);
    selectedIds.forEach(function (id) { selectedSet[id] = true; });
    var selectedOpps = allOpps.filter(function (o) { return !!selectedSet[o.id]; });

    var plannedLeaveMap = Object.create(null);
    var plannedSpanMap = Object.create(null);
    selectedOpps.forEach(function (opp) {
      opp.days.forEach(function (d) {
        if (!plannedSpanMap[d.iso]) plannedSpanMap[d.iso] = opp;
        if (d.type === "leave" && !plannedLeaveMap[d.iso]) plannedLeaveMap[d.iso] = opp;
      });
    });

    var hasPlan = selectedOpps.length > 0;
    clearPlanBtn.hidden = !hasPlan;
    clearPlanBtn.disabled = !hasPlan;
    exportIcsBtn.disabled = !hasPlan;

    var visible = allOpps.filter(function (o) {
      if (state.filter === "bridge") return o.kind === "bridge";
      if (state.filter === "long-weekend") return o.kind === "long-weekend";
      return true;
    });

    if (!visible.length) {
      oppList.innerHTML = '<div class="card opp-empty">None for this filter.</div>';
    } else {
      oppList.innerHTML = visible.map(function (opp) {
        var isSelected = !!selectedSet[opp.id];
        var isBridge = opp.kind === "bridge";
        var badgeLabel = isBridge
          ? "Take " + formatShortDate(opp.leaveDates[0].date)
          : "Long weekend";
        var holTitle = opp.holidays.map(function (h) { return h.localName; }).join(" + ");
        var holEn = opp.holidays.map(function (h) { return h.name; }).join(" + ");
        var holTip = holEn !== holTitle ? ' data-tip="' + esc(holEn) + '"' : "";

        var schoolBadge = (meta.hasSchoolHolidays && opp.schoolOverlaps.length)
          ? '<span class="tag tag--school">School · ' + esc(opp.schoolOverlaps.join(", ")) + '</span>'
          : "";

        var stripHtml = opp.days.map(function (d) {
          var cls = "day-pill day-pill--" + d.type;
          if (d.schoolHolidays && d.schoolHolidays.length) cls += " day-pill--school";
          var tipParts = [d.iso];
          if (d.holidayName) tipParts.push(d.holidayName);
          else if (d.type === "leave") tipParts.push("Bridge day");
          else tipParts.push("Weekend");
          if (d.schoolHolidays && d.schoolHolidays.length) {
            tipParts.push(d.schoolHolidays.join(", "));
          }
          return (
            '<span class="' + cls + '" data-tip="' + esc(tipParts.join(" · ")) + '">' +
              '<span class="day-pill__dow">' + esc(DOW_SHORT[d.dow].slice(0, 2)) + '</span>' +
              '<span class="day-pill__num">' + d.d + '</span>' +
            '</span>'
          );
        }).join("");

        return (
          '<article class="opp-card' + (isSelected ? " is-selected" : "") + '">' +
            '<div class="opp-head">' +
              '<div>' +
                '<h3 class="opp-dates">' + esc(formatRange(opp.start, opp.end)) + '</h3>' +
                '<p class="opp-holidays"' + holTip + '>' + esc(holTitle) + '</p>' +
              '</div>' +
              '<span class="tag' + (isBridge ? " tag--highlight" : "") + '">' + esc(badgeLabel) + '</span>' +
            '</div>' +
            '<div class="day-strip">' + stripHtml + '</div>' +
            '<div class="opp-foot">' +
              '<div class="opp-badges">' + schoolBadge + '</div>' +
              '<button class="btn-ghost opp-select-btn' + (isSelected ? " is-selected" : "") + '" type="button" data-toggle-opp="' + esc(opp.id) + '">' +
                (isSelected ? "Planned" : "+ Plan") +
              '</button>' +
            '</div>' +
          '</article>'
        );
      }).join("");
    }

    renderYearCalendar(holidays, schoolPeriods, plannedLeaveMap, plannedSpanMap, meta.hasSchoolHolidays);
    renderReferenceSheets(holidays, schoolPeriods, meta, regionName);
  }

  function renderYearCalendar(holidays, schoolPeriods, plannedLeaveMap, plannedSpanMap, hasSchool) {
    legendSchoolItem.hidden = !hasSchool;

    var holMap = Object.create(null);
    holidays.forEach(function (h) { holMap[h.iso] = h; });

    var monthsHtml = "";
    for (var m = 1; m <= 12; m++) {
      var firstMs = BD.utcDate(state.year, m, 1);
      var firstDowMon = (BD.partsOf(firstMs).dow + 6) % 7;
      var daysInMonth = Math.round((BD.utcDate(state.year, m + 1, 1) - firstMs) / BD.DAY_MS);

      var cells = DOW_CAL.map(function (lbl) {
        return '<span class="cal-dow">' + lbl + '</span>';
      }).join("");

      for (var blank = 0; blank < firstDowMon; blank++) {
        cells += '<span class="cal-blank" aria-hidden="true"></span>';
      }

      for (var d = 1; d <= daysInMonth; d++) {
        var ms = BD.utcDate(state.year, m, d);
        var iso = BD.isoOf(ms);
        var dow = BD.partsOf(ms).dow;
        var isWeekend = dow === 0 || dow === 6;
        var hol = holMap[iso];
        var leaveOpp = plannedLeaveMap[iso];
        var spanOpp = plannedSpanMap[iso];

        var schools = [];
        if (hasSchool) {
          for (var si = 0; si < schoolPeriods.length; si++) {
            if (ms >= schoolPeriods[si].start && ms <= schoolPeriods[si].end) {
              if (schools.indexOf(schoolPeriods[si].name) === -1) {
                schools.push(schoolPeriods[si].name);
              }
            }
          }
        }

        var cls = "cal-day";
        if (leaveOpp) cls += " cal-day--leave";
        else if (hol) cls += " cal-day--holiday";
        else if (spanOpp) cls += " cal-day--planned-span";
        else if (isWeekend) cls += " cal-day--weekend";
        if (schools.length) cls += " cal-day--school";

        var tips = [];
        if (hol) tips.push(hol.localName);
        if (leaveOpp) tips.push("Bridge day");
        if (schools.length) tips.push(schools.join(", "));
        var tipAttr = tips.length ? ' data-tip="' + esc(iso + " · " + tips.join(" · ")) + '"' : "";

        cells += '<span class="' + cls + '"' + tipAttr + '>' + d + '</span>';
      }

      monthsHtml += (
        '<div class="month-card">' +
          '<h3 class="month-name">' + MONTHS_LONG[m - 1] + ' ' + state.year + '</h3>' +
          '<div class="month-grid">' + cells + '</div>' +
        '</div>'
      );
    }

    yearGrid.innerHTML = monthsHtml;
  }

  function renderReferenceSheets(holidays, schoolPeriods, meta, regionName) {
    holidaySheetMeta.textContent = regionName + " · " + state.year;

    holidayTableBody.innerHTML = holidays.map(function (h) {
      var p = BD.partsOf(h.date);
      var isWknd = p.dow === 0 || p.dow === 6;
      var notes = [isWknd ? "weekend" : "weekday"];
      if (h.kind === "state") notes.push("state");
      if (h.kind === "eve") notes.push("eve");
      return (
        '<tr>' +
          '<td>' + esc(h.iso) + '</td>' +
          '<td>' + esc(DOW_SHORT[p.dow]) + '</td>' +
          '<td>' + esc(h.localName) +
            (h.name !== h.localName ? '<span class="hol-en">' + esc(h.name) + '</span>' : '') +
          '</td>' +
          '<td><span class="' + (isWknd ? "sheet-badge--muted" : "sheet-badge") + '">' + esc(notes.join(", ")) + '</span></td>' +
        '</tr>'
      );
    }).join("");

    if (!meta.hasSchoolHolidays) {
      schoolSheetWrap.hidden = true;
      schoolMissingNote.hidden = false;
      return;
    }

    schoolSheetWrap.hidden = false;
    schoolMissingNote.hidden = true;
    var hasProjected = schoolPeriods.some(function (sp) { return !sp.verified; });
    schoolSheetMeta.textContent = regionName + " · " + state.year;

    schoolTableBody.innerHTML = schoolPeriods.map(function (sp) {
      return (
        '<tr>' +
          '<td>' + esc(sp.name) + '<span class="hol-en">' + esc(sp.englishName) + '</span></td>' +
          '<td>' + esc(formatCompactRange(sp.start, sp.end)) + '</td>' +
        '</tr>'
      );
    }).join("");

    schoolSheetNote.textContent = hasProjected
      ? "Projected (Schulzeitgesetz) · excludes schulautonome Tage."
      : "BMBWF dates · excludes schulautonome Tage.";
  }

  function downloadIcs() {
    var selectedIds = getSelectedIds();
    if (!selectedIds.length) return;
    var selectedSet = Object.create(null);
    selectedIds.forEach(function (id) { selectedSet[id] = true; });
    var selectedOpps = lastOpportunities.filter(function (o) { return !!selectedSet[o.id]; });
    if (!selectedOpps.length) return;

    var meta = BD.COUNTRIES[state.country];
    var regionObj = meta.regions.filter(function (r) { return r.code === state.region; })[0];
    var ics = BD.buildIcs(selectedOpps, {
      country: state.country,
      region: state.region,
      regionName: regionObj ? regionObj.name : state.region
    });

    var blob = new Blob([ics], { type: "text/calendar;charset=utf-8" });
    var url = URL.createObjectURL(blob);
    var a = document.createElement("a");
    a.href = url;
    a.download = "bridge-days-" + state.region.toLowerCase() + "-" + state.year + ".ics";
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    setTimeout(function () { URL.revokeObjectURL(url); }, 1000);
  }

  /* ── Events ────────────────────────────────────────────────────────────── */
  countrySelect.addEventListener("change", function () {
    state.country = BD.COUNTRIES[countrySelect.value] ? countrySelect.value : "AT";
    state.region = BD.COUNTRIES[state.country].defaultRegion;
    populateRegions();
    render();
  });

  regionSelect.addEventListener("change", function () {
    var nextReg = BD.resolveRegion(state.country, regionSelect.value);
    if (nextReg !== state.region) {
      state.region = nextReg;
      render();
    }
  });

  function setYear(y) {
    var num = parseInt(y, 10);
    if (!isFinite(num)) return;
    num = Math.max(2020, Math.min(2040, num));
    if (num !== state.year) {
      state.year = num;
      render();
    } else {
      syncToolbarUI();
    }
  }

  yearInput.addEventListener("input", function () {
    var num = parseInt(yearInput.value, 10);
    if (num >= 2020 && num <= 2040) {
      state.year = num;
      render();
    }
  });
  yearInput.addEventListener("change", function () {
    setYear(yearInput.value);
  });

  yearPresets.forEach(function (btn) {
    btn.addEventListener("click", function () {
      setYear(btn.getAttribute("data-year-preset"));
    });
  });

  optStateHolidays.addEventListener("change", function () {
    state.includeStateHolidays = optStateHolidays.checked;
    render();
  });

  optEves.addEventListener("change", function () {
    state.includeEves = optEves.checked;
    render();
  });

  filterBtns.forEach(function (btn) {
    btn.addEventListener("click", function () {
      state.filter = btn.getAttribute("data-filter");
      render();
    });
  });

  oppList.addEventListener("click", function (e) {
    var btn = e.target.closest && e.target.closest("[data-toggle-opp]");
    if (!btn) return;
    var id = btn.getAttribute("data-toggle-opp");
    var ids = getSelectedIds().slice();
    var at = ids.indexOf(id);
    if (at >= 0) ids.splice(at, 1);
    else ids.push(id);
    state.selected[planBucketKey()] = ids;
    render();
  });

  clearPlanBtn.addEventListener("click", function () {
    state.selected[planBucketKey()] = [];
    render();
  });

  exportIcsBtn.addEventListener("click", downloadIcs);

  /* ── Init synchronously before controls.js runs ────────────────────────── */
  loadState();
  populateCountries();
  populateRegions();
  render();
})();
