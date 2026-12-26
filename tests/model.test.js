// node --test tests/ — the calendar rules and parsers, without Omarchy.
const test = require("node:test");
const assert = require("node:assert");
const fs = require("fs");
const path = require("path");
const M = require("../Model.js");

const asset = () => JSON.parse(fs.readFileSync(path.join(__dirname, "../calendar.json"), "utf8"));
const fixture = (name) => fs.readFileSync(path.join(__dirname, "fixtures", name), "utf8");
const H = 3600_000;

function meeting(name, sessions) {
  return { slug: name.toLowerCase(), name, sessions };
}
const T0 = M.utc("2026-11-20T10:00:00Z");
const sample = {
  f1: M.parse([meeting("Las Vegas GP", [
    { code: "FP1", name: "Practice 1", start: "2026-11-20T12:00:00Z", end: "2026-11-20T13:00:00Z" },
    { code: "RACE", name: "Race", start: "2026-11-22T04:00:00Z" },
  ])]),
  motogp: M.parse([meeting("Valencia GP", [
    { code: "FP1", name: "Free Practice Nr. 1", start: "2026-11-20T09:45:00Z", end: "2026-11-20T10:30:00Z" },
    { code: "RACE", name: "Race", start: "2026-11-22T13:00:00Z" },
  ])]),
};

test("time strings in every offset form", () => {
  const t = M.utc("2026-11-22T04:00:00Z");
  assert.strictEqual(t, M.utc("2026-11-21T20:00:00-08:00"));
  assert.strictEqual(t, M.utc("2026-11-22T05:00:00+01:00"));
  assert.strictEqual(M.utc("tomorrow"), -1);
  assert.strictEqual(M.iso(t), "2026-11-22T04:00:00Z");
});

test("F1 and MotoGP are on by default; each series can be switched", () => {
  assert.deepStrictEqual(M.enabledSeries({}), ["f1", "motogp"]);
  assert.deepStrictEqual(M.enabledSeries(null), ["f1", "motogp"]);
  assert.deepStrictEqual(M.enabledSeries({ f1: false, wec: true }), ["motogp", "wec"]);
  assert.deepStrictEqual(M.enabledSeries({ f1: false, motogp: false }), []);
  assert.strictEqual(M.enabledSeries({ nascar: true, wec: true, imsa: true, supercars: true, indycar: true }).length, 7);
  assert.ok(M.enabledSeries({ moto2: true, moto3: true, nascar2: true, truck: true, fe: true }).every((id) => ["f1", "motogp"].includes(id)), "support series and Formula E are gone");
});

test("countdown is at minute resolution", () => {
  assert.strictEqual(M.countdown(9 * 24 * H + 2 * H), "9d 02h");
  assert.strictEqual(M.countdown(5 * H + 7 * 60_000), "5h 07m");
  assert.strictEqual(M.countdown(59_000), "1m");
  assert.strictEqual(M.countdown(42 * 60_000), "42m");
  assert.strictEqual(M.countdown(-5), "0m");
});

test("a live session comes first and shows in the bar", () => {
  const series = ["f1", "motogp"];
  const rows = M.rows(sample, series, T0, 0, false);
  assert.strictEqual(rows.length, 4);
  assert.ok(rows[0].live);
  assert.strictEqual(rows[0].series, "motogp");
  assert.strictEqual(rows[1].code, "FP1");
  assert.strictEqual(rows[1].series, "f1");
  assert.strictEqual(M.barText(sample, series, T0, {}), "● live MotoGP Free Practice Nr. 1");
  assert.strictEqual(M.rowCountdown(rows[0], T0), "live");
  assert.deepStrictEqual(M.barLines(sample, series, T0, {}), ["Mot", "●"]);
});

test("the bar shows series, short event name and countdown", () => {
  const series = ["f1"];
  assert.strictEqual(M.barText(sample, series, T0, {}), "F1 Las Vegas 2h 00m");
  assert.strictEqual(M.barText(sample, series, T0, { showCountdown: false }), "F1 Las Vegas");
  assert.strictEqual(M.barText(sample, series, T0, { showSeriesLabel: false }), "Las Vegas 2h 00m");
  assert.strictEqual(M.barText(sample, series, T0, { raceOnly: true }), "F1 Las Vegas 1d 18h");
  assert.deepStrictEqual(M.barLines(sample, series, T0, {}), ["F1", "2h"]);
});

