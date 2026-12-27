// Calendar rules + regressions for past fixes (aa404f6 "Remove Formula E", 9cd53a8 "Flagship series only").
// MODEL=<path to a Model.js copy> runs these against a mutant; calendar.json is read next to that model.
const test = require("node:test"); const assert = require("node:assert");
const fs = require("fs"); const path = require("path");
const MODEL = path.resolve(__dirname, process.env.MODEL || "../Model.js");
const M = require(MODEL);
const DIR = path.dirname(MODEL);
const SRC = fs.readFileSync(MODEL, "utf8");
const CAL = JSON.parse(fs.readFileSync(path.join(DIR, "calendar.json"), "utf8"));
const ids = M.SERIES.map((s) => s[0]);
const labels = M.SERIES.map((s) => s[1]);
const META = ["year", "generated", "sources"];

test("calendar series keys equal SERIES ids", () => {
  const keys = Object.keys(CAL).filter((k) => META.indexOf(k) < 0).sort();
  assert.deepStrictEqual(keys, ids.slice().sort());
  for (const id of ids) assert.ok(M.known(id), id);
});

test("flagship series only: exactly these 7", () => {
  assert.deepStrictEqual(ids.slice().sort(), ["f1", "imsa", "indycar", "motogp", "nascar", "supercars", "wec"]);
});

test("regression aa404f6: no Formula E anywhere", () => {
  assert.ok(ids.indexOf("fe") < 0);
  assert.ok(!labels.some((l) => /formula e/i.test(l)));
  assert.strictEqual(M.parseFePage, undefined);
  assert.ok(!/fiaformulae|Formula E|FE_PAGE/.test(SRC));
  assert.ok(!("fe" in CAL));
});

test("regression 9cd53a8: no support series (moto2, moto3, nascar2)", () => {
  for (const bad of ["moto2", "moto3", "nascar2"]) {
    assert.ok(ids.indexOf(bad) < 0, bad);
    assert.ok(!(bad in CAL), bad);
    assert.ok(SRC.indexOf('"' + bad + '"') < 0, bad + " in source");
  }
  assert.ok(!/O'Reilly|series_2|series_3/.test(SRC));
});

test("MotoGP sessions are premier-class codes only", () => {
  const ok = new Set(["FP1", "FP2", "Q1", "Q2", "SPR", "RACE"]);
  for (const m of CAL.motogp) for (const s of m.sessions) assert.ok(ok.has(s.code), m.slug + " " + s.code);
});

test("NASCAR is the Cup Series only", () => {
  assert.strictEqual(M.label("nascar"), "NASCAR Cup");
  const sers = SRC.match(/series_\d+/g) || [];
  assert.ok(sers.length > 0 && sers.every((s) => s === "series_1"));
  for (const m of CAL.nascar) assert.ok(!/xfinity|o'reilly|truck/i.test(m.name), m.name);
});

test("F1 pre-season testing is present (T1-T4)", () => {
  const t = CAL.f1.find((m) => /pre-season-testing/.test(m.slug));
  assert.ok(t, "testing meeting");
  assert.deepStrictEqual(t.sessions.map((s) => s.code).sort(), ["T1", "T2", "T3", "T4"]);
});

test("every session start parses and falls in 2027 UTC", () => {
  assert.strictEqual(CAL.year, 2027); assert.strictEqual(M.YEAR, 2027);
  const lo = Date.UTC(2027, 0, 1), hi = Date.UTC(2028, 0, 1);
  for (const id of ids) for (const m of CAL[id]) for (const s of m.sessions) {
    const t = M.utc(s.start);
    assert.ok(t >= lo && t < hi, id + " " + m.slug + " " + s.start);
    if (s.end) assert.ok(M.utc(s.end) >= t, id + " " + m.slug + " end<start");
  }
});

// Golden snapshot: what Panel.qml shows at fixed moments. Taken before the speed refactor.
const GOLDEN = path.join(__dirname, "fixtures", "golden.json");
function snapshot() {
  const asset = CAL, series = M.enabledSeries({ f1: true, motogp: true, nascar: true, wec: true, imsa: true, supercars: true, indycar: true });
  const all = M.allMeetings(asset, null, series), out = {};
  const nows = ["2026-12-27T00:00:00Z", "2027-02-25T10:30:00Z", "2027-03-07T05:00:00Z", "2027-05-24T16:00:00Z", "2027-07-04T12:00:00Z", "2027-11-28T13:30:00Z", "2028-01-02T00:00:00Z"];
  for (const iso of nows) {
    const now = M.utc(iso), r = {};
    for (const opts of [{}, { raceOnly: true }, { showCountdown: false, showSeriesLabel: false }]) {
      const k = JSON.stringify(opts);
      r[k] = { text: M.barText(all, series, now, opts), lines: M.barLines(all, series, now, opts) };
    }
    r.rows = M.rows(all, series, now, 6, false).map((x) => [x.series, x.code, x.event, x.name, x.start, x.end, x.live, x.dateOnly, M.rowCountdown(x, now)]);
    r.raceRows = M.rows(all, series, now, 6, true).map((x) => [x.series, x.code, x.event, x.start]);
    r.count = M.rows(all, series, now, 0, false).length;
    out[iso] = r;
  }
  return out;
}

test("golden snapshot of Panel output", () => {
  const got = JSON.parse(JSON.stringify(snapshot()));
  if (process.env.UPDATE_GOLDEN) fs.writeFileSync(GOLDEN, JSON.stringify(got, null, 1) + "\n");
  assert.deepStrictEqual(got, JSON.parse(fs.readFileSync(GOLDEN, "utf8")));
});

// Boundary: a session is live from start up to, not including, its end.
test("live window is [start, end)", () => {
  const [m] = M.parse([{ slug: "x", name: "X", sessions: [{ code: "RACE", start: "2027-06-01T10:00:00Z", end: "2027-06-01T12:00:00Z" }] }]);
  const s = m.sessions[0];
  assert.strictEqual(s.live(s.start - 1), false);
  assert.strictEqual(s.live(s.start), true);
  assert.strictEqual(s.live(s.endOrDefault() - 1), true);
  assert.strictEqual(s.live(s.endOrDefault()), false);
});

// Ordering: a live session comes before a date-only session that started earlier.
test("rows put live before an earlier date-only session", () => {
  const asset = { f1: [
    { slug: "d", name: "Day Event", sessions: [{ code: "T1", start: "2027-06-01T00:00:00Z", end: "2027-06-03T00:00:00Z", dateOnly: true }] },
    { slug: "l", name: "Live Event", sessions: [{ code: "RACE", start: "2027-06-01T10:00:00Z", end: "2027-06-01T12:00:00Z" }] }
  ] };
  const all = M.allMeetings(asset, null, ["f1"]);
  const r = M.rows(all, ["f1"], Date.UTC(2027, 5, 1, 11), 0, false);
  assert.deepStrictEqual(r.map((x) => [x.code, x.live]), [["RACE", true], ["T1", false]]);
});
