// Rebuilds calendar.json for the 2027 season.
//
// Usage:
//   node tools/build-calendar.js <f1.json> <motogp.json> <nascar.json> <out.json>
//
// Inputs:
//   f1.json      F1 meetings with sessions (the OmarchyTV racing_2027.json, made by its tools/racing_calendar.py).
//   motogp.json  https://api.motogp.pulselive.com/motogp/v1/events?seasonYear=2027
//   nascar.json  https://cf.nascar.com/cacher/2027/race_list_basic.json
//
// WEC, IMSA, Supercars and IndyCar are typed in below from the published 2027 calendars:
//   WEC: fiawec.com. IMSA: imsa.com/2027/schedule. Supercars and IndyCar: their 2027 Wikipedia season pages.
// A series without session times gets the race day only (dateOnly: true), so it shows no countdown.
var path = require("path");
var M = require(path.join(__dirname, "..", "Model.js"));
var fs = require("fs");
var base = JSON.parse(fs.readFileSync(process.argv[2], "utf8"));
var mgp = JSON.parse(fs.readFileSync(process.argv[3], "utf8"));
var nas = JSON.parse(fs.readFileSync(process.argv[4], "utf8"));
var DAY = 86400000;
function dayOnly(slug, name, ymd, sname) {
  var t = Date.parse(ymd + "T00:00:00Z");
  return { slug: slug, name: name, sessions: [{ code: "RACE", name: sname || "Race", start: new Date(t).toISOString().replace(".000", ""), end: new Date(t + DAY).toISOString().replace(".000", ""), dateOnly: true }] };
}
function timed(slug, name, isoStart, sname) {
  return { slug: slug, name: name, sessions: [{ code: "RACE", name: sname || "Race", start: isoStart, end: null }] };
}
// F1 pre-season testing: four days in Sakhir. The F1 page says "TBC" for the times, so dates only.
var testing = [{ slug: "pre-season-testing", name: "Pre-Season Testing", official: "FORMULA 1 ARAMCO PRE-SEASON TESTING 2027",
  sessions: ["2027-02-24", "2027-02-25", "2027-02-26", "2027-02-27"].map(function (ymd, i) {
    var s = dayOnly("", "", ymd, "Day " + (i + 1)).sessions[0];
    s.code = "T" + (i + 1);
    return s;
  }) }];
