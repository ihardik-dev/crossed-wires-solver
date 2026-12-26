# Latest Test Results — Solver v17

- **Branch:** `pair-test` -> `origin/ihardik-dev/stormy-gopher`
- **Solver size:** `22,904 / 65,536` bytes (`` inference, zero OpenCV, zero skeleton)
- **Date:** 2026-12-26 (IST)

## Headline Result

| Suite | Result | Timeouts | Errors |
| --- | --- | --- | --- |
| **Live `npm run verify` (30 fresh untouched rounds)** | **`23/30 (76.7%)`** | `0` | `0` |
| **Offline QuickJS WASM (all 79 saved rounds)** | **`TRUE 38/40 (95.0%)` / `FALSE avoided 25/39 (64.1%)`** | `0` | `0` |

Combined untouched live rounds across **v16 + v17**: **`38/50 (76.0%)`** (`0` timeouts, `0` errors).

## Version Progression

| Version | Offline 79 (QuickJS WASM) | Live `npm run verify` | Key Change |
| --- | --- | --- | --- |
| `017cf6e` | `33/40 (82.5%)` / `28/39 (71.8%)` *(10 P1 fallbacks)* | `9/20 (45.0%)` | `phaseBudget` starved traces |
| v14 | `39/40 (97.5%)` / `23/39 (59.0%)` | `12/20 (60.0%)` | Unrolled pure-int `minRaw8`, capped `captureMs` deduction |
| v15 | Policy sweep: `39/40 (97.5%)` / `29/39 (74.4%)` | `9/20 (45.0%)` | `reserveForRev=260` starved slow rounds |
| v16 | `38/40 (95.0%)` / `25/39 (64.1%)` | **`15/20 (75.0%)`** | `eff = sumCost + 4*maxDc` + `fastGear (beamW=7, ds=5.5)` + round-robin top-3 reverse |
| **v17** | **`38/40 (95.0%)` / `25/39 (64.1%)`** | **`23/30 (76.7%)`** | Fixed `exp(-c*0.025)` scaling bug: use raw `sumCost` instead of inflated `eff` |

## What Changed in v17 (from `017cf6e`)

1. **Unrolled pure-integer `minRaw8` helper (`0..389`):** eliminated float multiplies and typed-array basis lookups in the hot loop (compact helper, NOT inlined inside `localAB`, which slowed QuickJS).
2. **Safe adaptive budget + `fastGear`:** capped host `STATE_CAPTURE_MS` deduction at `350ms`, restored `reserveForRev = 90` for the 4 base phases, and auto-shifted to `(beamW = 7, ds = 5.5)` whenever a dense round times out empty (zero timeouts, zero empty `answer: 0` fallbacks).
3. **Max-step crossing-jump ranking (`eff = sumCost + 4.0 * maxDc`):** discovered via visual path overlays (`ov_ef83_two.png`) where wrong shortcut crossings beat smoother looping wires under pure `sumCost`.
4. **Fixed exponential quality/reverse scale bug:** v16 passed `eff` (`sumCost + 4*maxDc`) into `Math.exp(-c * 0.025)`, silently shrinking quality and reverse-verification weights by ~2×. v17 stores raw `sumCost` (`r`) alongside `eff` (`c`) and feeds `r` into `Math.exp(-r * 0.025)` (ablation `ablate_v17.mjs`: `82.1% -> 84.6%` avg, `+2` AVOID, `0` TRUE lost).
5. **Round-robin 4-shift `[0, 9, 4, 13]` reverse verification across top-3 plugs:** pure additive bidirectional evidence, no fragile `scores[leader] *= 0.5` flip or `followMotion` override.

---

## 1. Live `npm run verify` Output (30 Fresh Untouched Rounds — `23/30 = 76.7%`)

