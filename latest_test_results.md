# Latest Test Results — Commit `017cf6e`

- **Branch tested:** `pair-test` (`017cf6e` on `origin/ihardik-dev/stormy-gopher`)
- **Solver size:** `21,170 / 65,536` bytes
- **Date:** 2026-12-25 (IST)

## Summary

| Suite | Result | Timeouts | Errors |
| --- | --- | --- | --- |
| **Live `npm run verify` (20 fresh untouched rounds)** | **`9/20 (45.0%)`** | `0` | `0` |
| **Offline QuickJS WASM (all 79 saved rounds)** | `TRUE 33/40 (82.5%)` / `FALSE avoided 28/39 (71.8%)` *(inflated by P1 fallbacks — see below)* | `0` | `0` |

### Per-Commit Comparison

| Commit | Live `npm run verify` | Offline 79 (TRUE / FALSE avoided / TO) |
| --- | --- | --- |
| `ac704b0` | `9/15 (60.0%)` (0 TO) | `37/40 (92.5%)` / `25/39 (64.1%)` / `0` TO *(64+15 combined)* |
| `c58934c` | `7/10 (70.0%)` (0 TO) | `32/40 (80.0%)` / `21/39 (53.8%)` / `1` TO |
| `017cf6e` | **`9/20 (45.0%)`** (0 TO, 2× `answer: 0`) | `33/40 (82.5%)` / `28/39 (71.8%)` / `0` TO |

### Offline QuickJS Per-Batch Breakdown (`017cf6e`)

| Batch | PASS | MISS | AVOID | SAME! | Timeout |
| --- | ---: | ---: | ---: | ---: | ---: |
| `init` | 1 | 0 | 4 | 0 | 0 |
| `v10.1` | 2 | 2 | 5 | 1 | 0 |
| `v11` | 8 | 1 | 4 | 2 | 0 |
| `v12` | 5 | 1 | 7 | 2 | 0 |
| `v13` | 10 | 1 | 3 | 5 | 0 |
| `pair-ac704b0` | 7 | 2 | 5 | 1 | 0 |

## Key Observations

1. **`phaseBudget` caused 10 all-empty forward traces offline:** `Math.min(timeLeft, Math.ceil(timeLeft / phasesLeft) + 65)` combined with subtracting `STATE_CAPTURE_MS` starved individual traces before reaching bottom plugs. **10/79 rounds** ended with `ph:["F0:-","F9:-","F4:-","F13:-"]` (or `F0..F6` all `-`), `bw:[]`, and defaulted to `P1`. Whenever the old wrong guess was not `P1`, this falsely counted as `AVOID`:
   - `73d2a9b2e612e62b [v10.1]` (MISS, true=P7, pred=P1)
   - `612ba642848557aa [v11]` (AVOID artifact, !=P3, pred=P1)
   - `843ad327986a9529 [v12]` (AVOID artifact, !=P11, pred=P1)
   - `8ca17b94b2a93dde [v12]` (AVOID artifact, !=P3, pred=P1)
   - `d4c03fe8c52de78c [v12]` (AVOID artifact, !=P5, pred=P1)
   - `1b1516930daab068 [v13]` (SAME!, !=P1, pred=P1)
   - `4d456a836f6b680e [pair-ac704b0]` (MISS, true=P4, pred=P1, `ms: 494`)
   - `9f1b28ba98e2dc19 [pair-ac704b0]` (AVOID artifact, !=P12, pred=P1)
   - `c204b0e459fc501f [pair-ac704b0]` (AVOID artifact, !=P7, pred=P1)
   - `902540a5870ef625 [pair-ac704b0]` (AVOID artifact, !=P2, pred=P1)
2. **Two live rounds returned `"answer": 0`:**
   - `2b4cc5a6b62be245` (`correct: false, time: 3020, answer: 0`)
   - `4d92b72d0f7b0982` (`correct: false, time: 3020, answer: 0`)
3. **Speedups & `0` timeouts worked:** Rounds that *did* get enough time per phase ran much faster (e.g. `2586cbb3`: 5 phases + reverse confirm in `784ms` vs `1179ms` on `c58934c`), and `eaa1e606` no longer timed out.

---

