#!/usr/bin/env node
/* Self-test for bridge-days/holidays.js.
   Verifies Easter dates, Austrian national/state/school holidays (2025-2030),
   bridge detection, school-holiday overlap badges, DE/CH holidays, and ICS export. */
"use strict";

var assert = require("assert");
var BD = require("./holidays.js");

function test(name, fn) {
  try {
    fn();
    console.log("PASS ", name);
  } catch (err) {
    console.error("FAIL ", name, "::", err && err.stack ? err.stack : err);
    process.exitCode = 1;
  }
}

test("Easter Sunday dates (2025-2030)", function () {
  var expected = {
    2025: "2025-04-20",
    2026: "2026-04-05",
    2027: "2027-03-28",
    2028: "2028-04-16",
    2029: "2029-04-01",
    2030: "2030-04-21"
  };
  Object.keys(expected).forEach(function (yr) {
    assert.strictEqual(BD.isoOf(BD.easterSunday(Number(yr))), expected[yr]);
  });
});

test("Austria 2026 & 2027 statutory national holidays (13 dates)", function () {
  var at26 = BD.getPublicHolidays("AT", "AT-9", 2026, { includeStateHolidays: false, includeEves: false });
  assert.strictEqual(at26.length, 13);
  assert.deepStrictEqual(
    at26.map(function (h) { return h.iso; }),
    [
      "2026-01-01", "2026-01-06", "2026-04-06", "2026-05-01",
      "2026-05-14", "2026-05-25", "2026-06-04", "2026-08-15",
      "2026-10-26", "2026-11-01", "2026-12-08", "2026-12-25", "2026-12-26"
    ]
  );

  var at27 = BD.getPublicHolidays("AT", "AT-9", 2027, { includeStateHolidays: false, includeEves: false });
  assert.strictEqual(at27.length, 13);
  assert.deepStrictEqual(
    at27.map(function (h) { return h.iso; }),
    [
      "2027-01-01", "2027-01-06", "2027-03-29", "2027-05-01",
      "2027-05-06", "2027-05-17", "2027-05-27", "2027-08-15",
      "2027-10-26", "2027-11-01", "2027-12-08", "2027-12-25", "2027-12-26"
    ]
  );
});

test("Austria Landesfeiertage toggle per Bundesland", function () {
  var cases = [
    ["AT-9", ["2027-11-15"]],
    ["AT-3", ["2027-11-15"]],
    ["AT-1", ["2027-11-11"]],
    ["AT-4", ["2027-05-04"]],
    ["AT-5", ["2027-09-24"]],
    ["AT-7", ["2027-03-19"]],
    ["AT-2", ["2027-03-19", "2027-10-10"]]
  ];
  cases.forEach(function (pair) {
    var reg = pair[0];
    var extraIsos = pair[1];
    var list = BD.getPublicHolidays("AT", reg, 2027, { includeStateHolidays: true });
    var stateDates = list.filter(function (h) { return h.kind === "state"; }).map(function (h) { return h.iso; });
    assert.deepStrictEqual(stateDates, extraIsos, "State holidays mismatch for " + reg);
  });
});

