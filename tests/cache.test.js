// The caches must give the same answers as a plain, uncached recompute.
"use strict";
const test = require("node:test"), assert = require("node:assert");
const fs = require("fs"), path = require("path");
const MODEL = path.resolve(__dirname, process.env.MODEL || "../Model.js");
const M = require(MODEL);
const asset = JSON.parse(fs.readFileSync(path.join(path.dirname(MODEL), "calendar.json"), "utf8"));
const series = M.SERIES.map((s) => s[0]);

function mulberry32(a) { return function () { a |= 0; a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }

// The original rows logic, with no memo.
function refRows(all, ids, now, limit, raceOnly) {
  const out = [];
  for (const id of ids) for (const m of all[id] || []) {
    const r = M.race(m);
    if (m.lastEnd() <= now) continue;
    for (const s of m.sessions) {
      if (s.endOrDefault() <= now) continue;
      if (raceOnly && s !== r) continue;
      out.push({ series: id, label: M.label(id), event: M.shortName(m), code: s.code, name: s.name || s.code,
        start: s.start, end: s.endOrDefault(), live: !s.dateOnly && s.live(now), dateOnly: !!s.dateOnly });
    }
  }
  out.sort((a, b) => (a.live !== b.live ? (a.live ? -1 : 1) : a.start - b.start));
  return limit > 0 ? out.slice(0, limit) : out;
}

test("allMeetings gives the same object for the same inputs, a new one when they change", () => {
  const a = M.allMeetings(asset, null, series);
  assert.strictEqual(M.allMeetings(asset, null, series), a);
  assert.notStrictEqual(M.allMeetings(asset, {}, series), a);
  assert.notStrictEqual(M.allMeetings(asset, null, ["f1"]), a);
  const b = M.allMeetings(asset, null, series);
  assert.deepStrictEqual(Object.keys(b), series);
});

test("memoized rows match a plain recompute at every session edge and random times", () => {
  const all = M.allMeetings(asset, null, series);
  const edges = [];
  for (const id of series) for (const m of all[id]) for (const s of m.sessions) edges.push(s.start, s.endOrDefault(), m.lastEnd());
  const rnd = mulberry32(7), lo = Date.UTC(2026, 11, 1), hi = Date.UTC(2028, 0, 31);
  const times = [];
  for (let i = 0; i < 1500; i++) {
    const e = edges[Math.floor(rnd() * edges.length)];
    times.push(rnd() < 0.6 ? e + Math.floor(rnd() * 3) - 1 : lo + Math.floor(rnd() * (hi - lo)));
  }
  // A walk forward in small steps too, as the Panel timer does.
  for (let t = Date.UTC(2027, 2, 6); t < Date.UTC(2027, 2, 9); t += 60000) times.push(t);
  for (const t of times) for (const ro of [false, true]) for (const lim of [0, 1, 6]) {
    assert.deepStrictEqual(M.rows(all, series, t, lim, ro), refRows(all, series, t, lim, ro), `t=${t} ro=${ro} lim=${lim}`);
  }
});

test("callers cannot change the memo by editing the array they get", () => {
  const all = M.allMeetings(asset, null, series), t = Date.UTC(2027, 2, 10, 12);
  const r = M.rows(all, series, t, 0, false);
  const n = r.length;
  r.length = 0;
  assert.strictEqual(M.rows(all, series, t, 0, false).length, n);
});