test("a session with no end time lasts two hours", () => {
  const raceStart = M.utc("2026-11-22T04:00:00Z");
  assert.strictEqual(M.barText(sample, ["f1"], raceStart + H, {}), "● live F1 Race");
  assert.strictEqual(M.barText(sample, ["f1"], raceStart + 2 * H + 1, {}), "no races");
});

test("no series, no data and a row limit", () => {
  assert.strictEqual(M.barText({}, [], T0, {}), "no races");
  assert.deepStrictEqual(M.barLines({}, [], T0, {}), []);
  assert.strictEqual(M.rows(sample, ["f1", "motogp"], T0, 3, false).length, 3);
  assert.strictEqual(M.rows(sample, ["f1", "motogp"], T0, 0, true).length, 2);
});

test("local time in 24 hour and 12 hour style", () => {
  const t = new Date(2026, 10, 22, 17, 5).getTime();
  assert.strictEqual(M.whenLocal(t, false, false), "sun 22 nov 17:05");
  assert.strictEqual(M.whenLocal(t, true, false), "sun 22 nov 5:05 pm");
  assert.strictEqual(M.whenLocal(new Date(2026, 10, 22, 0, 30).getTime(), true, false), "sun 22 nov 12:30 am");
});

test("the cache wins over the bundled calendar", () => {
  const a = asset();
  const cached = { f1: { saved: 1, meetings: [meeting("Test GP", [{ code: "RACE", name: "Race", start: "2026-12-30T10:00:00Z" }])] } };
  const all = M.allMeetings(a, cached, ["f1", "motogp"]);
  assert.strictEqual(all.f1.length, 1);
  assert.strictEqual(all.f1[0].name, "Test GP");
  assert.ok(all.motogp.length > 10);
  assert.ok(M.allMeetings(a, null, ["f1"]).f1.length > 20);
  assert.strictEqual(M.allMeetings(a, { f1: { saved: 1, meetings: [] } }, ["f1"]).f1.length, a.f1.length);
});

test("MotoGP feed gives each class its own weekend", () => {
  const ev = JSON.parse(fixture("motogp-event.json"));
  for (const cls of ["MGP", "MT2", "MT3"]) {
    const a = M.parseMotoGp(ev, cls);
    assert.strictEqual(a.length, 1, cls);
    assert.strictEqual(a[0].sessions[a[0].sessions.length - 1].code, "RACE", cls);
  }
});

test("NASCAR feed keeps practice, qualifying and the race", () => {
  const d = JSON.parse(fixture("nascar.json"));
  for (const k of ["series_1", "series_2"]) {
    const a = M.parseNascar(d[k]);
    assert.strictEqual(a.length, 2, k);
    for (const meet of a) for (const s of meet.sessions) assert.ok(/^(P\d|QUALI|RACE)$/.test(s.code));
  }
});

test("a date-only race shows the day, and no countdown", () => {
  const data = { nascar: M.parse([{ slug: "1", name: "Daytona", sessions: [
    { code: "RACE", name: "Race", start: "2027-02-14T00:00:00Z", end: "2027-02-15T00:00:00Z", dateOnly: true }
  ] }]) };
  const before = data.nascar[0].sessions[0].start - 24 * H;
  const row = M.rows(data, ["nascar"], before, 1, false)[0];
  assert.ok(row.dateOnly);
  assert.strictEqual(M.rowCountdown(row, before), "");
  assert.strictEqual(M.whenLocal(row.start, false, true), "sun 14 feb");
});

test("WEC page gives the rounds", () => {
  const a = M.parseWecPage(fixture("wec.html"));
  assert.strictEqual(a.length, 9);
  assert.strictEqual(a[0].name, "Qatar 1812km");
});

