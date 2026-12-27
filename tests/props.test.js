// Property tests: random inputs from a seeded generator, so a failure always replays.
// Set MODEL=/path/to/Model.js to run these against another copy (mutant checks).
const test = require("node:test");
const assert = require("node:assert");
const fs = require("fs");
const path = require("path");
const M = require(process.env.MODEL || "../Model.js");

const RUNS = 400;
const H = 3600_000, MIN = 60_000;
const Y0 = Date.UTC(2027, 0, 1), Y1 = Date.UTC(2028, 0, 1);
const CODES = ["FP1", "FP2", "FP3", "Q1", "Q2", "QUALI", "SQ", "SPR", "RACE", "TEST"];

function rng(seed) {
  let a = seed >>> 0;
  return function () {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const int = (r, lo, hi) => lo + Math.floor(r() * (hi - lo + 1));
const pick = (r, a) => a[Math.floor(r() * a.length)];
const wholeSec = (r) => Math.floor((Y0 + r() * (Y1 - Y0)) / 1000) * 1000;

function rawMeeting(r, i) {
  const n = int(r, 0, 6), base = wholeSec(r), sessions = [];
  for (let k = 0; k < n; k++) {
    const st = base + int(r, -48, 72) * H + int(r, 0, 59) * MIN;
    const kind = r();
    const end = kind < 0.3 ? null : kind < 0.4 ? "" : kind < 0.5 ? M.iso(st - H) : M.iso(st + int(r, 1, 300) * MIN);
    sessions.push(r() < 0.05 ? { code: "RACE", start: "bad" } :
      { code: pick(r, CODES), name: r() < 0.2 ? "" : "S" + k, start: M.iso(st), end, dateOnly: r() < 0.1 });
  }
  return { slug: "m" + i, name: r() < 0.3 ? "Place " + i + " GP" : "Place " + i, sessions };
}
function world(r) {
  const all = {}, series = M.SERIES.map((s) => s[0]).filter(() => r() < 0.7);
  for (const id of series) {
    const raw = [];
    for (let i = int(r, 0, 8); i > 0; i--) raw.push(rawMeeting(r, i));
    all[id] = M.parse(raw);
  }
  return { all, series };
}
function forAll(name, fn) {
  test(name, () => {
    for (let seed = 1; seed <= RUNS; seed++) {
      try { fn(rng(seed)); } catch (e) { e.message = `seed ${seed}: ${e.message}`; throw e; }
    }
  });
}

// --- time strings ---
forAll("iso and utc round-trip whole seconds", (r) => {
  const t = wholeSec(r);
  assert.strictEqual(M.utc(M.iso(t)), t);
  assert.match(M.iso(t), /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}Z$/);
});
forAll("utc offset +HH:MM is the same instant as Z minus the offset", (r) => {
  const t = wholeSec(r), h = int(r, 0, 14), m = pick(r, [0, 30, 45]), sign = r() < 0.5 ? 1 : -1;
  const local = M.iso(t + sign * (h * H + m * MIN)).slice(0, 19);
  const off = (sign < 0 ? "-" : "+") + String(h).padStart(2, "0") + (r() < 0.5 ? ":" : "") + String(m).padStart(2, "0");
  assert.strictEqual(M.utc(local + off), t);
});
forAll("utc gives -1 for short or malformed strings", (r) => {
  const good = M.iso(wholeSec(r));
  assert.strictEqual(M.utc(good.slice(0, int(r, 0, 18))), -1);
  const i = int(r, 0, good.length - 2);
  assert.strictEqual(M.utc(good.slice(0, i) + "x" + good.slice(i + 1)), -1);
  assert.strictEqual(M.utc(null), -1);
});
test("COUNTEREXAMPLE: utc accepts out-of-range fields and rolls them over", () => {
  // Found by search: the regex checks digit count only, and Date.UTC rolls month 13 and hour 25 over.
  // Recorded as a finding, not fixed: every source sends valid fields, and a fix changes behavior.
  assert.strictEqual(M.iso(M.utc("2027-13-40T25:61:61Z")), "2028-02-10T02:02:01Z");
});

// --- parse ---
forAll("parse output is clean and sorted", (r) => {
  const { all } = world(r);
  for (const list of Object.values(all)) {
    for (let i = 0; i < list.length; i++) {
      const m = list[i];
      assert.ok(m.sessions.length > 0, "no empty meeting");
      if (i) assert.ok(list[i - 1].sessions[0].start <= m.sessions[0].start, "meetings by first start");
      for (let k = 0; k < m.sessions.length; k++) {
        const s = m.sessions[k];
        assert.ok(s.start >= 0 && s.end >= 0, "no negative times");
        assert.ok(s.endOrDefault() > s.start, "every session has length");
        if (k) assert.ok(m.sessions[k - 1].start <= s.start, "sessions by start");
      }
      assert.strictEqual(m.lastEnd(), m.sessions[m.sessions.length - 1].endOrDefault());
      const rc = M.race(m);
      assert.ok(m.sessions.includes(rc), "race is one of the sessions");
      if (m.sessions.some((s) => s.code === "RACE")) assert.strictEqual(rc.code, "RACE");
    }
  }
});
forAll("parse is idempotent through iso", (r) => {
  const { all } = world(r);
  for (const list of Object.values(all)) {
    const again = M.parse(list.map((m) => ({ slug: m.slug, name: m.name, sessions: m.sessions.map((s) =>
      ({ code: s.code, name: s.name, start: M.iso(s.start), end: s.end ? M.iso(s.end) : null, dateOnly: s.dateOnly })) })));
    assert.deepStrictEqual(JSON.parse(JSON.stringify(again)), JSON.parse(JSON.stringify(list)));
  }
});

// --- rows and the bar ---
forAll("rows: only future or live, live first, then by start", (r) => {
  const { all, series } = world(r), now = wholeSec(r) + int(r, 0, 59) * 1000;
  const raceOnly = r() < 0.3, out = M.rows(all, series, now, 0, raceOnly);
  for (let i = 0; i < out.length; i++) {
    const x = out[i];
    assert.ok(x.end > now, "row has not ended");
    assert.ok(series.includes(x.series));
    assert.strictEqual(x.label, M.label(x.series));
    assert.ok(!(x.live && x.dateOnly), "date-only rows are never live");
    if (!x.dateOnly) assert.strictEqual(x.live, x.start <= now && now < x.end);
    if (i) {
      const p = out[i - 1];
      assert.ok(p.live || !x.live, "live rows first");
      if (p.live === x.live) assert.ok(p.start <= x.start, "then by start");
    }
  }
});
forAll("rows: limit gives a prefix, raceOnly gives a subset", (r) => {
  const { all, series } = world(r), now = wholeSec(r);
  const full = M.rows(all, series, now, 0, false), k = int(r, 1, 6);
  assert.deepStrictEqual(M.rows(all, series, now, k, false), full.slice(0, k));
  const key = (x) => x.series + "|" + x.event + "|" + x.code + "|" + x.start;
  const keys = new Set(full.map(key));
  for (const x of M.rows(all, series, now, 0, true)) assert.ok(keys.has(key(x)));
});
forAll("rows: a session counted at now is gone after it ends", (r) => {
  const { all, series } = world(r), now = wholeSec(r);
  const first = M.rows(all, series, now, 1, false)[0];
  if (!first) return;
  const later = M.rows(all, series, first.end, 0, false);
  assert.ok(!later.some((x) => x.series === first.series && x.start === first.start && x.code === first.code));
});
forAll("barText and barLines agree with the first row", (r) => {
  const { all, series } = world(r), now = wholeSec(r), raceOnly = r() < 0.3;
  const opts = { raceOnly, showCountdown: r() < 0.7, showSeriesLabel: r() < 0.7 };
  const first = M.rows(all, series, now, 1, raceOnly)[0], text = M.barText(all, series, now, opts);
  const lines = M.barLines(all, series, now, opts);
  if (!first) { assert.strictEqual(text, "no races"); assert.deepStrictEqual(lines, []); return; }
  if (first.live) { assert.ok(text.startsWith("\u25CF live ")); assert.strictEqual(lines[1], "\u25CF"); }
  else assert.ok(text.includes(first.event));
  assert.ok(lines.length >= 1 && lines.length <= 2 && lines[0].length <= 3);
});

// --- countdown and settings ---
forAll("countdown: shape and order", (r) => {
  const a = int(r, -10 * MIN, 40 * 24 * H), b = a + int(r, 0, 5 * 24 * H);
  const re = /^(\d+d \d{2}h|\d+h \d{2}m|\d+m)$/;
  assert.match(M.countdown(a), re);
  const mins = (s) => { const n = s.match(/\d+/g).map(Number); return /d/.test(s) ? n[0] * 1440 + n[1] * 60 : /h/.test(s) ? n[0] * 60 + n[1] : n[0]; };
  assert.ok(mins(M.countdown(a)) <= mins(M.countdown(b)), "never counts up as time grows");
  assert.ok(mins(M.countdown(a)) >= 0);
});
forAll("enabledSeries: known ids, in SERIES order, F1 and MotoGP by default", (r) => {
  const ids = M.SERIES.map((s) => s[0]), settings = {};
  for (const id of ids) if (r() < 0.7) settings[id] = pick(r, [true, false, "true", "false", 1, 0, null, undefined]);
  const out = M.enabledSeries(settings);
  assert.deepStrictEqual(out, ids.filter((id) => out.includes(id)));
  for (const id of ids) {
    const v = settings[id];
    const on = v == null ? id === "f1" || id === "motogp" : v === true || v === "true" || v === 1;
    assert.strictEqual(out.includes(id), on, id);
  }
});

// --- guards ---
const src = fs.readFileSync(process.env.MODEL || path.join(__dirname, "../Model.js"), "utf8");
test("Model.js stays plain ES5 (the QML engine runs it)", () => {
  const code = src.replace(/\/\*[\s\S]*?\*\//g, "").replace(/\/\/.*$/gm, "").replace(/"(?:\\.|[^"\\])*"/g, '""');
  for (const bad of [/\blet\s/, /\bconst\s/, /=>/, /\bclass\s/, /\bnew (Weak)?Map\b/, /\bnew Set\b/, /`/]) assert.doesNotMatch(code, bad);
});
test("every Model call in Panel.qml and BarWidget.qml exists", () => {
  for (const f of ["Panel.qml", "BarWidget.qml"]) {
    const qml = fs.readFileSync(path.join(__dirname, "..", f), "utf8");
    for (const [, name] of qml.matchAll(/\bm\.([A-Za-z_]\w*)/g)) assert.ok(name in M, f + ": m." + name);
  }
});