```text
=== ROUND 1 ===
> verify
> setofeyes verify

{"id":"7c8c3c3e9a45887b","correct":false,"time":3020,"answer":3}
node.exe : npm notice
At line:1 char:1
+ & "C:\Program Files\nodejs/node.exe" "C:\Program Files\nodejs/node_mo ...
+ ~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~
    + CategoryInfo          : NotSpecified: (npm notice:String) [], RemoteException
    + FullyQualifiedErrorId : NativeCommandError
 
npm notice New major version of npm available! 11.17.0 -> 12.2.3
npm notice Changelog: https://github.com/npm/cli/releases/tag/v12.2.3
npm notice To update run: npm install -g npm@12.2.3
npm notice
=== ROUND 2 ===
> verify
> setofeyes verify

{"id":"a3161f42a5066dbd","correct":false,"time":3020,"answer":6}
=== ROUND 3 ===
> verify
> setofeyes verify

{"id":"8a17eea7b4d46a02","correct":true,"time":3020,"answer":4}
=== ROUND 4 ===
> verify
> setofeyes verify

{"id":"684ec193db86f816","correct":true,"time":3020,"answer":3}
=== ROUND 5 ===
> verify
> setofeyes verify

{"id":"a83c0664e030161e","correct":true,"time":3020,"answer":9}
=== ROUND 6 ===
> verify
> setofeyes verify

{"id":"4a00afddce531f6a","correct":true,"time":3020,"answer":7}
=== ROUND 7 ===
> verify
> setofeyes verify

{"id":"08d3c7f6c2c280e6","correct":true,"time":3020,"answer":11}
=== ROUND 8 ===
> verify
> setofeyes verify

{"id":"1dc66a7f3d0c648a","correct":true,"time":3020,"answer":9}
=== ROUND 9 ===
> verify
> setofeyes verify

{"id":"ea3c604e7a3eab82","correct":true,"time":3020,"answer":8}
=== ROUND 10 ===
> verify
> setofeyes verify

{"id":"807a685cb225fb7e","correct":true,"time":3020,"answer":8}
=== ROUND 11 ===
> verify
> setofeyes verify

{"id":"7a4c9a4d24c45acd","correct":true,"time":3020,"answer":7}
=== ROUND 12 ===
> verify
> setofeyes verify

{"id":"8e8fa4fd8e4a15f3","correct":true,"time":3020,"answer":10}
=== ROUND 13 ===
> verify
> setofeyes verify

{"id":"f2e3b9f348d54176","correct":true,"time":3020,"answer":6}
=== ROUND 14 ===
> verify
> setofeyes verify

{"id":"0c4f19c620d1cb47","correct":true,"time":3020,"answer":9}
=== ROUND 15 ===
> verify
> setofeyes verify

{"id":"fe91fda835b24788","correct":false,"time":3020,"answer":8}
=== ROUND 16 ===
> verify
> setofeyes verify

{"id":"4c5eb1bc4313036a","correct":false,"time":3020,"answer":10}
=== ROUND 17 ===
> verify
> setofeyes verify

{"id":"861d9f8b11e82bc7","correct":false,"time":3020,"answer":1}
=== ROUND 18 ===
> verify
> setofeyes verify

{"id":"fbab43d5841e33d3","correct":false,"time":3020,"answer":2}
=== ROUND 19 ===
> verify
> setofeyes verify

{"id":"98ecb2fdbd664510","correct":true,"time":3020,"answer":8}
=== ROUND 20 ===
> verify
> setofeyes verify

{"id":"3974b634ed629e9d","correct":true,"time":3020,"answer":7}
=== ROUND 21 ===
> verify
> setofeyes verify

{"id":"a243489318709c99","correct":true,"time":3020,"answer":7}
=== ROUND 22 ===
> verify
> setofeyes verify

{"id":"552d1695beaec704","correct":true,"time":3020,"answer":10}
=== ROUND 23 ===
> verify
> setofeyes verify

{"id":"3567c0f9147944f2","correct":true,"time":3020,"answer":1}
=== ROUND 24 ===
> verify
> setofeyes verify

{"id":"3e6ce8432b8cfef6","correct":true,"time":3020,"answer":0}
=== ROUND 25 ===
> verify
> setofeyes verify

{"id":"8150b6e14a417f53","correct":true,"time":3020,"answer":8}
=== ROUND 26 ===
> verify
> setofeyes verify

{"id":"9b539feebe1386f7","correct":true,"time":3020,"answer":2}
=== ROUND 27 ===
> verify
> setofeyes verify

{"id":"45d2a214bc015217","correct":true,"time":3020,"answer":7}
=== ROUND 28 ===
> verify
> setofeyes verify

{"id":"27f538bfdaaaf845","correct":true,"time":3020,"answer":8}
=== ROUND 29 ===
> verify
> setofeyes verify

{"id":"734ecf5ac784d93b","correct":false,"time":3020,"answer":10}
=== ROUND 30 ===
> verify
> setofeyes verify

{"id":"ea4f262698dc8eab","correct":true,"time":3020,"answer":7}
```

---

## 2. Full 79-Round Offline QuickJS Benchmark Output (`node bench_quickjs.mjs`)

