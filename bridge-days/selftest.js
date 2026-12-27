#!/usr/bin/env node
/* Self-test for bridge-days/holidays.js.
   Verifies Easter dates, Austrian national/state/school holidays (2025-2030),
   strict long-weekend & 1-day bridge detection (no multi-day padding),
   school-holiday overlaps, DE/CH holidays, and ICS export. */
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

  var t26 = BD.getSchoolHolidays("AT", "AT-7", 2026);
  assert.strictEqual(findPeriod(t26, "Semesterferien").startIso, "2026-02-09");
  assert.strictEqual(findPeriod(t26, "Sommerferien").startIso, "2026-07-11");
  assert.strictEqual(findPeriod(t26, "Sommerferien").endIso, "2026-09-13");
  assert.strictEqual(findPeriod(BD.getSchoolHolidays("AT", "AT-4", 2026), "Semesterferien").startIso, "2026-02-16");

  assert.strictEqual(findPeriod(BD.getSchoolHolidays("AT", "AT-9", 2027), "Semesterferien").startIso, "2027-02-01");
  assert.strictEqual(findPeriod(BD.getSchoolHolidays("AT", "AT-1", 2027), "Semesterferien").startIso, "2027-02-08");
  assert.strictEqual(findPeriod(BD.getSchoolHolidays("AT", "AT-2", 2027), "Semesterferien").startIso, "2027-02-08");
  assert.strictEqual(findPeriod(BD.getSchoolHolidays("AT", "AT-5", 2027), "Semesterferien").startIso, "2027-02-15");
  assert.strictEqual(findPeriod(BD.getSchoolHolidays("AT", "AT-7", 2027), "Semesterferien").startIso, "2027-02-15");
  assert.strictEqual(findPeriod(BD.getSchoolHolidays("AT", "AT-8", 2027), "Semesterferien").startIso, "2027-02-15");
  assert.strictEqual(findPeriod(BD.getSchoolHolidays("AT", "AT-9", 2027), "Sommerferien").startIso, "2027-07-03");
  assert.strictEqual(findPeriod(BD.getSchoolHolidays("AT", "AT-7", 2027), "Sommerferien").startIso, "2027-07-10");
});

test("Austria 2026 strictly finds 5 long weekends + 5 1-day bridges (zero vacation padding)", function () {
  var opps = BD.findOpportunities("AT", "AT-9", 2026, {});
  assert.strictEqual(opps.length, 10);
  assert(opps.every(function (o) { return o.leaveDays <= 1; }), "No multi-day vacation stretches allowed");

  assert.deepStrictEqual(
    opps.map(function (o) { return o.id; }),
    [
      "2026-01-01_2026-01-04",
      "2026-01-03_2026-01-06",
      "2026-04-04_2026-04-06",
      "2026-05-01_2026-05-03",
      "2026-05-14_2026-05-17",
      "2026-05-23_2026-05-25",
      "2026-06-04_2026-06-07",
      "2026-10-24_2026-10-26",
      "2026-12-05_2026-12-08",
      "2026-12-25_2026-12-27"
    ]
  );

  var byId = Object.create(null);
  opps.forEach(function (o) { byId[o.id] = o; });
  assert(byId["2026-01-01_2026-01-04"].schoolOverlaps.indexOf("Weihnachtsferien") !== -1);
  assert.deepStrictEqual(byId["2026-05-14_2026-05-17"].schoolOverlaps, []);
  assert.deepStrictEqual(byId["2026-10-24_2026-10-26"].schoolOverlaps, []);
});

test("Austria 2027 strictly finds 4 long weekends + 3 1-day bridges (no Wed padding)", function () {
  var opps = BD.findOpportunities("AT", "AT-9", 2027, { includeEves: false });
  assert.strictEqual(opps.length, 7);
  assert(opps.every(function (o) { return o.leaveDays <= 1; }));
  assert.deepStrictEqual(
    opps.map(function (o) { return o.id; }),
    [
      "2027-01-01_2027-01-03",
      "2027-03-27_2027-03-29",
      "2027-05-06_2027-05-09",
      "2027-05-15_2027-05-17",
      "2027-05-27_2027-05-30",
      "2027-10-23_2027-10-26",
      "2027-10-30_2027-11-01"
    ]
  );

  // Dec 24 & 31 free adds Dec 24-26 long weekend and Dec 31-Jan 2 long weekend
  var withEves = BD.findOpportunities("AT", "AT-9", 2027, { includeEves: true });
  var idsEves = withEves.map(function (o) { return o.id; });
  assert(idsEves.indexOf("2027-12-24_2027-12-26") !== -1);
  assert(idsEves.indexOf("2027-12-31_2028-01-02") !== -1);
});

test("Cross-year 1-day bridge belongs only to the holiday year (2030 Tue Jan 1 -> Mon Dec 31)", function () {
  var at29 = BD.findOpportunities("AT", "AT-9", 2029, { includeEves: false });
  var at30 = BD.findOpportunities("AT", "AT-9", 2030, { includeEves: false });
  assert(!at29.some(function (o) { return o.id === "2029-12-29_2030-01-01"; }));
  assert(at30.some(function (o) { return o.id === "2029-12-29_2030-01-01" && o.leaveDays === 1; }));
});

test("Germany & Switzerland holidays & bridges", function () {
  var sn26 = BD.getPublicHolidays("DE", "DE-SN", 2026, {});
  assert(sn26.some(function (h) { return h.iso === "2026-11-18" && /Buß/.test(h.localName); }));
  assert.deepStrictEqual(BD.getSchoolHolidays("DE", "DE-BY", 2026), []);

  var beOpps = BD.findOpportunities("DE", "DE-BE", 2027, {});
  assert(beOpps.some(function (o) { return o.id === "2027-03-06_2027-03-08" && o.leaveDays === 0; }));

  var zhOpps = BD.findOpportunities("CH", "CH-ZH", 2026, {});
  assert(zhOpps.some(function (o) { return o.id === "2026-01-01_2026-01-04" && o.leaveDays === 0; }));
});

test("buildIcs generates clean RFC 5545 all-day VEVENTs without day counts", function () {
  var opps = BD.findOpportunities("AT", "AT-9", 2027, {});
  var asc = opps.find(function (o) { return o.id === "2027-05-06_2027-05-09"; });
  var ics = BD.buildIcs([asc], { country: "AT", region: "AT-9", regionName: "Wien" });
  assert(ics.indexOf("BEGIN:VCALENDAR\r\n") === 0);
  assert(ics.indexOf("DTSTART;VALUE=DATE:20270506\r\n") !== -1);
  assert(ics.indexOf("DTEND;VALUE=DATE:20270510\r\n") !== -1);
  assert(ics.indexOf("SUMMARY:Bridge day: take 2027-05-07 (Christi Himmelfahrt)") !== -1);
  assert(ics.indexOf("END:VCALENDAR\r\n") !== -1);
});
