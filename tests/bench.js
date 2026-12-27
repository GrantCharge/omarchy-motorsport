// Micro-benchmark: node tests/bench.js  (MODEL=path to test another copy)
"use strict";
const fs = require("fs"), path = require("path");
const MODEL = path.resolve(__dirname, process.env.MODEL || "../Model.js");
const M = require(MODEL);
const DIR = path.dirname(MODEL);
const asset = JSON.parse(fs.readFileSync(path.join(DIR, "calendar.json"), "utf8"));
const fx = (f) => fs.readFileSync(path.join(__dirname, "fixtures", f), "utf8");
const ev = JSON.parse(fx("motogp-event.json")), nas = JSON.parse(fx("nascar.json")).series_1, wec = fx("wec.html");
const series = M.SERIES.map((s) => s[0]);
const now = Date.UTC(2027, 2, 10, 12);

function bench(name, fn) {
  for (let i = 0; i < 200; i++) fn(i);
  let n = 0, t0 = process.hrtime.bigint(), el = 0n;
  while (el < 300000000n) { for (let i = 0; i < 100; i++) fn(n++); el = process.hrtime.bigint() - t0; }
  console.log(name.padEnd(14), (Number(el) / 1000 / n).toFixed(3), "µs/op");
}

// Panel passes a new cache object only when it writes one; the asset never changes.
const cache = null;
bench("allMeetings", () => M.allMeetings(asset, cache, series));
const all = M.allMeetings(asset, cache, series);
// Panel's timer moves now forward; give each tick a new now (1 s steps).
bench("tick", (i) => {
  const t = now + i * 1000;
  M.barText(all, series, t, {}); M.barLines(all, series, t, {}); M.rows(all, series, t, 6, false);
});
bench("rows(all)", (i) => M.rows(all, series, now + i * 1000, 0, false));
bench("parseMotoGp", () => M.parseMotoGp(ev, "MGP"));
bench("parseNascar", () => M.parseNascar(nas));
bench("parseWecPage", () => M.parseWecPage(wec));