## 1. Live `npm run verify` Output (20 Fresh Untouched Rounds)

```text
=== ROUND 1 ===
> verify
> setofeyes verify

{"id":"dabcf38e4e909b98","correct":true,"time":3020,"answer":6}
=== ROUND 2 ===
> verify
> setofeyes verify

{"id":"9b56d46e5467ed64","correct":true,"time":3020,"answer":8}
=== ROUND 3 ===
> verify
> setofeyes verify

{"id":"8205baec9cdd6dfe","correct":false,"time":3020,"answer":4}
=== ROUND 4 ===
> verify
> setofeyes verify

{"id":"1d383ff675203f0a","correct":false,"time":3020,"answer":9}
=== ROUND 5 ===
> verify
> setofeyes verify

{"id":"5d091337551dddb3","correct":false,"time":3020,"answer":9}
=== ROUND 6 ===
> verify
> setofeyes verify

{"id":"233303939a1fa9f9","correct":false,"time":3020,"answer":6}
=== ROUND 7 ===
> verify
> setofeyes verify

{"id":"0ab575257a970d47","correct":true,"time":3020,"answer":4}
=== ROUND 8 ===
> verify
> setofeyes verify

{"id":"250cc4d517641aad","correct":true,"time":3020,"answer":3}
=== ROUND 9 ===
> verify
> setofeyes verify

{"id":"bae08da8476ff6b2","correct":true,"time":3020,"answer":7}
=== ROUND 10 ===
> verify
> setofeyes verify

{"id":"cd34783e187e44a1","correct":true,"time":3020,"answer":3}
=== ROUND 11 ===
> verify
> setofeyes verify

{"id":"617b6ee1d2003ffb","correct":false,"time":3020,"answer":10}
=== ROUND 12 ===
> verify
> setofeyes verify

{"id":"873e6ea17c7d2712","correct":true,"time":3020,"answer":7}
=== ROUND 13 ===
> verify
> setofeyes verify

{"id":"99aafa25cda8747f","correct":true,"time":3020,"answer":4}
=== ROUND 14 ===
> verify
> setofeyes verify

{"id":"898227e82df49b0b","correct":false,"time":3020,"answer":7}
=== ROUND 15 ===
> verify
> setofeyes verify

{"id":"8a0149634a734938","correct":false,"time":3020,"answer":2}
=== ROUND 16 ===
> verify
> setofeyes verify

{"id":"cd03fe7803dd97c0","correct":false,"time":3020,"answer":5}
=== ROUND 17 ===
> verify
> setofeyes verify

{"id":"2b4cc5a6b62be245","correct":false,"time":3020,"answer":0}
=== ROUND 18 ===
> verify
> setofeyes verify

{"id":"4d92b72d0f7b0982","correct":false,"time":3020,"answer":0}
=== ROUND 19 ===
> verify
> setofeyes verify

{"id":"aaf5c7d26026fcac","correct":true,"time":3020,"answer":11}
=== ROUND 20 ===
> verify
> setofeyes verify

{"id":"a5b4166b6aa9432d","correct":false,"time":3020,"answer":9}
```

---

## 2. Full 79-Round Offline QuickJS Benchmark Output (`node bench_quickjs.mjs`)

