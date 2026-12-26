# Crossed Wires v20–v23

The active file remains v17. All four experiments are separate, standalone SDK files. No official evaluation or paid model was used.

## What the frames tell us

The repository contains 1,264 puzzle PNGs from 79 boards. Each board has 16 observations spaced 200 ms apart. The 32 other PNGs in the original analysis directory are diagnostic images. They do not add independent puzzles.

I rendered five original development boards every 20 ms through 6.8 seconds. For each frame I summed absolute green-channel differences from the initial wire region. All five had their two closest recurrences at 3,200 and 6,400 ms. The differences at each recurrence were below 0.04% of the maximum difference. Sampling 16 times from 0 to 3,000 ms therefore covers one cycle without duplicating its starting phase.

On 12 boards I also tracked crossings of horizontal and vertical scan lines with narrow cyan stripes. After excluding ambiguous, discontinuous and poorly fitted tracks, 811 horizontal and 2,075 vertical displacement measurements remained. Median first-harmonic amplitudes were 9.25 and 7.54 pixels. These are approximate projections from selected parts of the wires. They support a vertical-to-horizontal ratio close to 0.81.

## Algorithms

- [v20](solver-v20.js) estimates a mean wire path from moving cross sections, fitting a sinusoid to the center offsets. It checks the fit at each step and midpoint. Reverse traces can penalize a plug that leads to a different bulb.
- [v21](solver-v21.js) combines mean-path tracking with the earlier single-frame coordinate search, stopping early on strong agreement.
- [v22](solver-v22.js) checks the leading plug earlier, limits the penalty from repeated contradictions and reserves time for other candidates. It was frozen at commit `b6a98d9` before new practice verification.
- [v23](solver-v23.js) independently implements capture, light detection, cross-section centroids, route search and scoring. It indexes partial paths by location, then checks for sustained overlap with opposite tangents and matching motion from the plug end. The budget determines how many plugs it tests. On the 207 replays it checked every plug on 69 boards. Earlier experiments informed the choice to examine motion, and v23 shares the same puzzle geometry and test data.

## How much sampling helps

I held the primary v23 search at a six-pixel step and four retained paths. This diagnostic ran in Node without QuickJS deadlines. Empty paths receive no credit.

| Search | Correct out of 40 | Known mistakes avoided out of 39 | Empty paths across 79 |
| --- | ---: | ---: | ---: |
| 4 frames | 23 | 30 | 9 |
| 8 frames | 31 | 32 | 3 |
| 16 frames | 34 | 30 | 1 |
| Full bidirectional solver | 36 | 34 | 0 |

The 16-frame primary search recovered three more confirmed answers than eight. The last row also includes extra forward searches, so the difference cannot be attributed solely to the reverse checks.

## Timed comparisons

Each cell gives correct predictions on known answers, then avoided choices on boards with one known wrong plug. A changed prediction on those boards is unresolved. The second number cannot be added to the first to compute accuracy.

| Dataset | Known answers / exclusions | v20 | v21 | v22 | v23 |
| --- | ---: | ---: | ---: | ---: | ---: |
| Development | 40 / 39 | 38 / 36 | 40 / 31 | 40 / 32 | 36 / 34 |
| Historical replay | 39 / 21 | 37 / 18 | 36 / 15 | 32 / 14 | 37 / 16 |
| Cached v17 verdicts | 31 / 17 | 28 / 11 | 29 / 9 | 29 / 8 | 28 / 10 |
| Prior v19 practice | 14 / 6 | 12 / 3 | 14 / 3 | 14 / 3 | 13 / 4 |
| Total | 124 / 83 | 115 / 68 | 119 / 58 | 115 / 57 | 114 / 64 |

The [per-board ledger](analysis/paired-results.csv) records one-based plug numbers, status and elapsed milliseconds. Among 124 boards with identified answers, v23 recovered nine v22 misses including one timeout. It lost ten answers v22 got right. These results show complementary errors without establishing that a combined solver would improve unseen accuracy.

The harness imposes 32 MiB and a 1.5-second wall-clock deadline. In the reported runs v22 had two historical timeouts, one on each label type. All other versions completed every board. Timing varies with machine load. An earlier run of frozen v22 scored 28 / 17 on the historical suite with no timeouts but numerous unfinished traces. The table uses the repeat run with no other solver job running. A repeat of the v17 baseline scored 27 / 14 there, compared with 37 / 6 previously. Cached labels favor whichever version originally generated their graded submissions. These replays are diagnostic and should not be used to estimate fresh accuracy.

## Reproduction

Run from the project root after installation. Additional replay suites require the corresponding public SDK samples in the local cache. The first two measurement scripts use only rendered images. The period measurement needs the original five development samples in the SDK cache.

```sh
node --test analysis/solver.test.mjs analysis/orbit.test.mjs
node analysis/measure_period.mjs
node analysis/measure_motion.mjs
node analysis/frame_counts.mjs
node bench_quickjs.mjs --solver solver-v23.js --suite dev
node analysis/render_replays.mjs replay cache practice
node bench_quickjs.mjs --solver solver-v22.js --suite replay
```

To regenerate the ledger, save each version and suite's benchmark output to `.setofeyes/vNN-SUITE.log`. Use `.setofeyes/v22-isolated-replay.log` for the isolated v22 replay. Then run `node analysis/paired_results.mjs`.

The optional command `node analysis/verify_candidate.mjs solver-v22.js 1` uses one fresh SDK practice request. It keeps a private local log keyed by the source digest and leaves the active solver alone. Avoid concurrent verification jobs because the SDK replaces the prior practice ticket. `node analysis/holdout.mjs` summarizes the first 100 unique fresh attempts for this frozen build, including timeouts.