test("Austrian school holidays match official BMBWF 2026 & 2027 dates (including 2027 shift)", function () {
  function findPeriod(list, name) {
    return list.find(function (p) { return p.name === name; });
  }

  // 2026 Wien
  var w26 = BD.getSchoolHolidays("AT", "AT-9", 2026);
  assert.strictEqual(findPeriod(w26, "Semesterferien").startIso, "2026-02-02");
  assert.strictEqual(findPeriod(w26, "Semesterferien").endIso, "2026-02-07");
  assert.strictEqual(findPeriod(w26, "Osterferien").startIso, "2026-03-28");
  assert.strictEqual(findPeriod(w26, "Osterferien").endIso, "2026-04-06");
  assert.strictEqual(findPeriod(w26, "Pfingstferien").startIso, "2026-05-23");
  assert.strictEqual(findPeriod(w26, "Pfingstferien").endIso, "2026-05-25");
  assert.strictEqual(findPeriod(w26, "Sommerferien").startIso, "2026-07-04");
  assert.strictEqual(findPeriod(w26, "Sommerferien").endIso, "2026-09-06");
  assert.strictEqual(findPeriod(w26, "Herbstferien").startIso, "2026-10-27");
  assert.strictEqual(findPeriod(w26, "Herbstferien").endIso, "2026-10-31");

  // 2026 Tirol & Oberösterreich
  var t26 = BD.getSchoolHolidays("AT", "AT-7", 2026);
  assert.strictEqual(findPeriod(t26, "Semesterferien").startIso, "2026-02-09");
  assert.strictEqual(findPeriod(t26, "Sommerferien").startIso, "2026-07-11");
  assert.strictEqual(findPeriod(t26, "Sommerferien").endIso, "2026-09-13");
  assert.strictEqual(findPeriod(BD.getSchoolHolidays("AT", "AT-4", 2026), "Semesterferien").startIso, "2026-02-16");

  // 2027 Semesterferien: W/NOe=Feb 1, Bgld/Ktn=Feb 8, OOe/Stmk/Sbg/T/Vbg=Feb 15
  assert.strictEqual(findPeriod(BD.getSchoolHolidays("AT", "AT-9", 2027), "Semesterferien").startIso, "2027-02-01");
  assert.strictEqual(findPeriod(BD.getSchoolHolidays("AT", "AT-1", 2027), "Semesterferien").startIso, "2027-02-08");
  assert.strictEqual(findPeriod(BD.getSchoolHolidays("AT", "AT-2", 2027), "Semesterferien").startIso, "2027-02-08");
  assert.strictEqual(findPeriod(BD.getSchoolHolidays("AT", "AT-5", 2027), "Semesterferien").startIso, "2027-02-15");
  assert.strictEqual(findPeriod(BD.getSchoolHolidays("AT", "AT-7", 2027), "Semesterferien").startIso, "2027-02-15");
  assert.strictEqual(findPeriod(BD.getSchoolHolidays("AT", "AT-8", 2027), "Semesterferien").startIso, "2027-02-15");
  assert.strictEqual(findPeriod(BD.getSchoolHolidays("AT", "AT-9", 2027), "Sommerferien").startIso, "2027-07-03");
  assert.strictEqual(findPeriod(BD.getSchoolHolidays("AT", "AT-7", 2027), "Sommerferien").startIso, "2027-07-10");
});

test("Austria 2026 bridges & school-holiday overlaps", function () {
  var opps = BD.findOpportunities("AT", "AT-9", 2026, { maxLeave: 4 });
  var byId = Object.create(null);
  opps.forEach(function (o) { byId[o.id] = o; });

  // Jan 1-4 (1 leave day Jan 2 -> 4 days) overlaps Weihnachtsferien
  var janBridge1 = byId["2026-01-01_2026-01-04"];
  assert(janBridge1, "Expected 2026-01-01_2026-01-04");
  assert.strictEqual(janBridge1.leaveDays, 1);
  assert.strictEqual(janBridge1.totalDays, 4);
  assert(janBridge1.schoolOverlaps.indexOf("Weihnachtsferien") !== -1);

  // Jan 1-6 (2 leave days -> 6 days)
  var janBridge2 = byId["2026-01-01_2026-01-06"];
  assert(janBridge2 && janBridge2.leaveDays === 2 && janBridge2.totalDays === 6);

  // Christi Himmelfahrt May 14-17 (1 leave -> 4 days, outside school holidays)
  var asc = byId["2026-05-14_2026-05-17"];
  assert(asc, "Expected 2026-05-14_2026-05-17");
  assert.strictEqual(asc.leaveDays, 1);
  assert.strictEqual(asc.totalDays, 4);
  assert.deepStrictEqual(asc.schoolOverlaps, []);

  // Fronleichnam Jun 4-7 (1 leave -> 4 days, outside school holidays)
  assert(byId["2026-06-04_2026-06-07"], "Expected 2026-06-04_2026-06-07");

  // Nationalfeiertag Oct 24-26 long weekend (0 leave -> outside school holidays) vs Oct 24-Nov 1 (4 leave -> overlaps Herbstferien)
  var octLw = byId["2026-10-24_2026-10-26"];
  assert(octLw && octLw.leaveDays === 0);
  assert.deepStrictEqual(octLw.schoolOverlaps, []);

  var octFull = byId["2026-10-24_2026-11-01"];
  assert(octFull && octFull.leaveDays === 4 && octFull.totalDays === 9);
  assert(octFull.schoolOverlaps.indexOf("Herbstferien") !== -1);

  // Mariä Empfängnis Dec 5-8 (1 leave -> 4 days)
  assert(byId["2026-12-05_2026-12-08"], "Expected 2026-12-05_2026-12-08");
});