```text
Benchmarking solver.js (22904 / 65536 bytes) on 79 verified rounds...

PASS   2586cbb300eeb1f7 [init] pred=P10 true=P10 1142ms [{"b":11,"p":10,"ms":1055,"n":12,"ph":["F0:10@78","F9:10@89","F4:10@78","F13:10@77","F2:2@59","F6:10@59"],"bw":["10@0:40","2@0:63","9@0:-","10@9:59","2@9:-","9@9:-"]}]
AVOID  a67251ce3a0af6a2 [init] pred=P3 !=P2 1230ms [{"b":5,"p":3,"ms":1204,"n":13,"ph":["F0:7@91","F9:3@73","F4:11@90","F13:10@81","F2:3@90","F6:3@69"],"bw":["3@0:50","11@0:-","10@0:-","3@9:63","11@9:46","10@9:105","3@4:-"]}]
AVOID  82c9d352a2a19ca7 [init] pred=P10 !=P8 1072ms [{"b":12,"p":10,"ms":1034,"n":12,"ph":["F0:10@87","F9:10@102","F4:10@59","F13:10@90","F2:10@81","F6:12@119"],"bw":["10@0:44","12@0:-","11@0:-","10@9:82","12@9:-","11@9:-"]}]
AVOID  7c79bf9ff49a17b1 [init] pred=P4 !=P9 786ms [{"b":1,"p":4,"ms":756,"n":12,"ph":["F0:4@87","F9:4@64","F4:4@46","F13:4@78","F2:4@123","F6:4@63"],"bw":["4@0:45","5@0:58","2@0:-","4@9:51","5@9:91","2@9:-"]}]
AVOID  1e5b9defdc697f47 [init] pred=P2 !=P12 1242ms [{"b":3,"p":2,"ms":1206,"n":15,"ph":["F0:12@79","F9:2@68","F4:2@89","F13:2@70","F2:2@74","F6:11@88"],"bw":["2@0:58","12@0:-","11@0:-","2@9:45","12@9:-","11@9:-","2@4:65","12@4:-","11@4:-"]}]
MISS   73d2a9b2e612e62b [v10.1] pred=P1 true=P7 1233ms [{"b":9,"p":1,"ms":1206,"n":9,"ph":["F0:1@104","F9:-","F4g:7@66","F13:1@84","F2:3@156","F6:10@49"],"bw":["1@0:-","10@0:-","7@0:-"]}]
PASS   fc49ba41b0bacd9a [v10.1] pred=P6 true=P6 891ms [{"b":12,"p":6,"ms":861,"n":10,"ph":["F0:6@78","F9:6@72","F4:6@110","F13:6@61","F2:6@67","F6:6@55"],"bw":["6@0:73","7@0:-","6@9:63","7@9:-"]}]
PASS   eaa1e6067ecf39bf [v10.1] pred=P4 true=P4 1236ms [{"b":12,"p":4,"ms":1198,"n":12,"ph":["F0:4@50","F9:4@56","F4:4@66","F13:4@76","F2:1@118","F6:4@80"],"bw":["4@0:49","1@0:-","2@0:-","4@9:34","1@9:-","2@9:-"]}]
PASS   bb95aeb16b49721e [v10.1] pred=P2 true=P2 1253ms [{"b":7,"p":2,"ms":1229,"n":12,"ph":["F0:2@62","F9:6@86","F4:2@83","F13:2@111","F2:2@135","F6:12@113"],"bw":["2@0:-","6@0:-","12@0:-","2@9:-","6@9:-","12@9:-"]}]
AVOID  b70c73c7a5e595e0 [v10.1] pred=P7 !=P11 1288ms [{"b":10,"p":7,"ms":1263,"n":12,"ph":["F0:4@107","F9:7@110","F4:7@128","F13:7@69","F2:-","F6g:7@48"],"bw":["7@0:60","4@0:-","1@0:-","7@9:59","4@9:68","1@9:-"]}]
AVOID  f14545b131382f5e [v10.1] pred=P2 !=P4 698ms [{"b":1,"p":2,"ms":663,"n":10,"ph":["F0:2@65","F9:2@101","F4:2@57","F13:1@130","F2:2@52","F6:2@40"],"bw":["2@0:66","1@0:-","2@9:58","1@9:49"]}]
AVOID  f7b5e219f63b92cb [v10.1] pred=P7 !=P9 915ms [{"b":6,"p":7,"ms":875,"n":12,"ph":["F0:9@107","F9:7@62","F4:7@77","F13:7@56","F2:7@65","F6:7@70"],"bw":["7@0:59","9@0:-","7@9:153","9@9:39","7@4:52","9@4:-"]}]
SAME!  ef837a09fdb728cd [v10.1] pred=P10 !=P10 1227ms [{"b":7,"p":10,"ms":1192,"n":11,"ph":["F0:10@63","F9:9@123","F4:10@77","F13:10@59","F2:10@127","F6:7@127"],"bw":["10@0:62","7@0:-","9@0:-","10@9:-","7@9:-"]}]
AVOID  68c44dd038ed765b [v10.1] pred=P2 !=P4 1242ms [{"b":1,"p":2,"ms":1217,"n":12,"ph":["F0:3@110","F9:2@73","F4:2@65","F13:2@89","F2:2@78","F6:8@131"],"bw":["2@0:-","3@0:-","8@0:-","2@9:62","3@9:-","8@9:-"]}]
AVOID  f0dcda7702b6ab03 [v10.1] pred=P1 !=P10 1274ms [{"b":5,"p":1,"ms":1232,"n":13,"ph":["F0:1@80","F9:2@106","F4:1@77","F13:1@68","F2:1@74","F6:2@159"],"bw":["1@0:61","2@0:-","1@9:60","2@9:-","1@4:-","2@4:-","1@13:65"]}]
PASS   39d703e3c0fc124d [v11] pred=P5 true=P5 1295ms [{"b":6,"p":5,"ms":1248,"n":11,"ph":["F0:5@92","F9:5@79","F4:5@83","F13:3@83","F2:3@73","F6:3@109"],"bw":["5@0:69","3@0:-","9@0:-","5@9:61","3@9:-"]}]
PASS   e2ccdf5ebbd1fd41 [v11] pred=P12 true=P12 570ms [{"b":12,"p":12,"ms":526,"n":8,"ph":["F0:12@71","F9:12@41","F4:12@121","F13:12@59","F2:12@46","F6:12@124"],"bw":["12@0:37","12@9:54"]}]
MISS   5737273a2fa2f1df [v11] pred=P7 true=P2 1263ms [{"b":5,"p":7,"ms":1210,"n":10,"ph":["F0:9@105","F9:7@120","F4:7@88","F13:4@130","F2:2@86","F6:7@90"],"bw":["7@0:-","2@0:66","9@0:-","7@9:-"]}]
PASS   216c5d72bfac8124 [v11] pred=P7 true=P7 1180ms [{"b":2,"p":7,"ms":1142,"n":6,"ph":["F0:7@60","F9:2@139","F4:7@78","F13:7@77","F2:7@97"],"bw":["7@0:65"]}]
PASS   4418b30fbcf6fea0 [v11] pred=P11 true=P11 1224ms [{"b":12,"p":11,"ms":1187,"n":10,"ph":["F0:6@127","F9:12@92","F4:7@83","F13:2@101","F2:6@86","F6:11@66"],"bw":["11@0:40","6@0:-","12@0:-","11@9:41"]}]
PASS   6637c08f39f94d10 [v11] pred=P1 true=P1 1241ms [{"b":8,"p":1,"ms":1209,"n":12,"ph":["F0:1@85","F9:1@72","F4:1@97","F13:1@106","F2:1@52","F6:2@83"],"bw":["1@0:81","2@0:54","3@0:-","1@9:82","2@9:-","3@9:-"]}]
PASS   68016141724b0c50 [v11] pred=P4 true=P4 987ms [{"b":11,"p":4,"ms":956,"n":12,"ph":["F0:4@92","F9:6@109","F4:4@121","F13:4@40","F2:4@62","F6:4@115"],"bw":["4@0:40","6@0:-","8@0:-","4@9:49","6@9:-","8@9:-"]}]
PASS   4661fcf0f8040af7 [v11] pred=P3 true=P3 1248ms [{"b":3,"p":3,"ms":1224,"n":14,"ph":["F0:3@93","F9:3@62","F4:3@83","F13:3@115","F2:8@107","F6:3@139"],"bw":["3@0:81","8@0:-","3@9:-","8@9:-","3@4:-","8@4:-","3@13:54","8@13:-"]}]
PASS   e2effc13147765b2 [v11] pred=P7 true=P7 1260ms [{"b":3,"p":7,"ms":1236,"n":12,"ph":["F0:7@61","F9:11@112","F4:7@100","F13:4@126","F2:7@98","F6:7@94"],"bw":["7@0:46","11@0:45","4@0:-","7@9:53","11@9:-","4@9:-"]}]
SAME!  612ba642848557aa [v11] pred=P3 !=P3 1275ms [{"b":9,"p":3,"ms":1253,"n":13,"ph":["F0:3@87","F9:12@92","F4:3@86","F13:3@82","F2:10@123","F6:10@115"],"bw":["3@0:-","12@0:-","10@0:-","3@9:-","12@9:45","10@9:103","3@4:52"]}]
AVOID  c8c1913b825ef37f [v11] pred=P3 !=P2 1279ms [{"b":1,"p":3,"ms":1236,"n":15,"ph":["F0:2@97","F9:2@100","F4:3@67","F13:8@116","F2:3@96","F6:3@102"],"bw":["3@0:-","2@0:-","8@0:-","3@9:59","2@9:-","8@9:-","3@4:-","2@4:-","8@4:-"]}]
AVOID  d1cf4fc04bd8e997 [v11] pred=P1 !=P2 1246ms [{"b":8,"p":1,"ms":1209,"n":11,"ph":["F0:1@113","F9:1@89","F4:8@172","F13:1@90","F2:10@122","F6:1@160"],"bw":["1@0:60","10@0:-","8@0:-","1@9:-","10@9:69"]}]
SAME!  7cd1d937fc4b15e2 [v11] pred=P6 !=P6 1285ms [{"b":2,"p":6,"ms":1262,"n":15,"ph":["F0:8@54","F9:8@60","F4:8@60","F13:6@63","F2:6@76","F6:6@61"],"bw":["6@0:90","8@0:-","2@0:-","6@9:33","8@9:45","2@9:-","6@4:-","8@4:-","2@4:-"]}]
AVOID  5b2bd046ac569d29 [v11] pred=P4 !=P11 1288ms [{"b":11,"p":4,"ms":1246,"n":13,"ph":["F0:4@78","F9:4@100","F4:4@80","F13:11@82","F2:-","F6g:4@68"],"bw":["4@0:-","11@0:-","8@0:-","4@9:-","11@9:-","8@9:-","4@4:-"]}]
AVOID  468c450250a2fc51 [v11] pred=P7 !=P5 1242ms [{"b":8,"p":7,"ms":1210,"n":10,"ph":["F0:7@100","F9:7@114","F4:5@216","F13:5@140","F2:7@74","F6:1@136"],"bw":["7@0:64","5@0:-","1@0:-","7@9:61"]}]
PASS   aa507481f964e1b3 [v12] pred=P7 true=P7 1289ms [{"b":8,"p":7,"ms":1247,"n":10,"ph":["F0:7@70","F9:8@136","F4:7@85","F13:7@64","F2:8@154","F6:3@99"],"bw":["7@0:64","8@0:-","3@0:-","7@9:-"]}]
PASS   3654a326af801965 [v12] pred=P9 true=P9 763ms [{"b":5,"p":9,"ms":739,"n":10,"ph":["F0:9@64","F9:9@86","F4:9@85","F13:9@88","F2:9@67","F6:9@68"],"bw":["9@0:46","8@0:-","9@9:66","8@9:-"]}]
PASS   4b14d6cf99a93421 [v12] pred=P4 true=P4 683ms [{"b":9,"p":4,"ms":638,"n":8,"ph":["F0:4@77","F9:4@52","F4:4@168","F13:4@56","F2:4@89","F6:4@146"],"bw":["4@0:56","4@9:53"]}]
PASS   e98c3b2f48cdcc5a [v12] pred=P1 true=P1 1236ms [{"b":10,"p":1,"ms":1195,"n":11,"ph":["F0:1@107","F9:7@137","F4:1@108","F13:1@81","F2:-","F6g:-"],"bw":["1@0:46","7@0:-","12@0:-","1@9:-","7@9:-"]}]
PASS   c9c0ca93a98b58f1 [v12] pred=P5 true=P5 1088ms [{"b":5,"p":5,"ms":1060,"n":12,"ph":["F0:3@74","F9:5@80","F4:5@93","F13:5@88","F2:5@59","F6:5@61"],"bw":["5@0:60","3@0:-","8@0:-","5@9:70","3@9:-","8@9:65"]}]
PASS   1be5afe2c4f1e073 [v12] pred=P6 true=P6 1288ms [{"b":6,"p":6,"ms":1262,"n":10,"ph":["F0:6@114","F9:6@122","F4:-","F13g:6@73","F2:-","F6g:6@116"],"bw":["6@0:61","5@0:53","6@9:-","5@9:-"]}]
AVOID  1f8cce38b120a370 [v12] pred=P11 !=P7 1205ms [{"b":7,"p":11,"ms":1172,"n":14,"ph":["F0:-","F9g:-","F4g:-","F13g:11@109","F2:10@146","F6:-"],"bw":["10@0:-","11@0:53","10@9:-","11@9:72","10@4:-","11@4:-","10@13:-","11@13:-"]}]
SAME!  86bbccd4ef1f5f57 [v12] pred=P4 !=P4 1225ms [{"b":7,"p":4,"ms":1193,"n":12,"ph":["F0:4@52","F9:4@47","F4:4@53","F13:1@188","F2:4@64","F6:4@69"],"bw":["4@0:-","1@0:-","12@0:-","4@9:-","1@9:-","12@9:-"]}]
AVOID  b218ac8a54d2c670 [v12] pred=P6 !=P1 1172ms [{"b":2,"p":6,"ms":1141,"n":12,"ph":["F0:6@88","F9:6@69","F4:6@137","F13:1@103","F2:6@88","F6:6@93"],"bw":["6@0:113","1@0:40","4@0:-","6@9:67","1@9:-","4@9:-"]}]
AVOID  5620cd454ca36c7d [v12] pred=P6 !=P12 1274ms [{"b":9,"p":6,"ms":1230,"n":12,"ph":["F0:6@103","F9:5@101","F4:6@70","F13:6@78","F2:12@68","F6:6@108"],"bw":["6@0:-","12@0:-","5@0:-","6@9:62","12@9:56","5@9:-"]}]
SAME!  843ad327986a9529 [v12] pred=P11 !=P11 1278ms [{"b":11,"p":11,"ms":1237,"n":10,"ph":["F0:11@72","F9:12@129","F4:2@157","F13:11@82","F2:11@67","F6:2@127"],"bw":["11@0:74","2@0:-","12@0:-","11@9:-"]}]
SAME!  2f354a9e6bef3e73 [v12] pred=P9 !=P9 1215ms [{"b":2,"p":9,"ms":1187,"n":8,"ph":["F0:-","F9g:-","F4g:6@97","F13:9@82","F2:-","F6g:-"],"bw":["9@0:-","6@0:-"]}]
AVOID  0e5567a58b977e47 [v12] pred=P3 !=P12 1288ms [{"b":8,"p":3,"ms":1256,"n":10,"ph":["F0:8@137","F9:7@220","F4:3@67","F13:1@128","F2:3@104","F6:1@134"],"bw":["3@0:-","1@0:-","8@0:-","3@9:-"]}]
AVOID  8ca17b94b2a93dde [v12] pred=P2 !=P3 1214ms [{"b":2,"p":2,"ms":1183,"n":7,"ph":["F0:2@150","F9g:2@103","F4:-","F13g:4@130","F2:-","F6g:2@105"],"bw":["2@0:106"]}]
AVOID  d4c03fe8c52de78c [v12] pred=P2 !=P5 1265ms [{"b":11,"p":2,"ms":1231,"n":10,"ph":["F0:2@128","F9g:2@68","F4:5@137","F13:2@93","F2:2@80","F6:10@98"],"bw":["2@0:56","10@0:46","5@0:-","2@9:-"]}]
PASS   3fe0eb2fc62ef9c4 [v13] pred=P7 true=P7 1050ms [{"b":12,"p":7,"ms":1002,"n":10,"ph":["F0:7@89","F9:7@101","F4:1@82","F13:7@79","F2:7@88","F6:7@74"],"bw":["7@0:68","1@0:-","7@9:47","1@9:-"]}]
PASS   1bb2b029e07522a4 [v13] pred=P9 true=P9 1289ms [{"b":9,"p":9,"ms":1245,"n":10,"ph":["F0:9@99","F9:2@114","F4:9@79","F13:2@104","F2:9@89","F6:9@115"],"bw":["9@0:65","2@0:-","9@9:57","2@9:-"]}]
PASS   cdac7de26022efca [v13] pred=P5 true=P5 1253ms [{"b":12,"p":5,"ms":1213,"n":13,"ph":["F0:5@78","F9:5@70","F4:8@90","F13:5@93","F2:5@90","F6:5@77"],"bw":["5@0:-","8@0:-","2@0:-","5@9:-","8@9:-","2@9:-","5@4:-"]}]
PASS   0f0e2c42ec78dfd1 [v13] pred=P12 true=P12 1256ms [{"b":9,"p":12,"ms":1211,"n":11,"ph":["F0:4@137","F9:12@68","F4:-","F13g:12@63","F2:4@133","F6:12@171"],"bw":["12@0:-","4@0:-","11@0:-","12@9:62","4@9:-"]}]
PASS   158e048183add01a [v13] pred=P2 true=P2 1235ms [{"b":5,"p":2,"ms":1206,"n":11,"ph":["F0:2@137","F9:2@107","F4:8@116","F13:2@96","F2:8@101","F6:2@75"],"bw":["2@0:-","8@0:-","1@0:-","2@9:80","8@9:-"]}]
PASS   553e04583d60de88 [v13] pred=P10 true=P10 1251ms [{"b":12,"p":10,"ms":1209,"n":13,"ph":["F0:8@143","F9:10@44","F4:10@93","F13:6@56","F2:10@88","F6:10@95"],"bw":["10@0:-","6@0:-","8@0:-","10@9:-","6@9:-","8@9:-","10@4:-"]}]
PASS   2140e91a4a0d1204 [v13] pred=P3 true=P3 1289ms [{"b":6,"p":3,"ms":1252,"n":8,"ph":["F0:3@107","F9:12@178","F4:3@106","F13:12@151","F2:3@106","F6:3@104"],"bw":["3@0:-","12@0:-"]}]
PASS   400d2e60cbe63b50 [v13] pred=P2 true=P2 1240ms [{"b":8,"p":2,"ms":1200,"n":8,"ph":["F0:-","F9g:-","F4g:8@89","F13:2@97","F2:-","F6g:-"],"bw":["8@0:-","2@0:56"]}]
PASS   61d3a0cea8ac1c6b [v13] pred=P9 true=P9 1270ms [{"b":1,"p":9,"ms":1246,"n":14,"ph":["F0:9@84","F9:9@62","F4:12@128","F13:9@95","F2:1@104","F6:1@92"],"bw":["9@0:76","1@0:71","12@0:-","9@9:144","1@9:61","12@9:-","9@4:55","1@4:81"]}]
PASS   d0ce3c1076bf2fbe [v13] pred=P7 true=P7 1284ms [{"b":10,"p":7,"ms":1259,"n":11,"ph":["F0:7@112","F9:12@99","F4:12@77","F13:7@71","F2:7@74","F6:3@134"],"bw":["7@0:72","12@0:-","3@0:-","7@9:-","12@9:-"]}]
PASS   26666ff04e5771a4 [v13] pred=P3 true=P3 1234ms [{"b":7,"p":3,"ms":1207,"n":11,"ph":["F0:11@145","F9:-","F4g:3@67","F13:3@99","F2:3@114","F6:3@69"],"bw":["3@0:-","11@0:-","5@0:-","3@9:69","11@9:-"]}]
AVOID  4e27821c7cc75121 [v13] pred=P7 !=P11 1253ms [{"b":9,"p":7,"ms":1222,"n":12,"ph":["F0:7@95","F9:11@69","F4:4@156","F13:7@97","F2:11@100","F6:7@147"],"bw":["11@0:62","7@0:70","4@0:178","11@9:-","7@9:69","4@9:-"]}]
AVOID  915fb38a856da6e9 [v13] pred=P7 !=P6 1290ms [{"b":6,"p":7,"ms":1253,"n":10,"ph":["F0:5@102","F9:7@78","F4:10@167","F13:10@106","F2:10@117","F6:7@82"],"bw":["7@0:-","10@0:-","5@0:-","7@9:-"]}]
AVOID  1b1516930daab068 [v13] pred=P6 !=P1 1289ms [{"b":2,"p":6,"ms":1249,"n":10,"ph":["F0:6@143","F9:6@141","F4:1@109","F13:-","F2g:3@149","F6:6@144"],"bw":["6@0:-","1@0:-","3@0:-","6@9:82"]}]
SAME!  7f53c950d6a7bb17 [v13] pred=P8 !=P8 1258ms [{"b":7,"p":8,"ms":1216,"n":13,"ph":["F0:8@53","F9:8@135","F4:8@130","F13:8@75","F2:8@68","F6:8@77"],"bw":["8@0:-","11@0:-","12@0:-","8@9:89","11@9:-","12@9:-","8@4:50"]}]
SAME!  5851414dc7fc2bf6 [v13] pred=P7 !=P7 1249ms [{"b":11,"p":7,"ms":1216,"n":11,"ph":["F0:9@66","F9:7@86","F4:7@55","F13:9@203","F2:9@60","F6:9@142"],"bw":["9@0:-","7@0:53","10@0:-","9@9:-","7@9:46"]}]
SAME!  3a63e5b34cd05d90 [v13] pred=P6 !=P6 996ms [{"b":10,"p":6,"ms":971,"n":10,"ph":["F0:6@108","F9:-","F4g:-","F13g:-","F2g:-","F6g:-"],"bw":["6@0:-","6@9:-","6@4:-","6@13:-"]}]
SAME!  14167ec4ee2cdb21 [v13] pred=P8 !=P8 1280ms [{"b":9,"p":8,"ms":1255,"n":10,"ph":["F0:11@62","F9:8@30","F4:8@70","F13:10@127","F2:-","F6g:6@131"],"bw":["8@0:-","11@0:55","6@0:-","8@9:-"]}]
SAME!  8d6c7349e074e509 [v13] pred=P12 !=P12 1287ms [{"b":11,"p":12,"ms":1248,"n":14,"ph":["F0:7@93","F9:11@90","F4:12@55","F13:11@113","F2:12@118","F6:12@85"],"bw":["12@0:-","11@0:66","7@0:-","12@9:-","11@9:71","7@9:-","12@4:-","11@4:-"]}]
SAME!  758f54dc0f75156b [pair-ac704b0] pred=P4 !=P4 1291ms [{"b":7,"p":4,"ms":1249,"n":11,"ph":["F0:4@105","F9:3@80","F4:3@94","F13:4@79","F2:4@105","F6:4@91"],"bw":["4@0:-","3@0:-","8@0:-","4@9:-","3@9:-"]}]
SAME!  47c7d4a91154ae59 [pair-ac704b0] pred=P1 !=P1 1258ms [{"b":5,"p":1,"ms":1224,"n":15,"ph":["F0:1@48","F9:1@56","F4:1@158","F13:10@54","F2:4@60","F6:1@87"],"bw":["1@0:-","10@0:-","4@0:-","1@9:76","10@9:-","4@9:55","1@4:56","10@4:-","4@4:70"]}]
PASS   2222cfba11ede307 [pair-ac704b0] pred=P8 true=P8 1094ms [{"b":3,"p":8,"ms":1057,"n":8,"ph":["F0:8@71","F9:8@115","F4:8@66","F13:8@129","F2:8@99","F6:8@71"],"bw":["8@0:59","8@9:67"]}]
PASS   b19fab528fbe873e [pair-ac704b0] pred=P1 true=P1 1270ms [{"b":4,"p":1,"ms":1234,"n":13,"ph":["F0:1@135","F9:1@144","F4:1@63","F13:1@58","F2:1@194","F6:12@89"],"bw":["1@0:60","12@0:-","4@0:-","1@9:-","12@9:-","4@9:56","1@4:-"]}]
PASS   9fde2be8ec855a75 [pair-ac704b0] pred=P6 true=P6 1208ms [{"b":9,"p":6,"ms":1172,"n":9,"ph":["F0:11@137","F9:4@105","F4:6@64","F13:4@82","F2:6@59","F6:6@82"],"bw":["6@0:-","4@0:-","11@0:-"]}]
PASS   acdfb78fab4320db [pair-ac704b0] pred=P12 true=P12 1139ms [{"b":5,"p":12,"ms":1099,"n":10,"ph":["F0:12@69","F9:12@71","F4:12@44","F13:12@64","F2:12@100","F6:12@84"],"bw":["12@0:56","10@0:-","12@9:48","10@9:-"]}]
PASS   9f324dd9320bc7d6 [pair-ac704b0] pred=P5 true=P5 1248ms [{"b":7,"p":5,"ms":1223,"n":13,"ph":["F0:10@105","F9:10@99","F4:5@73","F13:5@64","F2:10@71","F6:5@41"],"bw":["5@0:53","10@0:-","12@0:55","5@9:75","10@9:-","12@9:44","5@4:61"]}]
PASS   4d456a836f6b680e [pair-ac704b0] pred=P4 true=P4 1256ms [{"b":10,"p":4,"ms":1222,"n":14,"ph":["F0:4@71","F9:4@152","F4:5@66","F13:4@92","F2:4@82","F6:4@107"],"bw":["4@0:-","5@0:48","6@0:-","4@9:48","5@9:-","6@9:63","4@4:57","5@4:65"]}]
AVOID  9f1b28ba98e2dc19 [pair-ac704b0] pred=P8 !=P12 1277ms [{"b":2,"p":8,"ms":1246,"n":10,"ph":["F0:-","F9g:8@71","F4:1@98","F13:8@119","F2:2@111","F6:8@105"],"bw":["8@0:-","1@0:-","2@0:71","8@9:75"]}]
PASS   21879138a37010a3 [pair-ac704b0] pred=P7 true=P7 700ms [{"b":8,"p":7,"ms":674,"n":10,"ph":["F0:7@52","F9:7@94","F4:7@73","F13:7@48","F2:7@94","F6:7@47"],"bw":["7@0:29","11@0:-","7@9:44","11@9:-"]}]
SAME!  c204b0e459fc501f [pair-ac704b0] pred=P7 !=P7 1288ms [{"b":5,"p":7,"ms":1252,"n":8,"ph":["F0:7@106","F9:7@202","F4:-","F13g:5@111","F2:-","F6g:8@114"],"bw":["7@0:-","8@0:-"]}]
PASS   6b2346cad3b1cfe9 [pair-ac704b0] pred=P3 true=P3 672ms [{"b":10,"p":3,"ms":646,"n":8,"ph":["F0:3@75","F9:3@116","F4:3@66","F13:3@88","F2:-","F6g:3@57"],"bw":["3@0:40","3@9:42"]}]
AVOID  902540a5870ef625 [pair-ac704b0] pred=P8 !=P2 1196ms [{"b":3,"p":8,"ms":1170,"n":7,"ph":["F0:5@163","F9:8@163","F4:6@158","F13:-","F2g:3@88","F6:8@85"],"bw":["8@0:104"]}]
AVOID  5b27a0d4ffe11681 [pair-ac704b0] pred=P5 !=P8 1282ms [{"b":9,"p":5,"ms":1256,"n":11,"ph":["F0:1@125","F9:5@152","F4:5@137","F13:8@73","F2:-","F6g:5@100"],"bw":["5@0:-","8@0:76","1@0:-","5@9:-","8@9:-"]}]
PASS   71faa6ed5f88314f [pair-ac704b0] pred=P5 true=P5 1184ms [{"b":6,"p":5,"ms":1152,"n":10,"ph":["F0:5@95","F9:5@100","F4:5@133","F13:5@104","F2:5@132","F6:5@91"],"bw":["5@0:60","5@9:-","5@4:-","5@13:-"]}]

--- SUMMARY ---
TRUE pass:     38/40 (95.0%)
FALSE avoided: 25/39 (64.1%)
Timeouts:      0
Errors:        0
Solver size:   22904 / 65536 bytes
```
