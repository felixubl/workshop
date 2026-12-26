/* Bridge Days — pure UTC date, public-holiday, Austrian school-holiday,
   and bridge-stretch computation engine. Works in browsers (window.BridgeDays)
   and Node (module.exports) with zero dependencies and zero network requests. */
(function (root, factory) {
  if (typeof module === "object" && module.exports) {
    module.exports = factory();
  } else {
    root.BridgeDays = factory();
  }
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  "use strict";

  var DAY_MS = 86400000;

  /** Return UTC midnight timestamp (ms) for calendar date (1-indexed month/day). */
  function utcDate(year, month, day) {
    return Date.UTC(year, month - 1, day);
  }

  /** Shift a UTC midnight timestamp by n calendar days. */
  function addDays(ms, n) {
    return ms + n * DAY_MS;
  }

  function pad2(n) {
    return n < 10 ? "0" + n : String(n);
  }

  /** Return { y, m, d, dow } (1-indexed m/d, dow 0=Sun..6=Sat) in UTC. */
  function partsOf(ms) {
    var dt = new Date(ms);
    return {
      y: dt.getUTCFullYear(),
      m: dt.getUTCMonth() + 1,
      d: dt.getUTCDate(),
      dow: dt.getUTCDay()
    };
  }

  /** Format a UTC midnight timestamp as YYYY-MM-DD. */
  function isoOf(ms) {
    var p = partsOf(ms);
    return p.y + "-" + pad2(p.m) + "-" + pad2(p.d);
  }

  /** Compute Gregorian Easter Sunday (UTC midnight) via Meeus/Jones/Butcher. */
  function easterSunday(year) {
    var a = year % 19;
    var b = Math.floor(year / 100);
    var c = year % 100;
    var d = Math.floor(b / 4);
    var e = b % 4;
    var f = Math.floor((b + 8) / 25);
    var g = Math.floor((b - f + 1) / 3);
    var h = (19 * a + b - d - g + 15) % 30;
    var i = Math.floor(c / 4);
    var k = c % 4;
    var l = (32 + 2 * e + 2 * i - h - k) % 7;
    var m = Math.floor((a + 11 * h + 22 * l) / 451);
    var month = Math.floor((h + l - 7 * m + 114) / 31);
    var day = ((h + l - 7 * m + 114) % 31) + 1;
    return utcDate(year, month, day);
  }

  var COUNTRIES = {
    AT: {
      code: "AT",
      name: "Austria",
      defaultRegion: "AT-9",
      hasSchoolHolidays: true,
      hasStateHolidays: true,
      regions: [
        { code: "AT-9", name: "Wien" },
        { code: "AT-3", name: "Niederösterreich" },
        { code: "AT-1", name: "Burgenland" },
        { code: "AT-4", name: "Oberösterreich" },
        { code: "AT-6", name: "Steiermark" },
        { code: "AT-2", name: "Kärnten" },
        { code: "AT-5", name: "Salzburg" },
        { code: "AT-7", name: "Tirol" },
        { code: "AT-8", name: "Vorarlberg" }
      ]
    },
    DE: {
      code: "DE",
      name: "Germany",
      defaultRegion: "DE-BY",
      hasSchoolHolidays: false,
      hasStateHolidays: false,
      regions: [
        { code: "DE-BW", name: "Baden-Württemberg" },
        { code: "DE-BY", name: "Bayern" },
        { code: "DE-BE", name: "Berlin" },
        { code: "DE-BB", name: "Brandenburg" },
        { code: "DE-HB", name: "Bremen" },
        { code: "DE-HH", name: "Hamburg" },
        { code: "DE-HE", name: "Hessen" },
        { code: "DE-MV", name: "Mecklenburg-Vorpommern" },
        { code: "DE-NI", name: "Niedersachsen" },
        { code: "DE-NW", name: "Nordrhein-Westfalen" },
        { code: "DE-RP", name: "Rheinland-Pfalz" },
        { code: "DE-SL", name: "Saarland" },
        { code: "DE-SN", name: "Sachsen" },
        { code: "DE-ST", name: "Sachsen-Anhalt" },
        { code: "DE-SH", name: "Schleswig-Holstein" },
        { code: "DE-TH", name: "Thüringen" }
      ]
    },
    CH: {
      code: "CH",
      name: "Switzerland",
      defaultRegion: "CH-ZH",
      hasSchoolHolidays: false,
      hasStateHolidays: false,
      regions: [
        { code: "CH-ZH", name: "Zürich" },
        { code: "CH-BE", name: "Bern" },
        { code: "CH-BS", name: "Basel-Stadt" },
        { code: "CH-GE", name: "Genève" },
        { code: "CH-LU", name: "Luzern" },
        { code: "CH-SG", name: "St. Gallen" },
        { code: "CH-TI", name: "Ticino" },
        { code: "CH-VD", name: "Vaud" },
        { code: "CH-ZG", name: "Zug" }
      ]
    }
  };

  function hasCode(list, code) {
    return list.indexOf(code) !== -1;
  }

  function resolveRegion(country, region) {
    var meta = COUNTRIES[country] || COUNTRIES.AT;
    if (region) {
      for (var i = 0; i < meta.regions.length; i++) {
        if (meta.regions[i].code === region) return region;
      }
    }
    return meta.defaultRegion;
  }

  /** Build deduplicated, sorted public holidays for country/region/year. */
  function getPublicHolidays(country, region, year, opts) {
    opts = opts || {};
    var c = COUNTRIES[country] ? country : "AT";
    var reg = resolveRegion(c, region);
    var includeState = !!opts.includeStateHolidays;
    var includeEves = !!opts.includeEves;
    var easter = easterSunday(year);
    var raw = [];

    function push(dateMs, localName, name, kind) {
      raw.push({
        date: dateMs,
        iso: isoOf(dateMs),
        localName: localName,
        name: name,
        kind: kind || "national"
      });
    }

    if (c === "AT") {
      push(utcDate(year, 1, 1), "Neujahr", "New Year's Day", "national");
      push(utcDate(year, 1, 6), "Heilige Drei Könige", "Epiphany", "national");
      push(addDays(easter, 1), "Ostermontag", "Easter Monday", "national");
      push(utcDate(year, 5, 1), "Staatsfeiertag", "Labour Day", "national");
      push(addDays(easter, 39), "Christi Himmelfahrt", "Ascension Day", "national");
      push(addDays(easter, 50), "Pfingstmontag", "Whit Monday", "national");
      push(addDays(easter, 60), "Fronleichnam", "Corpus Christi", "national");
      push(utcDate(year, 8, 15), "Mariä Himmelfahrt", "Assumption Day", "national");
      push(utcDate(year, 10, 26), "Nationalfeiertag", "National Day", "national");
      push(utcDate(year, 11, 1), "Allerheiligen", "All Saints' Day", "national");
      push(utcDate(year, 12, 8), "Mariä Empfängnis", "Immaculate Conception", "national");
      push(utcDate(year, 12, 25), "Christtag", "Christmas Day", "national");
      push(utcDate(year, 12, 26), "Stefanitag", "St. Stephen's Day", "national");

      if (includeState) {
        if (hasCode(["AT-2", "AT-6", "AT-7", "AT-8"], reg)) {
          push(utcDate(year, 3, 19), "Josef", "St. Joseph's Day", "state");
        }
        if (reg === "AT-4") {
          push(utcDate(year, 5, 4), "Florian", "St. Florian's Day", "state");
        }
        if (reg === "AT-5") {
          push(utcDate(year, 9, 24), "Rupert", "St. Rupert's Day", "state");
        }
        if (reg === "AT-2") {
          push(utcDate(year, 10, 10), "Tag der Volksabstimmung", "Carinthian Plebiscite Day", "state");
        }
        if (reg === "AT-1") {
          push(utcDate(year, 11, 11), "Martin", "St. Martin's Day", "state");
        }
        if (hasCode(["AT-3", "AT-9"], reg)) {
          push(utcDate(year, 11, 15), "Leopold", "St. Leopold's Day", "state");
        }
      }

      if (includeEves) {
        push(utcDate(year, 12, 24), "Heiliger Abend", "Christmas Eve", "eve");
        push(utcDate(year, 12, 31), "Silvester", "New Year's Eve", "eve");
      }
    } else if (c === "DE") {
      push(utcDate(year, 1, 1), "Neujahr", "New Year's Day", "national");
      if (hasCode(["DE-BW", "DE-BY", "DE-ST"], reg)) {
        push(utcDate(year, 1, 6), "Heilige Drei Könige", "Epiphany", "state");
      }
      if (hasCode(["DE-BE", "DE-MV"], reg)) {
        push(utcDate(year, 3, 8), "Internationaler Frauentag", "International Women's Day", "state");
      }
      push(addDays(easter, -2), "Karfreitag", "Good Friday", "national");
      push(addDays(easter, 1), "Ostermontag", "Easter Monday", "national");
      push(utcDate(year, 5, 1), "Tag der Arbeit", "Labour Day", "national");
      push(addDays(easter, 39), "Christi Himmelfahrt", "Ascension Day", "national");
      push(addDays(easter, 50), "Pfingstmontag", "Whit Monday", "national");
      if (hasCode(["DE-BW", "DE-BY", "DE-HE", "DE-NW", "DE-RP", "DE-SL"], reg)) {
        push(addDays(easter, 60), "Fronleichnam", "Corpus Christi", "state");
      }
      if (reg === "DE-SL") {
        push(utcDate(year, 8, 15), "Mariä Himmelfahrt", "Assumption Day", "state");
      } else if (reg === "DE-BY") {
        push(utcDate(year, 8, 15), "Mariä Himmelfahrt (regional)", "Assumption Day (parts of Bavaria)", "state");
      }
      if (reg === "DE-TH") {
        push(utcDate(year, 9, 20), "Weltkindertag", "World Children's Day", "state");
      }
      push(utcDate(year, 10, 3), "Tag der Deutschen Einheit", "German Unity Day", "national");
      if (hasCode(["DE-BB", "DE-HB", "DE-HH", "DE-MV", "DE-NI", "DE-SN", "DE-ST", "DE-SH", "DE-TH"], reg)) {
        push(utcDate(year, 10, 31), "Reformationstag", "Reformation Day", "state");
      }
      if (hasCode(["DE-BW", "DE-BY", "DE-NW", "DE-RP", "DE-SL"], reg)) {
        push(utcDate(year, 11, 1), "Allerheiligen", "All Saints' Day", "state");
      }
      if (reg === "DE-SN") {
        // Wednesday between Nov 16 and Nov 22
        var nov22 = utcDate(year, 11, 22);
        var back = (partsOf(nov22).dow - 3 + 7) % 7;
        push(addDays(nov22, -back), "Buß- und Bettag", "Day of Prayer and Repentance", "state");
      }
      push(utcDate(year, 12, 25), "1. Weihnachtstag", "Christmas Day", "national");
      push(utcDate(year, 12, 26), "2. Weihnachtstag", "Boxing Day", "national");

      if (includeEves) {
        push(utcDate(year, 12, 24), "Heiligabend", "Christmas Eve", "eve");
        push(utcDate(year, 12, 31), "Silvester", "New Year's Eve", "eve");
      }
    } else if (c === "CH") {
      push(utcDate(year, 1, 1), "Neujahr", "New Year's Day", "national");
      if (hasCode(["CH-ZH", "CH-BE", "CH-VD", "CH-ZG"], reg)) {
        push(utcDate(year, 1, 2), "Berchtoldstag", "St. Berchtold's Day", "state");
      }
      if (hasCode(["CH-LU", "CH-TI", "CH-ZG"], reg)) {
        push(utcDate(year, 1, 6), "Heilige Drei Könige", "Epiphany", "state");
      }
      if (reg !== "CH-TI") {
        push(addDays(easter, -2), "Karfreitag", "Good Friday", "state");
      }
      push(addDays(easter, 1), "Ostermontag", "Easter Monday", "state");
      if (hasCode(["CH-ZH", "CH-BS", "CH-TI"], reg)) {
        push(utcDate(year, 5, 1), "Tag der Arbeit", "Labour Day", "state");
      }
      push(addDays(easter, 39), "Auffahrt", "Ascension Day", "national");
      push(addDays(easter, 50), "Pfingstmontag", "Whit Monday", "state");
      if (hasCode(["CH-LU", "CH-TI", "CH-ZG"], reg)) {
        push(addDays(easter, 60), "Fronleichnam", "Corpus Christi", "state");
      }
      push(utcDate(year, 8, 1), "Bundesfeier", "Swiss National Day", "national");
      if (hasCode(["CH-LU", "CH-TI", "CH-ZG"], reg)) {
        push(utcDate(year, 8, 15), "Mariä Himmelfahrt", "Assumption Day", "state");
      }
      if (hasCode(["CH-LU", "CH-SG", "CH-TI", "CH-ZG"], reg)) {
        push(utcDate(year, 11, 1), "Allerheiligen", "All Saints' Day", "state");
      }
      push(utcDate(year, 12, 25), "Weihnachten", "Christmas Day", "national");
      if (!hasCode(["CH-GE", "CH-VD"], reg)) {
        push(utcDate(year, 12, 26), "Stephanstag", "St. Stephen's Day", "state");
      }

      if (includeEves) {
        push(utcDate(year, 12, 24), "Heiligabend", "Christmas Eve", "eve");
        push(utcDate(year, 12, 31), "Silvester", "New Year's Eve", "eve");
      }
    }

    raw.sort(function (a, b) {
      return a.date - b.date;
    });

    // Deduplicate identical dates (e.g. if Ascension ever coincides with May 1)
    var out = [];
    var byIso = Object.create(null);
    for (var idx = 0; idx < raw.length; idx++) {
      var item = raw[idx];
      var existing = byIso[item.iso];
      if (existing) {
        existing.localName += " / " + item.localName;
        existing.name += " / " + item.name;
        if (existing.kind !== "national" && item.kind === "national") {
          existing.kind = "national";
        }
      } else {
        byIso[item.iso] = item;
        out.push(item);
      }
    }
    return out;
  }

  // Official BMBWF Semesterferien week assignments (0=1st Mon of Feb, 7=2nd, 14=3rd)
  // Verified 2025-2030; 2027 explicitly shifts Salzburg, Tirol & Vorarlberg to week 3.
  var AT_SEMESTER_VERIFIED = {
    2025: { w1: ["AT-9", "AT-3"], w2: ["AT-1", "AT-2", "AT-5", "AT-7", "AT-8"], w3: ["AT-4", "AT-6"] },
    2026: { w1: ["AT-9", "AT-3"], w2: ["AT-1", "AT-2", "AT-5", "AT-7", "AT-8"], w3: ["AT-4", "AT-6"] },
    2027: { w1: ["AT-9", "AT-3"], w2: ["AT-1", "AT-2"], w3: ["AT-4", "AT-5", "AT-6", "AT-7", "AT-8"] },
    2028: { w1: ["AT-9", "AT-3"], w2: ["AT-1", "AT-2", "AT-5", "AT-7", "AT-8"], w3: ["AT-4", "AT-6"] },
    2029: { w1: ["AT-9", "AT-3"], w2: ["AT-1", "AT-2", "AT-5", "AT-7", "AT-8"], w3: ["AT-4", "AT-6"] },
    2030: { w1: ["AT-9", "AT-3"], w2: ["AT-1", "AT-2", "AT-5", "AT-7", "AT-8"], w3: ["AT-4", "AT-6"] }
  };

  /** Compute Austrian school holidays (BMBWF / Schulzeitgesetz) for calendar year. */
  function getSchoolHolidays(country, region, year) {
    if (country !== "AT") return [];
    var reg = resolveRegion("AT", region);
    var easter = easterSunday(year);
    var periods = [];

    function push(name, englishName, startMs, endMs, verified) {
      periods.push({
        name: name,
        englishName: englishName,
        start: startMs,
        end: endMs,
        startIso: isoOf(startMs),
        endIso: isoOf(endMs),
        days: Math.round((endMs - startMs) / DAY_MS) + 1,
        verified: !!verified
      });
    }

    // 1. Weihnachtsferien (Jan 1 - Jan 6)
    push("Weihnachtsferien", "Christmas break", utcDate(year, 1, 1), utcDate(year, 1, 6), true);

    // 2. Semesterferien (Mon - Sat in February)
    var feb1 = utcDate(year, 2, 1);
    var firstMonFeb = addDays(feb1, (8 - partsOf(feb1).dow) % 7);
    var semSpec = AT_SEMESTER_VERIFIED[year];
    var semVerified = !!semSpec;
    if (!semSpec) {
      semSpec = AT_SEMESTER_VERIFIED[2026];
    }
    var semOffset = hasCode(semSpec.w1, reg) ? 0 : hasCode(semSpec.w2, reg) ? 7 : 14;
    var semStart = addDays(firstMonFeb, semOffset);
    push("Semesterferien", "Semester break", semStart, addDays(semStart, 5), semVerified);

    // 3. Osterferien (Saturday before Palm Sunday - Easter Monday)
    push("Osterferien", "Easter break", addDays(easter, -8), addDays(easter, 1), true);

    // 4. Pfingstferien (Saturday before Whit Sunday - Whit Monday)
    push("Pfingstferien", "Whitsun break", addDays(easter, 48), addDays(easter, 50), true);

    // 5. Sommerferien (East: first Sat >= Jun 28; West/South: +7 days; 9 weeks + 1 day)
    var jun28 = utcDate(year, 6, 28);
    var eastStart = addDays(jun28, (6 - partsOf(jun28).dow + 7) % 7);
    var isEast = hasCode(["AT-1", "AT-3", "AT-9"], reg);
    var sumStart = isEast ? eastStart : addDays(eastStart, 7);
    push("Sommerferien", "Summer break", sumStart, addDays(sumStart, 64), true);

    // 6. Herbstferien (Oct 27 - Oct 31, nationwide since 2020)
    push("Herbstferien", "Autumn break", utcDate(year, 10, 27), utcDate(year, 10, 31), true);

    // 7. Weihnachtsferien (Dec 24 - Dec 31)
    push("Weihnachtsferien", "Christmas break", utcDate(year, 12, 24), utcDate(year, 12, 31), true);

    periods.sort(function (a, b) {
      return a.start - b.start;
    });
    return periods;
  }

  /** Build day grid from Dec 20 (year-1) through Jan 10 (year+1) and detect all
      long weekends, bridge days, and multi-day stretches for year. */
  function findOpportunities(country, region, year, opts) {
    opts = opts || {};
    var c = COUNTRIES[country] ? country : "AT";
    var reg = resolveRegion(c, region);
    var maxLeave = typeof opts.maxLeave === "number" ? opts.maxLeave : 4;
    if (maxLeave < 0) maxLeave = 0;

    var holidayMap = Object.create(null);
    var yearsToLoad = [year - 1, year, year + 1];
    for (var yi = 0; yi < yearsToLoad.length; yi++) {
      var list = getPublicHolidays(c, reg, yearsToLoad[yi], opts);
      for (var hi = 0; hi < list.length; hi++) {
        holidayMap[list[hi].iso] = list[hi];
      }
    }

    var schoolPeriods = [];
    if (COUNTRIES[c].hasSchoolHolidays) {
      for (var sy = 0; sy < yearsToLoad.length; sy++) {
        schoolPeriods = schoolPeriods.concat(getSchoolHolidays(c, reg, yearsToLoad[sy]));
      }
    }

    var spanStart = utcDate(year - 1, 12, 20);
    var spanEnd = utcDate(year + 1, 1, 10);
    var totalGridDays = Math.round((spanEnd - spanStart) / DAY_MS) + 1;
    var days = new Array(totalGridDays);

    for (var idx = 0; idx < totalGridDays; idx++) {
      var ms = addDays(spanStart, idx);
      var p = partsOf(ms);
      var iso = isoOf(ms);
      var isWeekend = p.dow === 0 || p.dow === 6;
      var hol = holidayMap[iso] || null;
      var isFree = isWeekend || !!hol;
      var schools = [];
      for (var sp = 0; sp < schoolPeriods.length; sp++) {
        if (ms >= schoolPeriods[sp].start && ms <= schoolPeriods[sp].end) {
          if (schools.indexOf(schoolPeriods[sp].name) === -1) {
            schools.push(schoolPeriods[sp].name);
          }
        }
      }
      days[idx] = {
        date: ms,
        iso: iso,
        y: p.y,
        m: p.m,
        d: p.d,
        dow: p.dow,
        isWeekend: isWeekend,
        holiday: hol,
        isFree: isFree,
        isWeekdayHoliday: !!hol && !isWeekend,
        schoolHolidays: schools
      };
    }

    // Partition contiguous free blocks
    var freeBlocks = [];
    var i = 0;
    while (i < days.length) {
      if (!days[i].isFree) {
        i++;
        continue;
      }
      var startIdx = i;
      while (i + 1 < days.length && days[i + 1].isFree) {
        i++;
      }
      freeBlocks.push({ start: startIdx, end: i });
      i++;
    }

    function buildRecord(startIdx, endIdx) {
      var stretchDays = [];
      var leaveDates = [];
      var holidays = [];
      var seenHol = Object.create(null);
      var schoolOverlaps = [];
      var schoolOverlapDays = 0;
      var hasWeekdayHolidayInYear = false;
      var maxWorkGap = 0;
      var curWorkGap = 0;

      for (var k = startIdx; k <= endIdx; k++) {
        var cell = days[k];
        var dayType = cell.holiday ? "holiday" : cell.isFree ? "weekend" : "leave";
        if (dayType === "leave") {
          curWorkGap++;
          if (curWorkGap > maxWorkGap) maxWorkGap = curWorkGap;
          leaveDates.push({ date: cell.date, iso: cell.iso, y: cell.y, dow: cell.dow });
        } else {
          curWorkGap = 0;
        }
        if (cell.holiday) {
          if (cell.isWeekdayHoliday && cell.y === year) {
            hasWeekdayHolidayInYear = true;
          }
          if (!seenHol[cell.holiday.iso]) {
            seenHol[cell.holiday.iso] = true;
            holidays.push(cell.holiday);
          }
        }
        if (cell.schoolHolidays.length) {
          schoolOverlapDays++;
          for (var si = 0; si < cell.schoolHolidays.length; si++) {
            if (schoolOverlaps.indexOf(cell.schoolHolidays[si]) === -1) {
              schoolOverlaps.push(cell.schoolHolidays[si]);
            }
          }
        }
        stretchDays.push({
          date: cell.date,
          iso: cell.iso,
          dow: cell.dow,
          m: cell.m,
          d: cell.d,
          type: dayType,
          holidayName: cell.holiday ? cell.holiday.localName : null,
          schoolHolidays: cell.schoolHolidays
        });
      }

      var totalDays = endIdx - startIdx + 1;
      var leaveDays = leaveDates.length;
      var ratio = leaveDays === 0 ? Infinity : totalDays / leaveDays;
      var kind = leaveDays === 0 ? "long-weekend" : leaveDays <= 2 ? "bridge" : "stretch";

      return {
        id: days[startIdx].iso + "_" + days[endIdx].iso,
        start: days[startIdx].date,
        end: days[endIdx].date,
        startIso: days[startIdx].iso,
        endIso: days[endIdx].iso,
        totalDays: totalDays,
        leaveDays: leaveDays,
        ratio: ratio,
        kind: kind,
        holidays: holidays,
        leaveDates: leaveDates,
        days: stretchDays,
        schoolOverlaps: schoolOverlaps,
        schoolOverlapDays: schoolOverlapDays,
        _hasWeekdayHolidayInYear: hasWeekdayHolidayInYear,
        _maxWorkGap: maxWorkGap
      };
    }

    var results = [];
    var seenId = Object.create(null);

    // 1. Long weekends (0 leave days)
    for (var fb = 0; fb < freeBlocks.length; fb++) {
      var blk = freeBlocks[fb];
      if (blk.end - blk.start + 1 < 3) continue;
      var rec0 = buildRecord(blk.start, blk.end);
      if (!rec0._hasWeekdayHolidayInYear) continue;
      seenId[rec0.id] = true;
      results.push(rec0);
    }

    // 2. Bridges & multi-day stretches (1..maxLeave leave days)
    if (maxLeave > 0) {
      for (var fi = 0; fi < freeBlocks.length; fi++) {
        for (var fj = fi + 1; fj < freeBlocks.length; fj++) {
          var sIdx = freeBlocks[fi].start;
          var eIdx = freeBlocks[fj].end;

          // Quick bound check: leave days between sIdx and eIdx cannot be less than fj - fi
          if (fj - fi > maxLeave) break;

          var rec = buildRecord(sIdx, eIdx);
          if (rec.leaveDays < 1 || rec.leaveDays > maxLeave) {
            if (rec.leaveDays > maxLeave) break;
            continue;
          }
          if (rec._maxWorkGap >= 5) continue;
          if (!rec._hasWeekdayHolidayInYear) continue;
          if (rec.ratio <= 2.0) continue;

          // Year ownership rule: avoid cross-year duplicates where all or starting leave is prior/next year
          var startYear = days[sIdx].y;
          var allLeaveInYear = rec.leaveDates.every(function (l) { return l.y === year; });
          if (startYear !== year && !allLeaveInYear) continue;

          if (!seenId[rec.id]) {
            seenId[rec.id] = true;
            results.push(rec);
          }
        }
      }
    }

    results.sort(function (a, b) {
      if (a.start !== b.start) return a.start - b.start;
      return a.leaveDays - b.leaveDays;
    });

    for (var r = 0; r < results.length; r++) {
      delete results[r]._hasWeekdayHolidayInYear;
      delete results[r]._maxWorkGap;
    }

    return results;
  }

  /** Build an RFC 5545 .ics calendar file from selected opportunities. */
  function buildIcs(selectedOpps, meta) {
    meta = meta || {};
    var countryName = (COUNTRIES[meta.country] && COUNTRIES[meta.country].name) || meta.country || "";
    var regionLabel = meta.regionName || meta.region || "";
    var place = regionLabel ? countryName + " · " + regionLabel : countryName;

    function icsDate(ms) {
      var p = partsOf(ms);
      return String(p.y) + pad2(p.m) + pad2(p.d);
    }

    function escapeIcs(text) {
      return String(text || "")
        .replace(/\\/g, "\\\\")
        .replace(/;/g, "\\;")
        .replace(/,/g, "\\,")
        .replace(/\r?\n/g, "\\n");
    }

    var now = new Date();
    var dtstamp =
      now.getUTCFullYear() +
      pad2(now.getUTCMonth() + 1) +
      pad2(now.getUTCDate()) +
      "T" +
      pad2(now.getUTCHours()) +
      pad2(now.getUTCMinutes()) +
      pad2(now.getUTCSeconds()) +
      "Z";

    var lines = [
      "BEGIN:VCALENDAR",
      "VERSION:2.0",
      "PRODID:-//Felix Workshop//Bridge Days//EN",
      "CALSCALE:GREGORIAN",
      "METHOD:PUBLISH"
    ];

    for (var i = 0; i < selectedOpps.length; i++) {
      var opp = selectedOpps[i];
      var holNames = opp.holidays.map(function (h) { return h.localName; }).join(" + ");
      var summary = opp.leaveDays === 0
        ? "Long weekend (" + holNames + ")"
        : "Bridge break: " + opp.totalDays + "d off / " + opp.leaveDays + "d leave (" + holNames + ")";
      var leaveList = opp.leaveDates.map(function (l) { return l.iso; }).join(", ");
      var desc = place + "\\nTotal days off: " + opp.totalDays + "\\n" +
        (opp.leaveDays === 0 ? "No leave days required." : "Book leave: " + leaveList);
      if (opp.schoolOverlaps && opp.schoolOverlaps.length) {
        desc += "\\nSchool holidays: " + opp.schoolOverlaps.join(", ");
      }

      lines.push("BEGIN:VEVENT");
      lines.push("UID:bridge-days-" + opp.id + "@workshop.fubl.org");
      lines.push("DTSTAMP:" + dtstamp);
      lines.push("DTSTART;VALUE=DATE:" + icsDate(opp.start));
      // RFC 5545 all-day DTEND is exclusive (day after last day)
      lines.push("DTEND;VALUE=DATE:" + icsDate(addDays(opp.end, 1)));
      lines.push("SUMMARY:" + escapeIcs(summary));
      lines.push("DESCRIPTION:" + desc);
      lines.push("TRANSP:FREE");
      lines.push("END:VEVENT");
    }

    lines.push("END:VCALENDAR");
    return lines.join("\r\n") + "\r\n";
  }

  return {
    DAY_MS: DAY_MS,
    COUNTRIES: COUNTRIES,
    utcDate: utcDate,
    addDays: addDays,
    isoOf: isoOf,
    partsOf: partsOf,
    easterSunday: easterSunday,
    resolveRegion: resolveRegion,
    getPublicHolidays: getPublicHolidays,
    getSchoolHolidays: getSchoolHolidays,
    findOpportunities: findOpportunities,
    buildIcs: buildIcs
  };
});