// MotoGP: full sessions where the API has them, else the Sunday as a date.
var full = M.parseMotoGp(mgp), bySlug = {};
full.forEach(function (m) { bySlug[m.slug] = m; });
var motogp = mgp.filter(function (e) { return e.kind === "GP" && !e.test; }).map(function (e) {
  return bySlug[e.id] || dayOnly(e.id, M.mgpName(e.name), e.date_end.slice(0, 10), "Grand Prix");
});
// NASCAR: Cup and O'Reilly only (the series Shane van Gisbergen races in).
function nascar(list) {
  var timedOnes = {}, out = [];
  M.parseNascar(list).forEach(function (m) { timedOnes[m.slug] = m; });
  list.forEach(function (r) {
    var s = String(r.race_id);
    out.push(timedOnes[s] || dayOnly(s, String(r.track_name || r.race_name).trim(), String(r.date_scheduled || r.race_date).slice(0, 10), String(r.race_name || "Race").trim()));
  });
  return out;
}
var wec = [
  ["qatar", "Qatar 1812km", "2027-03-27"], ["imola", "6 Hours of Imola", "2027-04-11"],
  ["silverstone", "6 Hours of Silverstone", "2027-04-25"], ["spa", "6 Hours of Spa", "2027-05-15"],
  ["le-mans", "24 Hours of Le Mans", "2027-06-12"], ["sao-paulo", "6 Hours of São Paulo", "2027-07-11"],
  ["lone-star", "Lone Star Le Mans", "2027-09-12"], ["fuji", "6 Hours of Fuji", "2027-09-26"],
  ["bahrain", "8 Hours of Bahrain", "2027-11-06"]
].map(function (r) { return dayOnly(r[0], r[1], r[2], r[1]); });
var imsa = [
  ["daytona", "Rolex 24 at Daytona", "2027-01-30"], ["sebring", "12 Hours of Sebring", "2027-03-20"],
  ["long-beach", "Long Beach", "2027-04-17"], ["laguna-seca", "Laguna Seca", "2027-05-02"],
  ["detroit", "Detroit", "2027-06-05"], ["watkins-glen", "Six Hours of The Glen", "2027-06-27"],
  ["ctmp", "Canadian Tire Motorsport Park", "2027-07-11"], ["road-america", "Road America", "2027-08-08"],
  ["vir", "VIRginia International Raceway", "2027-08-22"], ["indianapolis", "Indianapolis", "2027-09-19"],
  ["road-atlanta", "Petit Le Mans", "2027-10-09"]
].map(function (r) { return dayOnly(r[0], r[1], r[2], r[1]); });
var supercars = [
  ["sydney", "Sydney", "2027-02-28"], ["tasmania", "Tasmania", "2027-03-14"], ["melbourne", "Melbourne", "2027-04-04"],
  ["christchurch", "Christchurch", "2027-05-09"], ["taupo", "Taupō", "2027-05-16"], ["darwin", "Darwin", "2027-06-20"],
  ["townsville", "Townsville", "2027-07-11"], ["perth", "Perth", "2027-08-08"], ["sandown", "Sandown 500", "2027-08-29"],
  ["the-bend", "The Bend 500", "2027-09-19"], ["bathurst", "Bathurst 1000", "2027-10-10"],
  ["gold-coast", "Gold Coast 500", "2027-10-24"], ["phillip-island", "Phillip Island 500", "2027-11-07"],
  ["adelaide", "Adelaide Grand Final", "2027-11-28"]
].map(function (r) { return dayOnly(r[0], r[1], r[2], "Race"); });
// IndyCar race start times (US Eastern: EST -05:00 on 7 Mar, EDT -04:00 after).
var indycar = [
  ["st-petersburg", "St. Petersburg", "2027-03-07T17:00:00Z"], ["phoenix", "Phoenix", "2027-03-14T01:00:00Z"],
  ["arlington", "Arlington", "2027-03-21T16:30:00Z"], ["barber", "Barber", "2027-04-04T17:00:00Z"],
  ["long-beach", "Long Beach", "2027-04-18T21:30:00Z"], ["kansas", "Kansas", "2027-05-08T19:00:00Z"],
  ["ims-road", "Indianapolis Road Course", "2027-05-15T18:00:00Z"], ["indy-500", "Indianapolis 500", "2027-05-30T14:00:00Z"],
  ["detroit", "Detroit", "2027-06-06T16:30:00Z"], ["gateway", "WWT Raceway", "2027-06-14T00:00:00Z"],
  ["road-america", "Road America", "2027-06-27T18:00:00Z"], ["mid-ohio", "Mid-Ohio", "2027-07-04T17:00:00Z"],
  ["barcelona", "Barcelona", "2027-07-18T15:00:00Z"], ["portland", "Portland", "2027-08-01T18:30:00Z"],
  ["markham", "Markham", "2027-08-15T16:00:00Z"], ["milwaukee-1", "Milwaukee Race 1", "2027-08-28T19:30:00Z"],
  ["milwaukee-2", "Milwaukee Race 2", "2027-08-29T17:00:00Z"], ["laguna-seca", "Laguna Seca", "2027-09-05T18:30:00Z"]
].map(function (r) { return timed(r[0], r[1], r[2]); });
var out = {
  year: 2027,
  generated: new Date().toISOString().replace(/\.\d+Z$/, "Z"),
  sources: {
    f1: "https://www.formula1.com/en/racing/2027",
    motogp: "https://www.motogp.com/en/calendar (api.motogp.pulselive.com); weekends without a session timetable yet are dates only",
    nascar: "https://cf.nascar.com/cacher/2027/race_list_basic.json (series_1, Cup)",
    nascar2: "https://cf.nascar.com/cacher/2027/race_list_basic.json (series_2, O'Reilly)",
    wec: "https://www.fiawec.com/en/news/fia-wec-reveals-nine-round-2027-calendar-as-series-expands/13598 (provisional, dates only)",
    imsa: "https://www.imsa.com/2027/schedule (provisional, dates only)",
    supercars: "https://en.wikipedia.org/wiki/2027_Supercars_Championship (provisional, dates only, last day of each event)",
    indycar: "https://en.wikipedia.org/wiki/2027_IndyCar_Series (provisional race start times)"
  },
  f1: testing.concat(base.f1.filter(function (m) { return m.slug !== "pre-season-testing"; })), motogp: motogp, nascar: nascar(nas.series_1), nascar2: nascar(nas.series_2),
  wec: wec, imsa: imsa, supercars: supercars, indycar: indycar
};
fs.writeFileSync(process.argv[5], JSON.stringify(out, null, 1) + "\n");
Object.keys(out).forEach(function (k) { if (Array.isArray(out[k])) console.log(k, out[k].length, out[k].filter(function (m) { return m.sessions[0].dateOnly; }).length + " date-only"); });
