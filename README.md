# Crossed Wires — $0-Inference Solver (`solver-2a1ca4ae`)

Pure-CV JavaScript solver for the SetOfEyes **Crossed Wires** (v1.5.0) bounty challenge (`2a1ca4ae-0971-4db3-bbf6-37efd1d1d830`).

- **Goal**: Pass **≥ 70/100** rounds in a single official run with **$0 inference** (pure CV in QuickJS).
- **Current solver**: [`solver.js`](solver.js) — Wave-Beam v13 with motion-aware crossing traces and time reserved for reverse verification. On replay of the 15 rounds in `pair-ac704b0`, it matched all 9 known correct plugs and avoided all 6 known wrong plugs. Avoiding a known wrong plug leaves the new choice unverified. The original v13 recorded ~58–60% live verification.
- **Sandbox constraints**:
  - Single `solver.js` ≤ **65,536** UTF-8 bytes
  - QuickJS VM, **32 MiB** RAM, **1.5 s** CPU per round
  - Frame: `720 × 560` RGBA, wire ROI `y ∈ [78, 447]`, 12 anchors at `x = 29.5 + 60 * i`
  - Submit via `challenge.click(29.5 + 60 * plugIdx, 500)`

## Offline QuickJS Benchmark (no browser, no login, no quota)

```bash
npm install
node bench_quickjs.mjs                 # all verified rounds in verified/
node bench_quickjs.mjs --batch v13     # filter by batch (init, v10.1, v11, v12, v13)
node bench_quickjs.mjs --batch pair-ac704b0 # replay the 15 newer live-verified rounds
node bench_quickjs.mjs --limit 10      # quick subset
node bench_quickjs.mjs --id 2586cbb3   # single round
node bench_quickjs.mjs --solver alt.js # compare another version
```

- **`verified/<id>/ms{0,200,...,3000}.png`**: 16 rendered `720×560` PNG frames per verified round.
- **`verified_labels.json`**: Ground-truth `truePlug` / known-bad `falsePlug` (0-indexed `0..11`) from live server-verified runs.
- **Note**: `.setofeyes/` (local CLI auth + cached game files) is intentionally gitignored. Run `npm run verify` (60 req/hr quota) and `npm run submit -- --confirm` (50 XP, never auto-run) locally.

## Measured Motion Physics (purely from rendered pixels)
- **Period**: Exact `T = 3200.0 ms` (`ω = 2π / 3200`)
- **CCW elliptical orbit** relative to frame 0:
  - `Δx(t; a, b) = Rx * [a sin(ωt) + b (cos(ωt) - 1)]`
  - `Δy(t; a, b) = Ry * [a (cos(ωt) - 1) - b sin(ωt)]`
  - Exact radii: `Rx = 9.5, Ry = 7.5` (2nd harmonic `A2/A1 ≈ 0.08–0.13`, ~1.0–1.5 px residual)
- **Sharp bends are real**: wires make genuine `60°–115°` bends at crossings.