test("a refresh fetches only stale, chosen series, once per URL", async () => {
  const urls = [];
  const cache = {};
  const now = M.utc("2026-11-16T00:00:00Z");
  const io = {
    now, series: ["motogp"], asset: asset(),
    read: (id) => cache[id] || null,
    write: (id, meetings) => { cache[id] = { saved: now, meetings }; },
    get: (url) => { urls.push(url); return Promise.resolve(""); },
  };
  await M.refreshIfStale(io);
  assert.ok(urls.length >= 1);
  assert.strictEqual(new Set(urls).size, urls.length, "no URL is fetched twice");
  assert.ok(urls.every((u) => u.indexOf("api.motogp.pulselive.com") > 0), "only the MotoGP host");
  assert.deepStrictEqual(cache, {}, "an empty answer writes nothing");

  // Fresh data: nothing is fetched.
  urls.length = 0;
  for (const id of io.series) cache[id] = { saved: now, meetings: io.asset.motogp };
  await M.refreshIfStale(io);
  assert.strictEqual(urls.length, 0);

  // 7 hours later the data is stale again.
  io.now = now + 7 * H;
  await M.refreshIfStale(io);
  assert.ok(urls.length >= 1);
});

test("the F1 page is asked for the year of the next meeting", async () => {
  const urls = [];
  await M.refreshIfStale({
    now: M.utc("2027-11-15T00:00:00Z"), series: ["f1"], asset: asset(),
    read: () => null, write: () => {},
    get: (url) => { urls.push(url); return Promise.resolve(""); },
  });
  assert.deepStrictEqual(urls, ["https://www.formula1.com/en/racing/2027/las-vegas"]);
});

test("F1 pre-season testing comes first, as four days with no countdown", async () => {
  const a = asset();
  assert.strictEqual(a.f1.length, 25, "24 Grands Prix and the test");
  assert.strictEqual(a.f1[0].slug, "pre-season-testing");
  assert.deepStrictEqual(a.f1[0].sessions.map((s) => s.name), ["Day 1", "Day 2", "Day 3", "Day 4"]);
  const now = M.utc("2027-02-20T12:00:00Z");
  const f1 = { f1: M.parse(a.f1) };
  const row = M.rows(f1, ["f1"], now, 1, false)[0];
  assert.ok(row.dateOnly);
  assert.strictEqual(M.rowCountdown(row, now), "");
  const urls = [];
  await M.refreshIfStale({
    now, series: ["f1"], asset: a, read: () => null, write: () => {},
    get: (url) => { urls.push(url); return Promise.resolve(""); },
  });
  assert.deepStrictEqual(urls, ["https://www.formula1.com/en/racing/2027/pre-season-testing"]);
});

test("an F1 refresh keeps the test days date-only", async () => {
  const page = '{"sessionType":"Race","description":"Race","startTime":"2027-03-14T18:00:00","endTime":"2027-03-14T20:00:00","gmtOffset":"+03:00"}';
  let saved = null;
  await M.refreshIfStale({
    now: M.utc("2027-03-01T00:00:00Z"), series: ["f1"], asset: asset(), read: () => null,
    write: (k, v) => { saved = v; }, get: () => Promise.resolve(page),
  });
  assert.ok(saved, "the Bahrain page was read");
  assert.strictEqual(saved[0].slug, "pre-season-testing");
  assert.ok(saved[0].sessions.every((s) => s.dateOnly));
  assert.strictEqual(saved[1].sessions[0].start, "2027-03-14T15:00:00Z");
});

test("the manifest matches the code", () => {
  const man = JSON.parse(fs.readFileSync(path.join(__dirname, "../manifest.json"), "utf8"));
  assert.strictEqual(man.schemaVersion, 1);
  assert.ok(!/^omarchy\./.test(man.id));
  assert.ok(!(man.omarchy && man.omarchy.clonedFrom), "clonedFrom must be gone before publishing");
  assert.deepStrictEqual(man.kinds, ["bar-widget"]);
  assert.ok(fs.existsSync(path.join(__dirname, "..", man.entryPoints.barWidget)));
  const keys = man.barWidget.schema.map((s) => s.key);
  for (const s of M.SERIES) assert.ok(keys.includes(s[0]), s[0] + " has a setting");
  for (const k of keys) assert.ok(k in man.barWidget.defaults, k + " has a default");
  for (const f of ["BarWidget.qml", "Panel.qml"]) {
    const qml = fs.readFileSync(path.join(__dirname, "..", f), "utf8");
    assert.ok(qml.includes('moduleName: "' + man.id + '"'), f + " uses the manifest id");
    assert.strictEqual((qml.match(/{/g) || []).length, (qml.match(/}/g) || []).length, f + " braces balance");
  }
});
