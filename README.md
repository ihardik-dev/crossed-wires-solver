# Crossed Wires — $0-Inference Solver (`solver-2a1ca4ae`)

Pure-CV JavaScript solver for the SetOfEyes **Crossed Wires** (v1.5.0) bounty challenge (`2a1ca4ae-0971-4db3-bbf6-37efd1d1d830`).

The competition target is 70 passes in one official run of 100. The local target is 80 or more to leave a margin.

[Solver v17](solver.js) remains active. The [v19 candidate](solver-v19.js) reached 40/40 on confirmed development answers and 14/20 on fresh practice rounds. It lost some previously confirmed answers on separate replays. See the [comparison](v19-results.md) and [historical v17 results](latest_test_results.md).

- **Sandbox constraints**:
  - Single `solver.js` ≤ **65,536** UTF-8 bytes
  - QuickJS VM, **32 MiB** RAM, **1.5 s** CPU per round
  - Frame: `720 × 560` RGBA, wire ROI `y ∈ [78, 447]`, 12 anchors at `x = 29.5 + 60 * i`
  - Submit via `challenge.click(29.5 + 60 * plugIdx, 500)`

## Offline QuickJS Benchmark (no browser, no login, no quota)

```bash
npm install
node --test analysis/solver.test.mjs    # synthetic wire and label checks
node bench_quickjs.mjs                 # all verified rounds in verified/
node bench_quickjs.mjs --batch v13     # filter by batch (init, v10.1, v11, v12, v13)
node bench_quickjs.mjs --batch pair-ac704b0 # replay the 15 newer live-verified rounds
node bench_quickjs.mjs --limit 10      # quick subset
node bench_quickjs.mjs --id 2586cbb3   # single round
node bench_quickjs.mjs --solver solver-v19.js # run the new candidate
node bench_quickjs.mjs --rotate 3       # shift the phase by 600 ms as a stress test
```

- **`verified/<id>/ms{0,200,...,3000}.png`**: 16 rendered `720×560` PNG frames per verified round.
- **`verified_labels.json`**: Ground-truth `truePlug` / known-bad `falsePlug` (0-indexed `0..11`) from live server-verified runs.
- **Note**: `.setofeyes/` (local CLI auth + cached game files) is intentionally gitignored. Run `npm run verify` (60 req/hr quota) and `npm run submit -- --confirm` (50 XP, never auto-run) locally.

## Additional cached rounds

The development suite ships with the repository. Additional suites need matching public samples in the local SDK cache and Chrome to render the frames once. No account or network is needed for these commands.

```sh
node analysis/render_replays.mjs
node bench_quickjs.mjs --suite replay --solver solver-v19.js
node bench_quickjs.mjs --suite cache --solver solver-v19.js
node bench_quickjs.mjs --suite practice --solver solver-v19.js
```

- The replay suite contains 60 historical verification records. The batch identifies the Git revision containing the original result.
- The cache suite contains 48 rounds that matched previously graded input histories during an offline SDK replay with v17.
- The practice suite contains 20 fresh SDK verdicts collected after freezing v19. To render a single suite, pass its name to `node analysis/render_replays.mjs`.
- Use `node analysis/audit_cache.mjs solver.js` to check additional local samples against the SDK's saved verdicts. The report stays in `.setofeyes/`. A missing match means the answer is ungraded.
- A `truePlug` identifies the right plug. A `falsePlug` only rules out one choice. A different prediction is unresolved and cannot be counted as a pass. The benchmark reports these separately, validates labels across suites and fails on missing frames or runtime errors.
- Repeated trials, including shifted phases, reuse the same puzzles. Use fresh practice rounds to estimate accuracy on unseen cases.

## Measured Motion Physics (purely from rendered pixels)
- **Period**: Exact `T = 3200.0 ms` (`ω = 2π / 3200`)
- **CCW elliptical orbit** relative to frame 0:
  - `Δx(t; a, b) = Rx * [a sin(ωt) + b (cos(ωt) - 1)]`
  - `Δy(t; a, b) = Ry * [a (cos(ωt) - 1) - b sin(ωt)]`
  - Exact radii: `Rx = 9.5, Ry = 7.5` (2nd harmonic `A2/A1 ≈ 0.08–0.13`, ~1.0–1.5 px residual)
- **Sharp bends are real**: wires make genuine `60°–115°` bends at crossings.
