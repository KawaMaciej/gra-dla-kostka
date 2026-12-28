# ANALYSIS 2 — re-review after cleanup + etap9 patch

> Generated 2026-12-27 (evening), state: working tree on top of `main` (patch 8) + `etap9-patch.patch`.
> Verified: typecheck **clean** (after one repair below), tests **108/113 pass, 5 fail** (details in §3).
> Previous report: `ANALYSIS.md`.

---

## 1. What changed since ANALYSIS.md

### Cleanup applied (approved, done)
- Deleted `src/tracks/TrackProjection.ts` (dead, 105 lines).
- Trimmed `src/utils/MathUtils.ts`: 13 exports → 3 (`clamp`, `formatClock`, and `seededRandom` re-added — see below).
- Deleted 8 debug scripts (`check-svg*.mjs`, `debug_offtrack1-6.mjs`).
- Removed deps: `dompurify`, `@types/dompurify`, `svg-path-parser`, `@types/svg-path-parser`.
  **The project now has zero runtime dependencies** — only dev tooling (typescript, vite, tsx, playwright).

### etap9 patch (new, applied to working tree by another session)
Touch: `src/core/Game.ts` (+43), `src/race/PitStops.ts` (+26), `src/physics/PhysicsEngine.ts` (+4), 7 test files.

What it does:
1. **Deterministic race seeding** — `GameOptions.seed`, `Game.rollRace()`: each race rolls a per-driver "form" (±1.5 % corner-grip multiplier, `RACE_FORM_SPREAD`) from a seed; `game.seed` getter exposes it; `restart()` re-rolls with `Math.random`. Tests pass `TEST_SEED = 1`.
2. **Pit return rule changed** — `canSwitchToFast`: a serviced car may switch back to the fast lane as soon as it leaves its own box (`pitBoxS + BOX_TOLERANCE_M + 2`) instead of waiting for the end of the merge zone; new blocking window around work-lane cars (`RETURN_CLEARANCE_M = 40` ahead, `PIT_QUEUE_GAP_M` behind).
3. **`PIT_ENTRY_DECEL` 30 → 12 m/s²** — gentler braking before pit entry.
4. **`queueCap` improvement** — caps also by the leading car's *current* stopping distance, not just the prediction (prevents two stopped cars blocking each other).
5. **PhysicsEngine projection hint** — `frame.project(x, y, rt.index)` when in pit lane; fixes a real bug where global projection near the entry snapped to a far fragment of the loop (car stood still).

### ⚠ Conflict between the two workstreams (repaired)
`etap9-patch.patch` was authored against the **pre-cleanup** `MathUtils.ts` and re-introduced
`import { clamp, seededRandom }` in `Game.ts:29` — but the cleanup had deleted `seededRandom`.
Result: `tsc` failed with TS2305. **Repair applied:** `seededRandom` re-added to `MathUtils.ts`
(it is used again, so it is no longer dead code). Typecheck now clean.

Process issue this exposes: patches are gitignored (`*.patch` in `.gitignore`), so a second
workstream's changes are invisible to `git status`; `PROJECT_STATE.md` was **not** updated for
etap9 and there is no `RAPORT_ETAP9.md`. Two sessions editing in parallel without a shared
state file will keep producing conflicts like this.

---

## 2. Assessment of the etap9 changes

| Change | Verdict |
|---|---|
| Seed / `GameOptions` | Good idea (testability, replay). Gaps below. |
| Form ±1.5 % corner only | Asymmetric — "day form" should plausibly affect braking/consistency too; currently only `corner` factor. |
| Pit return rule + `RETURN_CLEARANCE_M` | Plausible intent, but see failures §3.3–3.5 — it introduces real pit-lane contacts (Monza, deterministic at seed 1) and the work-lane blocking window `[-14 m, +40 m]` risks a deadlock if a car stops permanently on the work lane (races did finish in tests, but watch this). |
| `PIT_ENTRY_DECEL` 30→12 | Behavior change with no test/doc update; a test hardcodes the old value (§3.2). Also lengthens the required approach — `PIT_APPROACH_M = 300` still covers it (cap formula uses the same constant), OK. |
| `queueCap` current-speed cap | Sound fix. |
| Projection hint in pit lane | Real bug fix, good. |

Seed gaps:
- **3 test files still construct `Game` without a seed** → random form → flaky race assertions:
  `scripts/physics.test.ts:182`, `scripts/pit-lanes.test.ts:110`, `scripts/tracks.test.ts:105`.
