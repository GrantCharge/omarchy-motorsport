---
title: Motorsport Model.js invariants, rule tests, speed and cut - Plan
type: refactor
date: 2026-12-26
artifact_contract: ce-unified-plan/v1
product_contract_source: ce-plan-bootstrap
execution: code
---

# Motorsport Model.js invariants, rule tests, speed and cut - Plan

## Goal Capsule

- Objective: Model.js has checked invariants, calendar-rule regression tests, a bar tick at least 100x faster than the 62.1 µs baseline, and at most 318 lines, with Panel.qml untouched.
- Means: tests first (KTD1), then a parse cache and rows memo (KTD2), then dead-code removal (KTD3).
- Authority: the user's chat instructions, then this plan, then current repo code.
- Stop conditions: stop and report if a baseline-green test can only pass by changing a Panel.qml call; a speed or size miss is allowed and is reported against baseline.
- Execution profile: one PR on branch stretch/motorsport-invariants-speed.
- Ships: the user. No push without the user's yes.

---

## Product Contract

### Summary

Four stretch goals on Model.js, in the user's order: invariants, rule tests, speed, size.

### Problem Frame

Panel.qml re-parses every meeting on each 25 s tick. The calendar rules live only in data and in people's heads. About 120 lines of Model.js are exports nothing calls.

### Requirements

Invariants
- R1. Each implicit invariant gets a seeded random-input property test in node --test that passes, or a recorded counterexample.

Rules
- R2. Calendar rules are tests: flagship series only, no support series, NASCAR Cup only, no Formula E, F1 preseason testing present, every session date in 2027.
- R3. The one past bug-fix commit gets a regression test.
- R4. Each R2 and R3 test fails on a deliberately broken copy.

Speed
- R5. The tick (barText + barLines + rows(8)) is at least 100x faster than 62.1 µs on the scratch bench, and repeat allMeetings calls with the same inputs return cached meetings.
- R6. Every call Panel.qml makes keeps its name, arguments and result shape.

Size
- R7. Model.js is at most 318 lines.
- R8. Tests stay at baseline: omarchy-motorsport all pass.

### Key Decisions

- Order is invariants, rule tests, speed, delete (session-settled: user-directed — chosen over speed-first: tests must guard the refactor).

### Success Criteria

Bench and line count beat the R5 and R7 thresholds, or the report states the best result reached.

### Scope Boundaries

- Racing.java (no Java runtime) and racing_calendar.py are out of scope.
- No new dependencies; node built-ins only.

---

## Planning Contract

- KTD1. Property tests use a small seeded PRNG in the test file, so failures replay from the printed seed.
- KTD2. Cache parsed meetings keyed by asset and cache object identity plus the series list; memo rows by (all, series, now floored to the minute, limit, raceOnly). Countdown already has minute resolution, so the memo cannot change output.
- KTD3. Delete only code with no caller in Panel.qml, BarWidget.qml, README.md, tools/, or tests, checked by grep before each cut.

### Assumptions

- The bench at the scratch path is a fair stand-in for the QML tick.
- Possible bug candidate: utc sign handling for "-00:30" offsets; U1 tests it and records the result.

---

## Implementation Units

### U1. Invariant property tests

- **Goal:** Prove or refute each implicit invariant.
- **Requirements:** R1.
- **Files:** tests/props.test.js (new).
- **Approach:** Seeded generators for ISO strings, offsets, sessions and meetings (KTD1).
- **Test Scenarios:** utc/iso round-trip; malformed input gives -1; parse never throws on garbage and returns sorted, non-empty meetings with sorted sessions; endOrDefault > start; lastEnd ≥ first start; race() is one of the meeting's sessions; live implies start ≤ now < endOrDefault; rows sorted live-first then by start and length ≤ limit; countdown never negative; "-00:30" sign.
- **Verification:** `node --test tests/` passes, or each failure is written up as a counterexample.

### U2. Calendar-rule and bug-fix regression tests

- **Goal:** Lock the user's calendar rules and the past fix.
- **Requirements:** R2, R3, R4.
- **Files:** tests/rules.test.js (new).
- **Approach:** Read calendar.json and SERIES; find the fix commit with `git log`; run each test once against a mutated temp copy and expect failure.
- **Test Scenarios:** a Formula E entry fails; a NASCAR Xfinity entry fails; a 2026 date fails; missing F1 testing fails; the reverted fix fails.
- **Verification:** All pass on the real tree; each fails on its mutant.

### U3. Parse cache and rows memo

- **Goal:** 100x faster tick.
- **Requirements:** R5, R6.
- **Files:** Model.js.
- **Approach:** KTD2.
- **Test Scenarios:** cached and uncached results deep-equal over random now values; a new cache object invalidates.
- **Verification:** bench shows tick ≤ 0.62 µs; both suites at baseline.

### U4. Dead-code removal

- **Goal:** Model.js ≤ 318 lines.
- **Requirements:** R7, R8.
- **Files:** Model.js, README.md if it names removed exports.
- **Approach:** KTD3, then compact what remains.
- **Test Scenarios:** Test expectation: none -- behavior-neutral; U1-U3 tests guard it.
- **Verification:** `wc -l Model.js` ≤ 318; both suites at baseline.

---

## Verification Contract

- `node --test tests/` in omarchy-motorsport: all pass.
- `node tests/bench.js`: tick ≤ 0.62 µs.
- `git diff --exit-code main -- Panel.qml BarWidget.qml calendar.json`: no change.
- `wc -l Model.js`: ≤ 318.

---

## Definition of Done

- R1-R8 met, or each miss reported with the best number reached.
- No abandoned helpers, mutant copies or temp files left in the repo.
- Branch committed locally; nothing pushed.

---

## Outside review

Reviewer: DeepSeek v4.1 Flash (Command Code). Verdict: rethink. Changes made:

- U3 cache: one last-call slot, no maps. Rows memo is valid while `t0 <= now < nextChange` (next session start or end after now), keyed by identity of `all`/`series` plus `limit`/`raceOnly`. A minute-floored memo was wrong at sub-minute boundaries.
- U1: `utc()` accepts out-of-range fields (month 13, hour 25) because Date.UTC rolls them over. Report as a counterexample to "malformed input gives -1". Round-trip props use whole-second, in-range generators.
- U1: feed props only `parse()` output; limit ≥ 0.
- U2: NASCAR support check needs an explicit rule from calendar.json (Cup race names/count), not slugs. Mutants run in a temp copy via an env-var path. R3 names commits aa404f6 and 9cd53a8.
- Added guards: ES5-only syntax in Model.js; cache returns the same object on a hit; every `m.X` that Panel.qml calls exists; golden snapshot of Panel calls before/after.
- Bench moved into the repo (tests/bench.js).
- R7 (≤ 318 lines) stays a stretch bar. No unsafe compaction; a miss is reported.

Dropped: omarchytv webtests from R8 (separate repo; Model.js changes do not reach it). Some "tautological prop" warnings: kept a few cheap ones as smoke checks.
