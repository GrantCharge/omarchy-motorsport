// Mutant check: re-inject each past bug into a temp copy and prove the tests fail on it.
// Run: node tests/mutants.js   (exit 0 = every mutant was caught)
const fs = require("fs"); const path = require("path"); const os = require("os");
const { spawnSync } = require("child_process");
const ROOT = path.join(__dirname, "..");
const SRC = fs.readFileSync(path.join(ROOT, "Model.js"), "utf8");
const SERIES_END = '["indycar", "IndyCar"]';
if (SRC.indexOf(SERIES_END) < 0) { console.error("anchor missing: " + SERIES_END); process.exit(2); }

const MUTANTS = {
  "re-add Formula E (aa404f6)": (s) => s.replace(SERIES_END, SERIES_END + ', ["fe", "Formula E"]'),
  "re-add NASCAR O'Reilly (9cd53a8)": (s) => s.replace(SERIES_END, SERIES_END + ', ["nascar2", "NASCAR O\'Reilly"]'),
  "re-add Moto2 (9cd53a8)": (s) => s.replace(SERIES_END, SERIES_END + ', ["moto2", "Moto2"]'),
  "fetch series_2 again (9cd53a8)": (s) => s.replace('["nascar", "series_1"]', '["nascar", "series_1"], ["nascar2", "series_2"]'),
  "drop the live-first sort": (s) => s.replace("if (a.live !== b.live) return a.live ? -1 : 1;", ""),
  "end check off by one": (s) => s.replace("now < ", "now <= "),
};

let missed = 0;
for (const [name, fn] of Object.entries(MUTANTS)) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "mut-"));
  const mutated = fn(SRC);
  if (mutated === SRC) { console.log("SKIP (no change) " + name); missed++; continue; }
  fs.writeFileSync(path.join(dir, "Model.js"), mutated);
  fs.copyFileSync(path.join(ROOT, "calendar.json"), path.join(dir, "calendar.json"));
  const files = fs.readdirSync(__dirname).filter((f) => /\.test\.js$/.test(f)).map((f) => path.join(__dirname, f));
  const r = spawnSync(process.execPath, ["--test"].concat(files), { env: Object.assign({}, process.env, { MODEL: path.join(dir, "Model.js") }), encoding: "utf8" });
  const caught = r.status !== 0;
  if (!caught) missed++;
  console.log((caught ? "CAUGHT " : "MISSED ") + name);
  fs.rmSync(dir, { recursive: true, force: true });
}
console.log(missed ? missed + " mutant(s) not caught" : "all mutants caught");
process.exit(missed ? 1 : 0);