- `App.ts:123` creates the game unseeded (fine for demo) but never uses `game.seed` — no way to
  replay or share a race; season rounds don't record the seed.

---

## 3. Failing tests (5) and how to repair each

| # | Test | Failure | Root cause | Repair |
|---|---|---|---|---|
| 3.1 | `pit-lanes.test.ts:82` "powrót: …wraca na pas szybki dopiero za strefą zmiany" | `canSwitchToFast` returns true at `pitS = boxS+20`, test expects false | **Stale test** — encodes the OLD rule (wait for `fastStopS`); etap9 deliberately changed it to "leave own box → return" | Rewrite the test to the new rule (assert false *before* leaving the box, true after), or revert the behavior — author's decision |
| 3.2 | `pit-tyres.test.ts:111` "limit hamowania przed wjazdem…" | expects `sqrt(v² + 2·30·0.5)`, constant is now 12 | **Stale test** — hardcodes literal `30` instead of importing `PIT_ENTRY_DECEL` | Use the imported constant in the assertion |
| 3.3 | `pit-lanes.test.ts` race circuit-01 | 4 pit-lane contacts (expected 0) | Unseeded game (§2) + likely real regression from the new return rule | Seed the test (`{ seed: TEST_SEED }`), re-run; if contacts persist, debug pit-phase transitions |
| 3.4 | `pit-lanes.test.ts` race circuit-02 | pit-lane contacts | Same as 3.3 | Same as 3.3 |
| 3.5 | `f1-tracks.test.ts:47` race circuit-03 (Monza) | 1 pit-lane contact, **seeded** → deterministic | **Real regression** from etap9's pit-return/decel changes on Monza's layout (circuit-04 passes) | Reproduce with seed 1, log `pitPhase`/`pitLane`/contacts around entry–exit zones; adjust `RETURN_CLEARANCE_M` / return rule |

Note: 3.1 and 3.2 are "test lagged behind an intentional behavior change"; 3.5 is the one that
looks like a genuine bug in the new logic.

---

## 4. Repair plan (ordered)

1. ~~Restore `seededRandom`~~ — **done**, typecheck clean.
2. ~~Seed the three remaining unseeded `new Game(...)` calls~~ — **done**: `TEST_SEED = 1` in
   physics, pit-lanes, tracks.
3. ~~Update the two stale tests (3.1, 3.2)~~ — **done**: braking assertion uses imported
   `PIT_ENTRY_DECEL`; "powrót" test rewritten to etap9's rule plus the new windows (see §7).
4. ~~Debug the Monza contact (3.5)~~ — **done**: two real merge conflicts found and fixed in
   `canSwitchToFast` (§7).
5. ~~Re-run the full suite, then `npm run build`~~ — **done**: **113/113 pass**, typecheck clean, build ✓.
6. Process hygiene: write `RAPORT_ETAP9.md`, update `PROJECT_STATE.md` (§20), and commit the
   working tree — right now ~600 lines of changes sit uncommitted on top of patch 8.
7. Optional: surface `game.seed` in the UI (show seed, "replay this race" button) and store the
   seed per season round.

---

## 5. Weakness list — updated status (from ANALYSIS.md)

