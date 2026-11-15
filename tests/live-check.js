// node tests/live-check.js — fetch every official source once with curl (as the
// plug-in does) and print the next session of each series. Needs the network.
const { execFile } = require("node:child_process");
const M = require("../Model.js");
const asset = require("../calendar.json");

const cache = {};
const series = M.SERIES.map((s) => s[0]);
function get(url) {
  return new Promise((resolve) => {
    execFile("curl", ["-fsSL", "--compressed", "--max-time", "15", "-A",
      "Mozilla/5.0 (X11; Linux x86_64) omarchy-motorsport", url],
      { maxBuffer: 64 * 1024 * 1024 }, (err, out) => {
        console.log((err ? "FAIL " : "ok   ") + url + (err ? "" : "  " + out.length + " bytes"));
        resolve(err ? "" : out);
      });
  });
}

M.refreshIfStale({
  series, asset, get,
  read: (id) => cache[id] || null,
  write: (id, meetings) => { cache[id] = { saved: Date.now(), meetings }; },
}).then(() => {
  const now = Date.now(), all = M.allMeetings(asset, cache, series);
  let bad = 0;
  for (const id of series) {
    const row = M.rows(all, [id], now, 1, false)[0];
    const from = cache[id] ? "live" : "none";
    if (!cache[id]) bad++;
    console.log(M.label(id).padEnd(16), from.padEnd(5),
      row ? `${row.event} | ${row.name} | ${M.whenLocal(row.start, false, row.dateOnly)} | ${M.rowCountdown(row, now)}` : "(no session to come)");
  }
  process.exit(bad ? 1 : 0);
});