test("Austria 2027 bridges & Dec 24/31 toggle", function () {
  var withoutEves = BD.findOpportunities("AT", "AT-9", 2027, { maxLeave: 4, includeEves: false });
  var idsNoEves = withoutEves.map(function (o) { return o.id; });
  assert(idsNoEves.indexOf("2027-05-06_2027-05-09") !== -1, "Expected Ascension 2027 1-day bridge");
  assert(idsNoEves.indexOf("2027-05-27_2027-05-30") !== -1, "Expected Corpus Christi 2027 1-day bridge");
  assert(idsNoEves.indexOf("2027-10-23_2027-10-26") !== -1, "Expected Oct 26 2027 1-day bridge");
  assert(idsNoEves.indexOf("2027-10-23_2027-11-01") !== -1, "Expected Oct 23 - Nov 1 10-day stretch");
  assert(idsNoEves.indexOf("2027-12-24_2027-12-26") === -1, "Dec 24 weekend should require eves toggle");

  var withEves = BD.findOpportunities("AT", "AT-9", 2027, { maxLeave: 4, includeEves: true });
  var idsEves = withEves.map(function (o) { return o.id; });
  assert(idsEves.indexOf("2027-12-24_2027-12-26") !== -1, "Expected Dec 24-26 long weekend with eves");
  assert(idsEves.indexOf("2027-12-24_2028-01-02") !== -1, "Expected Dec 24 - Jan 2 10-day stretch with eves");
});

test("Germany & Switzerland holidays & bridges", function () {
  // Saxony Buß- und Bettag 2026: Wed Nov 18
  var sn26 = BD.getPublicHolidays("DE", "DE-SN", 2026, {});
  assert(sn26.some(function (h) { return h.iso === "2026-11-18" && /Buß/.test(h.localName); }));
  // Non-AT has empty school holidays
  assert.deepStrictEqual(BD.getSchoolHolidays("DE", "DE-BY", 2026), []);

  // Berlin Frauentag 2027 (Mon Mar 8 -> 3-day long weekend)
  var beOpps = BD.findOpportunities("DE", "DE-BE", 2027, { maxLeave: 4 });
  assert(beOpps.some(function (o) { return o.id === "2027-03-06_2027-03-08" && o.leaveDays === 0; }));

  // Switzerland Zurich Berchtoldstag Jan 2, 2026 (Fri -> Jan 1-4 4-day long weekend with 0 leave!)
  var zhOpps = BD.findOpportunities("CH", "CH-ZH", 2026, { maxLeave: 4 });
  assert(zhOpps.some(function (o) { return o.id === "2026-01-01_2026-01-04" && o.leaveDays === 0; }));
});

test("buildIcs generates valid RFC 5545 all-day VEVENTs", function () {
  var opps = BD.findOpportunities("AT", "AT-9", 2027, { maxLeave: 4 });
  var asc = opps.find(function (o) { return o.id === "2027-05-06_2027-05-09"; });
  var ics = BD.buildIcs([asc], { country: "AT", region: "AT-9", regionName: "Wien" });
  assert(ics.indexOf("BEGIN:VCALENDAR\r\n") === 0);
  assert(ics.indexOf("DTSTART;VALUE=DATE:20270506\r\n") !== -1);
  // Exclusive DTEND = day after May 9 -> May 10
  assert(ics.indexOf("DTEND;VALUE=DATE:20270510\r\n") !== -1);
  assert(ics.indexOf("END:VCALENDAR\r\n") !== -1);
});