```text
Benchmarking solver.js (21170 / 65536 bytes) on 79 verified rounds...

PASS   2586cbb300eeb1f7 [init] pred=P10 true=P10 784ms [{"b":11,"p":10,"ms":695,"n":5,"ph":["F0:10@48","F9:10@55","F4:10@53","F13:10@45","F2:10@25"],"bw":["10@0:35"]}]
AVOID  a67251ce3a0af6a2 [init] pred=P3 !=P2 1177ms [{"b":5,"p":3,"ms":1134,"n":6,"ph":["F0:7@81","F9:-","F4:11@57","F13:9@88","F2:3@64","F6:3@35"],"bw":["3@0:50"]}]
AVOID  82c9d352a2a19ca7 [init] pred=P10 !=P8 1270ms [{"b":12,"p":10,"ms":1235,"n":5,"ph":["F0:10@52","F9:10@64","F4:10@43","F13:10@64","F2:-"],"bw":["10@0:-"]}]
AVOID  7c79bf9ff49a17b1 [init] pred=P4 !=P9 1206ms [{"b":1,"p":4,"ms":1143,"n":5,"ph":["F0:4@54","F9:4@38","F4:4@38","F13:4@54","F2:4@72"],"bw":["4@0:61"]}]
AVOID  1e5b9defdc697f47 [init] pred=P2 !=P12 1280ms [{"b":3,"p":2,"ms":1196,"n":4,"ph":["F0:-","F9:2@46","F4:2@50","F13:2@43"],"bw":["2@0:51"]}]
MISS   73d2a9b2e612e62b [v10.1] pred=P1 true=P7 1190ms [{"b":9,"p":1,"ms":1133,"n":4,"ph":["F0:-","F9:-","F4:-","F13:-"],"bw":[]}]
PASS   fc49ba41b0bacd9a [v10.1] pred=P6 true=P6 1281ms [{"b":12,"p":6,"ms":1207,"n":4,"ph":["F0:-","F9:6@54","F4:6@79","F13:6@46"],"bw":["6@0:-"]}]
PASS   eaa1e6067ecf39bf [v10.1] pred=P4 true=P4 1272ms [{"b":12,"p":4,"ms":1206,"n":5,"ph":["F0:4@39","F9:4@41","F4:4@47","F13:4@60","F2:-"],"bw":["4@0:-"]}]
MISS   bb95aeb16b49721e [v10.1] pred=P6 true=P2 1274ms [{"b":7,"p":6,"ms":1216,"n":4,"ph":["F0:6@57","F9:2@158","F4:2@109","F13:-"],"bw":["6@0:-"]}]
AVOID  b70c73c7a5e595e0 [v10.1] pred=P7 !=P11 1272ms [{"b":10,"p":7,"ms":1208,"n":4,"ph":["F0:-","F9:7@49","F4:6@98","F13:7@42"],"bw":["7@0:-"]}]
AVOID  f14545b131382f5e [v10.1] pred=P2 !=P4 1171ms [{"b":1,"p":2,"ms":1105,"n":5,"ph":["F0:2@51","F9:1@54","F4:2@36","F13:2@72","F2:2@32"],"bw":["2@0:51"]}]
AVOID  f7b5e219f63b92cb [v10.1] pred=P7 !=P9 1272ms [{"b":6,"p":7,"ms":1202,"n":5,"ph":["F0:7@83","F9:7@43","F4:7@47","F13:7@41","F2:-"],"bw":["7@0:59"]}]
SAME!  ef837a09fdb728cd [v10.1] pred=P10 !=P10 1269ms [{"b":7,"p":10,"ms":1218,"n":5,"ph":["F0:10@38","F9:10@54","F4:10@42","F13:10@39","F2:-"],"bw":["10@0:-"]}]
AVOID  68c44dd038ed765b [v10.1] pred=P2 !=P4 1270ms [{"b":1,"p":2,"ms":1211,"n":4,"ph":["F0:-","F9:2@62","F4:4@89","F13:-"],"bw":["2@0:-"]}]
AVOID  f0dcda7702b6ab03 [v10.1] pred=P1 !=P10 1270ms [{"b":5,"p":1,"ms":1207,"n":4,"ph":["F0:1@59","F9:2@78","F4:1@52","F13:1@44"],"bw":["1@0:-"]}]
PASS   39d703e3c0fc124d [v11] pred=P5 true=P5 1188ms [{"b":6,"p":5,"ms":1116,"n":4,"ph":["F0:-","F9:5@46","F4:5@57","F13:-"],"bw":[]}]
PASS   e2ccdf5ebbd1fd41 [v11] pred=P12 true=P12 1197ms [{"b":12,"p":12,"ms":1006,"n":5,"ph":["F0:12@46","F9:12@31","F4:12@44","F13:12@41","F2:12@29"],"bw":["12@0:42"]}]
MISS   5737273a2fa2f1df [v11] pred=P7 true=P2 1269ms [{"b":5,"p":7,"ms":1101,"n":7,"ph":["F0:9@69","F9:12@77","F4:7@65","F13:4@89","F2:2@58","F6:7@63","F11:-"],"bw":["7@0:-"]}]
PASS   216c5d72bfac8124 [v11] pred=P7 true=P7 1254ms [{"b":2,"p":7,"ms":1218,"n":5,"ph":["F0:7@51","F9:-","F4:7@78","F13:7@48","F2:7@54"],"bw":["7@0:-"]}]
PASS   4418b30fbcf6fea0 [v11] pred=P11 true=P11 1266ms [{"b":12,"p":11,"ms":1231,"n":4,"ph":["F0:6@98","F9:11@36","F4:7@68","F13:10@156"],"bw":["11@0:-"]}]
PASS   6637c08f39f94d10 [v11] pred=P1 true=P1 1270ms [{"b":8,"p":1,"ms":1215,"n":5,"ph":["F0:1@60","F9:1@39","F4:1@51","F13:1@48","F2:-"],"bw":["1@0:-"]}]
PASS   68016141724b0c50 [v11] pred=P4 true=P4 1245ms [{"b":11,"p":4,"ms":1188,"n":5,"ph":["F0:4@49","F9:4@44","F4:8@57","F13:4@22","F2:4@36"],"bw":["4@0:46"]}]
PASS   4661fcf0f8040af7 [v11] pred=P3 true=P3 1273ms [{"b":3,"p":3,"ms":1201,"n":5,"ph":["F0:8@58","F9:3@45","F4:3@48","F13:3@60","F2:-"],"bw":["3@0:-"]}]
PASS   e2effc13147765b2 [v11] pred=P7 true=P7 1271ms [{"b":3,"p":7,"ms":1218,"n":4,"ph":["F0:7@48","F9:11@68","F4:-","F13:7@102"],"bw":["7@0:-"]}]
AVOID  612ba642848557aa [v11] pred=P1 !=P3 1275ms [{"b":9,"p":1,"ms":974,"n":4,"ph":["F0:-","F9:-","F4:-","F13:-"],"bw":[]}]
SAME!  c8c1913b825ef37f [v11] pred=P2 !=P2 1271ms [{"b":1,"p":2,"ms":1208,"n":4,"ph":["F0:2@61","F9:3@58","F4:1@54","F13:-"],"bw":["2@0:-"]}]
AVOID  d1cf4fc04bd8e997 [v11] pred=P8 !=P2 1278ms [{"b":8,"p":8,"ms":1214,"n":4,"ph":["F0:-","F9:8@84","F4:10@146","F13:1@87"],"bw":["8@0:-"]}]
SAME!  7cd1d937fc4b15e2 [v11] pred=P6 !=P6 1274ms [{"b":2,"p":6,"ms":1223,"n":5,"ph":["F0:6@36","F9:8@35","F4:6@48","F13:6@39","F2:6@37"],"bw":["6@0:-","8@0:-"]}]
AVOID  5b2bd046ac569d29 [v11] pred=P4 !=P11 1274ms [{"b":11,"p":4,"ms":1208,"n":5,"ph":["F0:4@57","F9:4@65","F4:4@64","F13:8@59","F2:-"],"bw":["4@0:-"]}]
AVOID  468c450250a2fc51 [v11] pred=P12 !=P5 1275ms [{"b":8,"p":12,"ms":1215,"n":4,"ph":["F0:5@59","F9:2@86","F4:12@55","F13:-"],"bw":["12@0:-"]}]
PASS   aa507481f964e1b3 [v12] pred=P7 true=P7 1275ms [{"b":8,"p":7,"ms":1209,"n":4,"ph":["F0:7@44","F9:8@87","F4:7@58","F13:-"],"bw":["7@0:-"]}]
PASS   3654a326af801965 [v12] pred=P9 true=P9 1297ms [{"b":5,"p":9,"ms":1213,"n":5,"ph":["F0:9@50","F9:2@114","F4:9@58","F13:9@59","F2:-"],"bw":["9@0:-"]}]
PASS   4b14d6cf99a93421 [v12] pred=P4 true=P4 1290ms [{"b":9,"p":4,"ms":1134,"n":4,"ph":["F0:4@46","F9:4@37","F4:4@89","F13:4@43"],"bw":["4@0:-"]}]
MISS   e98c3b2f48cdcc5a [v12] pred=P12 true=P1 1271ms [{"b":10,"p":12,"ms":1200,"n":5,"ph":["F0:-","F9:-","F4:-","F13:12@66","F2:-"],"bw":["12@0:-"]}]
PASS   c9c0ca93a98b58f1 [v12] pred=P5 true=P5 1269ms [{"b":5,"p":5,"ms":1210,"n":5,"ph":["F0:3@50","F9:5@52","F4:5@73","F13:8@60","F2:-"],"bw":["5@0:-"]}]
PASS   1be5afe2c4f1e073 [v12] pred=P6 true=P6 1184ms [{"b":6,"p":6,"ms":1128,"n":4,"ph":["F0:6@66","F9:-","F4:-","F13:-"],"bw":[]}]
AVOID  1f8cce38b120a370 [v12] pred=P5 !=P7 1268ms [{"b":7,"p":5,"ms":1214,"n":4,"ph":["F0:-","F9:5@85","F4:-","F13:11@143"],"bw":["5@0:-"]}]
SAME!  86bbccd4ef1f5f57 [v12] pred=P4 !=P4 1274ms [{"b":7,"p":4,"ms":1217,"n":4,"ph":["F0:4@39","F9:4@43","F4:4@36","F13:10@98"],"bw":["4@0:-"]}]
SAME!  b218ac8a54d2c670 [v12] pred=P1 !=P1 1187ms [{"b":2,"p":1,"ms":1090,"n":4,"ph":["F0:-","F9:1@41","F4:-","F13:-"],"bw":[]}]
AVOID  5620cd454ca36c7d [v12] pred=P6 !=P12 1270ms [{"b":9,"p":6,"ms":1216,"n":4,"ph":["F0:6@68","F9:6@72","F4:12@53","F13:6@58"],"bw":["6@0:87"]}]
AVOID  843ad327986a9529 [v12] pred=P1 !=P11 1217ms [{"b":11,"p":1,"ms":857,"n":4,"ph":["F0:-","F9:-","F4:-","F13:-"],"bw":[]}]
AVOID  2f354a9e6bef3e73 [v12] pred=P2 !=P9 1278ms [{"b":2,"p":2,"ms":1177,"n":4,"ph":["F0:2@60","F9:-","F4:2@56","F13:-"],"bw":["2@0:-"]}]
AVOID  0e5567a58b977e47 [v12] pred=P3 !=P12 1265ms [{"b":8,"p":3,"ms":1233,"n":6,"ph":["F0:8@169","F9:7@128","F4:3@57","F13:1@99","F2:3@72","F6:-"],"bw":["3@0:-"]}]
AVOID  8ca17b94b2a93dde [v12] pred=P1 !=P3 1177ms [{"b":2,"p":1,"ms":1124,"n":4,"ph":["F0:-","F9:-","F4:-","F13:-"],"bw":[]}]
AVOID  d4c03fe8c52de78c [v12] pred=P1 !=P5 1183ms [{"b":11,"p":1,"ms":1129,"n":4,"ph":["F0:-","F9:-","F4:-","F13:-"],"bw":[]}]
PASS   3fe0eb2fc62ef9c4 [v13] pred=P7 true=P7 1272ms [{"b":12,"p":7,"ms":1207,"n":4,"ph":["F0:-","F9:7@66","F4:-","F13:7@56"],"bw":["7@0:-"]}]
PASS   1bb2b029e07522a4 [v13] pred=P9 true=P9 1112ms [{"b":9,"p":9,"ms":1054,"n":5,"ph":["F0:9@89","F9:11@113","F4:9@66","F13:2@71","F2:9@66"],"bw":["9@0:66"]}]
PASS   cdac7de26022efca [v13] pred=P5 true=P5 1268ms [{"b":12,"p":5,"ms":1227,"n":5,"ph":["F0:5@50","F9:5@56","F4:5@62","F13:5@71","F2:5@57"],"bw":["5@0:-","8@0:-"]}]
PASS   0f0e2c42ec78dfd1 [v13] pred=P12 true=P12 1269ms [{"b":9,"p":12,"ms":1217,"n":4,"ph":["F0:1@85","F9:12@52","F4:4@130","F13:12@69"],"bw":["12@0:55"]}]
PASS   158e048183add01a [v13] pred=P2 true=P2 1179ms [{"b":5,"p":2,"ms":1103,"n":4,"ph":["F0:2@78","F9:2@65","F4:-","F13:-"],"bw":["2@0:-"]}]
PASS   553e04583d60de88 [v13] pred=P10 true=P10 1290ms [{"b":12,"p":10,"ms":1193,"n":5,"ph":["F0:8@74","F9:10@33","F4:10@61","F13:10@40","F2:10@52"],"bw":["10@0:-"]}]
MISS   2140e91a4a0d1204 [v13] pred=P2 true=P3 1275ms [{"b":6,"p":2,"ms":1198,"n":4,"ph":["F0:-","F9:2@84","F4:3@86","F13:-"],"bw":["2@0:-"]}]
PASS   400d2e60cbe63b50 [v13] pred=P2 true=P2 1160ms [{"b":8,"p":2,"ms":1133,"n":5,"ph":["F0:-","F9:-","F4:-","F13:2@70","F2:2@68"],"bw":["2@0:81"]}]
PASS   61d3a0cea8ac1c6b [v13] pred=P9 true=P9 1164ms [{"b":1,"p":9,"ms":1130,"n":6,"ph":["F0:9@58","F9:9@41","F4:12@102","F13:9@68","F2:12@72","F6:9@71"],"bw":["9@0:77"]}]
PASS   d0ce3c1076bf2fbe [v13] pred=P7 true=P7 1189ms [{"b":10,"p":7,"ms":1158,"n":6,"ph":["F0:7@63","F9:12@72","F4:12@54","F13:7@62","F2:7@48","F6:7@74"],"bw":["7@0:72"]}]
PASS   26666ff04e5771a4 [v13] pred=P3 true=P3 1260ms [{"b":7,"p":3,"ms":1229,"n":6,"ph":["F0:11@119","F9:-","F4:3@57","F13:3@70","F2:3@81","F6:3@35"],"bw":["3@0:-","5@0:-"]}]
AVOID  4e27821c7cc75121 [v13] pred=P7 !=P11 1266ms [{"b":9,"p":7,"ms":1236,"n":4,"ph":["F0:11@65","F9:7@80","F4:4@85","F13:7@80"],"bw":["7@0:73"]}]
AVOID  915fb38a856da6e9 [v13] pred=P7 !=P6 1184ms [{"b":6,"p":7,"ms":1129,"n":4,"ph":["F0:5@78","F9:7@67","F4:-","F13:-"],"bw":[]}]
SAME!  1b1516930daab068 [v13] pred=P1 !=P1 1184ms [{"b":2,"p":1,"ms":1119,"n":4,"ph":["F0:-","F9:-","F4:-","F13:-"],"bw":[]}]
SAME!  7f53c950d6a7bb17 [v13] pred=P8 !=P8 1275ms [{"b":7,"p":8,"ms":1213,"n":5,"ph":["F0:8@44","F9:8@74","F4:8@58","F13:8@70","F2:-"],"bw":["8@0:-"]}]
SAME!  5851414dc7fc2bf6 [v13] pred=P7 !=P7 1273ms [{"b":11,"p":7,"ms":1219,"n":4,"ph":["F0:9@52","F9:7@65","F4:7@44","F13:-"],"bw":["7@0:-"]}]
AVOID  3a63e5b34cd05d90 [v13] pred=P4 !=P6 1274ms [{"b":10,"p":4,"ms":1204,"n":4,"ph":["F0:-","F9:-","F4:4@69","F13:-"],"bw":["4@0:-"]}]
SAME!  14167ec4ee2cdb21 [v13] pred=P8 !=P8 1181ms [{"b":9,"p":8,"ms":1130,"n":4,"ph":["F0:11@46","F9:8@20","F4:-","F13:-"],"bw":[]}]
SAME!  8d6c7349e074e509 [v13] pred=P12 !=P12 1299ms [{"b":11,"p":12,"ms":1173,"n":4,"ph":["F0:7@54","F9:8@69","F4:12@41","F13:11@83"],"bw":["12@0:-"]}]
AVOID  758f54dc0f75156b [pair-ac704b0] pred=P3 !=P4 1273ms [{"b":7,"p":3,"ms":1192,"n":4,"ph":["F0:4@86","F9:3@81","F4:-","F13:-"],"bw":["3@0:-"]}]
AVOID  47c7d4a91154ae59 [pair-ac704b0] pred=P10 !=P1 1249ms [{"b":5,"p":10,"ms":1178,"n":4,"ph":["F0:1@44","F9:2@95","F4:9@78","F13:10@33"],"bw":["10@0:-"]}]
PASS   2222cfba11ede307 [pair-ac704b0] pred=P8 true=P8 1186ms [{"b":3,"p":8,"ms":1137,"n":4,"ph":["F0:8@60","F9:8@51","F4:8@57","F13:-"],"bw":[]}]
PASS   b19fab528fbe873e [pair-ac704b0] pred=P1 true=P1 1161ms [{"b":4,"p":1,"ms":1099,"n":4,"ph":["F0:12@56","F9:1@50","F4:1@44","F13:1@39"],"bw":["1@0:59"]}]
MISS   9fde2be8ec855a75 [pair-ac704b0] pred=P7 true=P6 1179ms [{"b":9,"p":7,"ms":1129,"n":4,"ph":["F0:6@51","F9:-","F4:7@45","F13:-"],"bw":[]}]
PASS   acdfb78fab4320db [pair-ac704b0] pred=P12 true=P12 1283ms [{"b":5,"p":12,"ms":1181,"n":4,"ph":["F0:10@42","F9:12@48","F4:12@32","F13:12@54"],"bw":["12@0:-"]}]
PASS   9f324dd9320bc7d6 [pair-ac704b0] pred=P5 true=P5 1270ms [{"b":7,"p":5,"ms":1218,"n":5,"ph":["F0:10@59","F9:10@51","F4:5@43","F13:5@41","F2:-"],"bw":["5@0:-"]}]
MISS   4d456a836f6b680e [pair-ac704b0] pred=P1 true=P4 1238ms [{"b":10,"p":1,"ms":494,"n":3,"ph":["F0:-","F9:-","F4:-"],"bw":[]}]
AVOID  9f1b28ba98e2dc19 [pair-ac704b0] pred=P1 !=P12 1192ms [{"b":2,"p":1,"ms":1086,"n":4,"ph":["F0:-","F9:-","F4:-","F13:-"],"bw":[]}]
PASS   21879138a37010a3 [pair-ac704b0] pred=P7 true=P7 1267ms [{"b":8,"p":7,"ms":1181,"n":5,"ph":["F0:7@36","F9:7@60","F4:7@46","F13:7@32","F2:7@53"],"bw":["7@0:29"]}]
AVOID  c204b0e459fc501f [pair-ac704b0] pred=P1 !=P7 1092ms [{"b":5,"p":1,"ms":1023,"n":5,"ph":["F0:-","F9:-","F4:-","F13:-","F6:-"],"bw":[]}]
PASS   6b2346cad3b1cfe9 [pair-ac704b0] pred=P3 true=P3 1272ms [{"b":10,"p":3,"ms":1218,"n":5,"ph":["F0:3@52","F9:3@68","F4:3@54","F13:3@66","F2:-"],"bw":["3@0:-"]}]
AVOID  902540a5870ef625 [pair-ac704b0] pred=P1 !=P2 1182ms [{"b":3,"p":1,"ms":1108,"n":4,"ph":["F0:-","F9:-","F4:-","F13:-"],"bw":[]}]
SAME!  5b27a0d4ffe11681 [pair-ac704b0] pred=P8 !=P8 1271ms [{"b":9,"p":8,"ms":1213,"n":4,"ph":["F0:8@87","F9:-","F4:-","F13:-"],"bw":["8@0:-"]}]
PASS   71faa6ed5f88314f [pair-ac704b0] pred=P5 true=P5 1269ms [{"b":6,"p":5,"ms":1222,"n":4,"ph":["F0:5@61","F9:5@67","F4:5@79","F13:5@66"],"bw":["5@0:-"]}]

--- SUMMARY ---
TRUE pass:     33/40 (82.5%)
FALSE avoided: 28/39 (71.8%)
Timeouts:      0
Errors:        0
Solver size:   21170 / 65536 bytes
```
