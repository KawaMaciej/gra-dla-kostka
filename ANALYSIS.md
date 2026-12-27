# ANALYSIS — weak sides & future plans

> Generated 2026-12-27 after a full codebase review (state: `main`, patch 8).
> Verified: `npm test` 113/113 pass, `npm run typecheck` clean.

## What's strong (keep it)

- Clean physics core in SI units, deterministic, well-tested (physics, AI, collisions, timing, season).
- No TODO/FIXME debt; disciplined stage-by-stage documentation.
- Perf budget verified: physics tick ~0.14 ms for 20 cars — Web Worker genuinely unnecessary.

---

## Weak sides (ranked)

### 1. Game-rule gaps that can silently corrupt season data (HIGH)
- `retired` is **never set to true anywhere** — no DNF mechanism exists. A race ends only when every car has a finish time; a car stuck in the pit lane (e.g. never reaching the `reachedBox` condition, `src/race/PitStops.ts:313`) is silently dropped from results.
- If fewer than 10 cars finish, `Season.recordRace` records a partial order and the podium shows fewer rows — no error, no guard (`src/App.ts:172-186`, `src/season/Season.ts:93-108`).
- `recordRace` throws on unknown driver ids; App calls it from the event-bus handler with no try/catch (`src/App.ts:175`).
- Non-null assertions on lookups throughout `App.ts` (`getDriver(id)!`, `getTeamByDriver(id)!`) work only while data stays in lockstep.

### 2. Pit-lane coordinate scales are mixed (MEDIUM-HIGH, latent bug)
- `car.pitS` (pit scale) vs `car.pitBoxS` used across two different coordinate scales: `PitStops.ts:198` (`mapToMain`) vs `Game.ts:366` (raw compare).
- `WORK_ZONE_HALF_M = 80` (`src/race/PitLanes.ts:23`) must silently stay in sync with `BOX_SLOTS * BOX_SLOT_M / 2` (`PitStops.ts:43-44`) — nothing enforces it.

### 3. `Game.ts` is a god object (MEDIUM)
- 563 lines mixing: grid placement, per-tick physics orchestration, pit state machine, damage model, timing publishing, classification, attribute→physics mapping.
- Pit logic split three ways (`PitStopController` / `PhysicsEngine.enterPit/exitPit` / `Game.tickInPit`) with mutation-by-side-effect between them — the most tangled flow in the codebase.
- Damage constants live at the bottom of `Game.ts:537-539` instead of `src/physics/constants.ts`.

### 4. Dead code & unused data model (MEDIUM)
- `src/tracks/TrackProjection.ts` (105 lines) — 100% unused.
- ~half of `src/utils/MathUtils.ts` unused (`hashString`, `seededRandom`, `lerpCyclic`, `formatSeconds`, `mapRange`, …).
- 5 driver attributes (`pace`, `consistency`, `reaction`, `riskTolerance`, `wetWeatherSkill`) defined/seeded but never read by physics/AI.
- Unused `CarSpecification` fields: `referenceSpeed`, `aeroConfig`, `coolingEfficiency`; `sanitizeCarSpec` and `buildAllTracks` have zero call sites.
- npm deps `dompurify` and `svg-path-parser` imported nowhere.
- Unused: `RacePhase` variants `'formation'`/`'safety_car'`, `drsZones`/`inDRS` (always empty), `Track.limits` widths; weather hardcoded `'DRY'` yet shown in HUD.

### 5. No config layer / conflicting magic numbers (MEDIUM)
- Three fuel models coexist: `FUEL_BURN_PER_METER` ≈1.8 kg/lap (`constants.ts:47`) vs `FUEL_PER_LAP_KG = 2.6` (`PitStops.ts:53`) vs UI hardcoding `110` (`DriverPanel.ts:239`).
- `laps: 12` and track `character` hardcoded in `src/tracks/TrackData.ts:33-34`.
- Grid geometry magic numbers in `Game.ts:176-187`; gravity `9.81` inline in `App.ts:288`.