| # | Weakness | Status |
|---|---|---|
| 1 | No DNF/timeout; `Season.recordRace` can record partial/empty results | **Resolved (etap 10)** — retirement triggers: catastrophic hit ≥ 40 m/s closing, techCondition < 0.65, stuck < 1 m/s for 20 s; `raceResult()` + `recordRace(order, dnf)` with full-coverage validation. See `RAPORT_ETAP10.md` |
| 2 | Pit-lane coordinate scales mixed (`pitS` vs `pitBoxS`), `WORK_ZONE_HALF_M` duplication | **Resolved (etap 11)** — `WORK_ZONE_HALF_M` derived from `BOX_SLOTS × BOX_SLOT_M` in `PitLanes.ts` (re-exported from `PitStops`); `queueCap` rewritten in pure pit-lane scale; scale semantics documented on `PitLaneLayout` / `CarState.pitS` / `mapToMain`. See `RAPORT_ETAP11.md` |
| 3 | `Game.ts` god object | **Worse** — 563 → ~606 lines; seed/rollRace logic added there |
| 4 | Dead code & unused data model | **Mostly resolved** (TrackProjection, MathUtils, deps, debug scripts). Still unused: driver attributes `pace`/`consistency`/`reaction`/`riskTolerance`/`wetWeatherSkill`, car-spec `referenceSpeed`/`aeroConfig`/`coolingEfficiency`, `sanitizeCarSpec`, `buildAllTracks`, DRS/safety-car types, hardcoded weather |
| 5 | No config layer; conflicting fuel models (1.8 vs 2.6 kg/lap; UI hardcodes 110) | **Partially resolved (etap 12)** — central `src/config/settings.ts` (race form, damage/DNF, pit stop times, fuel) wired into Game/PitStops/GameState/DriverPanel; fuel capacity single-sourced. Remaining: refuel target still a flat 2.6 kg/lap vs per-meter burn in physics; app-level settings (persistence, seed UI) not created |
| 6 | Track re-rendered every frame; per-frame/per-tick allocations | **Still open** |
| 7 | Physics smells (per-tick impulse, world-space friction, no reverse at standstill) | **Still open** |
| 8 | TrackLoader/Builder smells (DOMParser stub, silent command skip, validation discarded in App) | **Still open** |
| 9 | Inconsistent patterns (naming, error styles, stale comments) | **Still open** |
| 10 | Test/repo hygiene (no lint/format/CI, `scripts/` not typechecked, `(game as any)` ×12, `dist/` committed, `.patch` files at root) | **Still open + new**: parallel-session workflow without shared state caused the TS2305 break; patches gitignored so changes are invisible in git |
| 11 | UI depth (gaps to leader not displayed, no persistence) | **Still open** |

---

## 6. Future additions (unchanged from ANALYSIS.md, still valid)

**Near-term:** ~~DNF + result validation~~ (done, etap 10) → ~~pit-scale unification~~ (done, etap 11) → offscreen track cache →
config layer → ESLint/Prettier + CI (test + typecheck + build) → test seam on `Game` instead of
`(game as any)`.

**Feature-level:** make unused driver attributes matter (form system from etap9 is a foothold —
extend it to braking and to `pace`/`consistency`); race strategy layer (decision D1 in
`DECYZJE.md`); manager gameplay (pre-race setup, driver swaps, IndexedDB persistence);
safety car / DRS; time gaps in leaderboard; seed display/replay (new, from etap9).

---

## 7. Repair log — failing tests fixed (2026-12-27)

**Result: 113/113 tests pass, typecheck clean, `npm run build` ✓.**

### Stale tests (3.1, 3.2)
- `pit-tyres.test.ts`: braking-distance assertion now uses the imported `PIT_ENTRY_DECEL` (no literal `30`).
- `pit-lanes.test.ts`: "powrót" test rewritten to etap9's early-return rule, extended with cases for
  the new blocking windows below (behind on either lane blocks; far behind doesn't).

### Pit-lane contacts (3.3–3.5) — real bug, two mechanisms
`CAR_RADIUS = 1.6 m` (min separation 3.2 m) < 6 m lane offset, so contacts only happen where the lanes
converge — while a returning car slides 6 m from the work lane onto the fast line (~15–20 m of travel at
`PIT_LANE_SPEED` ≈ 22 m/s). etap9's return rule (`pitS >= pitBoxS + 4`) lets that slide start right
behind the car's own box, but the blocking windows still assumed the car was on the work line:

1. **Entrant invisible (circuit-01/02, 4–6 contacts):** a car with a planned stop 1–2 s from the entry
   is still on the main track (`inPit: false`) and never blocks `canSwitchToFast`; it enters at ≤ 22 m/s
   and rear-ends the converging car. → **`RETURN_ENTRY_CLEARANCE_M = 80`**: the returning car waits if
   any planned-stopper is within 80 m (main scale) of the pit entry.
2. **Fast-lane car switches into the slide (Monza, the last contact):** with the old `PIT_QUEUE_GAP_M`
   rear window a car further behind on the FAST lane could switch to the work lane mid-slide and catch
   the converger. → **`RETURN_MERGE_BEHIND_M = 70`** (≈ 22 m/s × ~3 s): rear window widened to 70 m on
   **both** lanes.

Verified: circuit-02 contacts 6 → 0 (fix 1 alone only got 6 → 2; both are needed), Monza 1 → 0,
circuit-04 still clean; other race tests unchanged. Scratch script `debug_monza.ts` deleted after use.
Trade-off: a serviced car may now wait behind traffic up to 70 m instead of merging immediately —
all races still finish within the test tick caps.