### 6. Render inefficiency (MEDIUM)
- Static track (3000+ points) re-stroked **every frame** (`TrackRenderer.renderTrackOnly`, `TrackRenderer.ts:59-72`) + per-frame `.filter()` allocations — should be cached to an offscreen canvas.
- Leaderboard DOM touched every frame even when the SEZON tab is hidden; per-frame sorts/maps in `App.render`.
- Per-tick at 120 Hz: `[...cars.values()]` spread 3-4× per tick (`Game.ts`), `DriverAI.decide` allocates per car, `freeBoxAhead` copies+filters all cars per tick.
- O(n²) spots (tolerable at n=20): `resolveCollisions`, `roomOnSide` inside `decide`, pit-lane queue scans.

### 7. Physics robustness / correctness smells (LOW-MEDIUM)
- Collision impulse cap is per-tick, not per-second (`CollisionSystem.ts:65-68`) — behavior changes with tick rate.
- Collision "friction" uses world-space `vy`, not car-local lateral velocity (`CollisionSystem.ts:76-78`) despite the comment.
- `applyWorldImpulse` clamps forward speed to ≥0; car can't reverse or recover sideways at standstill.
- Duplicated `signedLineCurvatureAt`/`lineCurvatureAt` (`TrackFrame.ts:215-232`); no NaN guards inside physics paths.

### 8. TrackLoader/TrackBuilder smells (LOW-MEDIUM)
- Tests use a regex `DOMParser` stub that only matches self-closing tags (`scripts/support/svgStub.ts`) — real parser path untested.
- `parsePathData` silently skips unsupported commands (`TrackLoader.ts:382-384`); dead ternary at `TrackLoader.ts:169-170`.
- `buildPitLane` builds a synthetic SVG string and recurses — clever but fragile; `nearestMain` is O(n·m).
- `buildTrack` returns `validation` but `App.loadTrack` (`App.ts:113`) never checks it.

### 9. Inconsistent patterns (LOW)
- `position_rank` snake_case among camelCase (`GameState.ts:69`); mixed error styles (typed domain errors vs Polish runtime throws vs `!` assertions).
- Stale doc comments (`Driver.ts:6-8`, `DriverAttributes.ts:8-13`); mixed 2/4-space indentation.

### 10. Testing & repo hygiene (LOW)
- Zero coverage: `src/ui` (782 lines), `src/rendering` (459), `App.ts` (376), most of `core/`; tests reach into privates via `(game as any)` 12×; e2e is timing-flaky and needs a dev server.
- No ESLint/Prettier, no CI, `scripts/` excluded from typecheck (`tsconfig include: ["src"]`).
- `dist/` committed; 10 `etap*.patch` files + 10 process Markdown docs at repo root.

### 11. UI depth
- `Leaderboard.update` ignores `lapTime`/`distance` fields — gaps to leader computed in App but never displayed (`Leaderboard.ts:93-112`).
- No persistence (season resets on reload); no error boundary around `buildTrack`/`new Game`.
- Overall: "demo-complete" for watching races, not yet for managing.

---

## What to add in the future

### Near-term fixes (suggested order)
1. DNF/timeout mechanism + result validation in `Season.recordRace`.
2. Unify/document pit-lane scales; derive `WORK_ZONE_HALF_M` from `BOX_SLOTS * BOX_SLOT_M`.
3. Cache track render to an offscreen canvas.
4. Delete dead code + unused deps (`TrackProjection`, half of `MathUtils`, unused spec fields, `dompurify`, `svg-path-parser`).
5. Centralize config: one `config.ts` (fuel model, laps per track, grid geometry, physics constants).
6. Add ESLint + Prettier, include `scripts/` in typecheck, GitHub Actions CI (`npm test` + typecheck + build).
7. Expose a small test seam on `Game` instead of `(game as any)`.

### Feature-level (toward a real F1 Manager)
1. **Make unused attributes matter** — `pace`/`consistency`/`riskTolerance` feeding `DriverAI`; `wetWeatherSkill` + rain (weather is hardcoded DRY).
2. **Race strategy layer** — decision D1 from `DECYZJE.md`: team-chosen repair vs automatic threshold; tire-strategy AI; fuel-save mode.
3. **Manager gameplay** — pre-race setup (tire choice, fuel load, engine mode), driver swaps between rounds, season persistence (IndexedDB per spec).
4. **Missing race features** — safety car / DRS zones (types exist, never used); display time gaps to leader.
5. Resolve remaining `DECYZJE.md` decisions (D3 map legend, D7 render FPS measurement) before calling the demo done.