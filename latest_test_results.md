# Latest Test Results — Commit `c58934c` (`bcb76f3` on `main`)

- **Branch tested:** `pair-test` (`c58934c`, merged into `origin/main` via PR #1 as `bcb76f3`)
- **Solver size:** `19,498 / 65,536` bytes
- **Date:** 2026-12-25 (IST)

## Summary

| Suite | Result | Timeouts | Errors |
| --- | --- | --- | --- |
| **Live `npm run verify` (10 fresh untouched rounds)** | **`7/10 (70.0%)`** | `0` | `0` |
| **Offline QuickJS WASM (all 79 saved rounds)** | **`TRUE 32/40 (80.0%)` / `FALSE avoided 21/39 (53.8%)`** | `1` | `0` |

### Offline QuickJS Comparison vs `ac704b0`

| Dataset | `ac704b0` | `c58934c` |
| --- | --- | --- |
| Original 64 (`init`–`v13`) | `TRUE 29/31 (93.5%)`, `FALSE avoided 23/33 (69.7%)`, `0` TO | `TRUE 24/31 (77.4%)`, `FALSE avoided 19/33 (57.6%)`, `1` TO |
| Batch `pair-ac704b0` (15 rounds) | `TRUE 8/9 (88.9%)`, `FALSE avoided 2/6 (33.3%)`, `0` TO | `TRUE 8/9 (88.9%)`, `FALSE avoided 2/6 (33.3%)`, `0` TO |
| **Combined 79** | `TRUE 37/40 (92.5%)`, `FALSE avoided 25/39 (64.1%)`, `0` TO | `TRUE 32/40 (80.0%)`, `FALSE avoided 21/39 (53.8%)`, `1` TO |

### Offline QuickJS Per-Batch Breakdown (`c58934c`)

| Batch | PASS | MISS | AVOID | SAME! | Timeout |
| --- | ---: | ---: | ---: | ---: | ---: |
| `init` | 1 | 0 | 4 | 0 | 0 |
| `v10.1` | 1 | 2 | 5 | 1 | 1 |
| `v11` | 8 | 1 | 2 | 4 | 0 |
| `v12` | 6 | 0 | 5 | 4 | 0 |
| `v13` | 8 | 3 | 3 | 5 | 0 |
| `pair-ac704b0` | 8 | 1 | 2 | 4 | 0 |

## Key Observations

1. **`leaderHasMajority` protection worked:** `4d456a836f6b680e` (`TRUE=P4`, which regressed on `ac704b0`) now **passes** on `c58934c`.
2. **Offline WASM vs live speed gap:** On the live SetOfEyes runner, `c58934c` hit **`7/10 (70.0%)`** with `0` timeouts (all `time: 3020`). In local Node.js QuickJS WASM (`bench_quickjs.mjs`), `forwardEnd = t0 + 850` cuts off many rounds after only **1–3 forward phases** (`F9:-` / `F4:-`) and spends the remaining budget on reverse traces (`bw`) that mostly return `-`.
3. **Timeout guard in `solver.js`:** `eaa1e6067ecf39bf [v10.1]` hit `1505ms` in `bench_quickjs.mjs` (interrupt handler at `1.5s`). `verify(leader, 0, t0 + 1030)` starts without checking `Date.now() < hardEnd`, and `traceBase` runs initial `recenter`/setup before entering the deadline-checked step loop.
4. **Live misses (3/10):** `78f5439e855d4bbe` (`answer: 2`), `2163420b25b746ac` (`answer: 1`), `0db8759e8be99b2c` (`answer: 2`). *(Note: these 10 live rounds are not yet dumped into `verified/`.)*
5. **Offline `pair-ac704b0` regression:** `9f324dd9320bc7d6` (`TRUE=P5`) flipped to `MISS pred=P10` because `F4:-` timed out at `forwardEnd` (`ph:["F0:10@59","F9:10@51","F4:-"]`, `bw:["10@0:-","12@0:-","12@0m:-"]`).

---

## 1. Live `npm run verify` Output (10 Fresh Untouched Rounds)

```text
=== ROUND 1 ===
> verify
> setofeyes verify

{"id":"78f5439e855d4bbe","correct":false,"time":3020,"answer":2}
=== ROUND 2 ===
> verify
> setofeyes verify

{"id":"2439dccbd21e84d9","correct":true,"time":3020,"answer":9}
=== ROUND 3 ===
> verify
> setofeyes verify

{"id":"23a11f55e6b8cc76","correct":true,"time":3020,"answer":2}
=== ROUND 4 ===
> verify
> setofeyes verify

{"id":"f5ec815458ba89dd","correct":true,"time":3020,"answer":2}
=== ROUND 5 ===
> verify
> setofeyes verify

{"id":"d4c6ee723faa0a97","correct":true,"time":3020,"answer":10}
=== ROUND 6 ===
> verify
> setofeyes verify

{"id":"2163420b25b746ac","correct":false,"time":3020,"answer":1}
=== ROUND 7 ===
> verify
> setofeyes verify

{"id":"76d83723fc6c595a","correct":true,"time":3020,"answer":8}
=== ROUND 8 ===
> verify
> setofeyes verify

{"id":"f591a3bffc966ff8","correct":true,"time":3020,"answer":4}
=== ROUND 9 ===
> verify
> setofeyes verify

{"id":"432cbf21aa6091fd","correct":true,"time":3020,"answer":7}
=== ROUND 10 ===
> verify
> setofeyes verify

{"id":"0db8759e8be99b2c","correct":false,"time":3020,"answer":2}
```

---

## 2. Full 79-Round Offline QuickJS Benchmark Output (`node bench_quickjs.mjs`)

```text
Benchmarking solver.js (19498 / 65536 bytes) on 79 verified rounds...

PASS   2586cbb300eeb1f7 [init] pred=P10 true=P10 1179ms [{"b":11,"p":10,"ms":1051,"n":3,"ph":["F0:10@48","F9:10@55","F4:-"],"bw":["10@0:-"]}]
AVOID  a67251ce3a0af6a2 [init] pred=P3 !=P2 1324ms [{"b":5,"p":3,"ms":1262,"n":2,"ph":["F0:7@81","F9:3@47"],"bw":["3@0:-","7@0:-","7@0m:-"]}]
AVOID  82c9d352a2a19ca7 [init] pred=P10 !=P8 1340ms [{"b":12,"p":10,"ms":1282,"n":4,"ph":["F0:10@52","F9:10@64","F4:10@43","F13:-"],"bw":["10@0:-","10@9:-"]}]
AVOID  7c79bf9ff49a17b1 [init] pred=P4 !=P9 1213ms [{"b":1,"p":4,"ms":1137,"n":4,"ph":["F0:4@54","F9:4@38","F4:4@38","F13:-"],"bw":["4@0:61","5@0:-"]}]
AVOID  1e5b9defdc697f47 [init] pred=P2 !=P12 1328ms [{"b":3,"p":2,"ms":1272,"n":4,"ph":["F0:12@51","F9:2@46","F4:5@44","F13:-"],"bw":["2@0:-","5@0:-","5@0m:-"]}]
MISS   73d2a9b2e612e62b [v10.1] pred=P1 true=P7 1104ms [{"b":9,"p":1,"ms":1049,"n":2,"ph":["F0:1@65","F9:-"],"bw":["1@0:-"]}]
PASS   fc49ba41b0bacd9a [v10.1] pred=P6 true=P6 1107ms [{"b":12,"p":6,"ms":1034,"n":3,"ph":["F0:6@50","F9:6@54","F4:-"],"bw":["6@0:-"]}]
TIMEOUT eaa1e6067ecf39bf [v10.1] (1505ms)
MISS   bb95aeb16b49721e [v10.1] pred=P6 true=P2 1397ms [{"b":7,"p":6,"ms":1266,"n":2,"ph":["F0:6@57","F9:-"],"bw":["6@0:-","7@0:-","7@0m:-"]}]
AVOID  b70c73c7a5e595e0 [v10.1] pred=P7 !=P11 1349ms [{"b":10,"p":7,"ms":1273,"n":3,"ph":["F0:6@84","F9:7@49","F4:-"],"bw":["7@0:-","6@0:-","6@0m:-"]}]
AVOID  f14545b131382f5e [v10.1] pred=P2 !=P4 1380ms [{"b":1,"p":2,"ms":1283,"n":4,"ph":["F0:2@51","F9:1@54","F4:2@36","F13:-"],"bw":["2@0:-","1@0:-","1@0m:-"]}]
AVOID  f7b5e219f63b92cb [v10.1] pred=P7 !=P9 1340ms [{"b":6,"p":7,"ms":1261,"n":4,"ph":["F0:7@83","F9:7@43","F4:7@47","F13:-"],"bw":["7@0:-","9@0:-","7@9:-"]}]
SAME!  ef837a09fdb728cd [v10.1] pred=P10 !=P10 1345ms [{"b":7,"p":10,"ms":1284,"n":4,"ph":["F0:10@38","F9:10@54","F4:10@42","F13:-"],"bw":["10@0:-","10@9:-"]}]
AVOID  68c44dd038ed765b [v10.1] pred=P3 !=P4 1342ms [{"b":1,"p":3,"ms":1268,"n":2,"ph":["F0:3@91","F9:-"],"bw":["3@0:-","4@0:-","4@0m:-"]}]
AVOID  f0dcda7702b6ab03 [v10.1] pred=P1 !=P10 1177ms [{"b":5,"p":1,"ms":1131,"n":5,"ph":["F0:1@59","F9:2@78","F4:1@52","F13:1@44","F2:-"],"bw":["1@0:45","2@0:-"]}]
PASS   39d703e3c0fc124d [v11] pred=P5 true=P5 1313ms [{"b":6,"p":5,"ms":1272,"n":3,"ph":["F0:5@67","F9:5@46","F4:5@57"],"bw":["5@0:-","3@0:-","5@9:-"]}]
PASS   e2ccdf5ebbd1fd41 [v11] pred=P12 true=P12 1379ms [{"b":12,"p":12,"ms":1301,"n":4,"ph":["F0:12@46","F9:12@31","F4:12@44","F13:-"],"bw":["12@0:-","10@0:-","12@9:-"]}]
MISS   5737273a2fa2f1df [v11] pred=P9 true=P2 1342ms [{"b":5,"p":9,"ms":1274,"n":3,"ph":["F0:9@69","F9:7@78","F4:-"],"bw":["9@0:-","7@0:-","7@0m:-"]}]
PASS   216c5d72bfac8124 [v11] pred=P7 true=P7 1130ms [{"b":2,"p":7,"ms":1060,"n":2,"ph":["F0:7@51","F9:-"],"bw":["7@0:-"]}]
PASS   4418b30fbcf6fea0 [v11] pred=P11 true=P11 1339ms [{"b":12,"p":11,"ms":1265,"n":3,"ph":["F0:6@98","F9:11@36","F4:-"],"bw":["11@0:-","6@0:-","6@0m:-"]}]
PASS   6637c08f39f94d10 [v11] pred=P1 true=P1 1330ms [{"b":8,"p":1,"ms":1263,"n":3,"ph":["F0:1@60","F9:1@39","F4:-"],"bw":["1@0:-","2@0:-","2@0m:-"]}]
PASS   68016141724b0c50 [v11] pred=P4 true=P4 1336ms [{"b":11,"p":4,"ms":1272,"n":3,"ph":["F0:4@49","F9:4@44","F4:8@57"],"bw":["4@0:-","8@0:-","8@0m:-"]}]
PASS   4661fcf0f8040af7 [v11] pred=P3 true=P3 1366ms [{"b":3,"p":3,"ms":1301,"n":3,"ph":["F0:8@58","F9:3@45","F4:-"],"bw":["3@0:-","8@0:-","8@0m:-"]}]
PASS   e2effc13147765b2 [v11] pred=P7 true=P7 1347ms [{"b":3,"p":7,"ms":1274,"n":3,"ph":["F0:7@48","F9:7@66","F4:-"],"bw":["7@0:-","11@0:-","11@0m:-"]}]
SAME!  612ba642848557aa [v11] pred=P3 !=P3 1325ms [{"b":9,"p":3,"ms":1268,"n":3,"ph":["F0:3@59","F9:12@43","F4:3@67"],"bw":["3@0:-","12@0:-","12@0m:-"]}]
SAME!  c8c1913b825ef37f [v11] pred=P2 !=P2 1353ms [{"b":1,"p":2,"ms":1285,"n":3,"ph":["F0:2@61","F9:3@58","F4:1@54"],"bw":["2@0:-","1@0:-","1@0m:-"]}]
AVOID  d1cf4fc04bd8e997 [v11] pred=P1 !=P2 1330ms [{"b":8,"p":1,"ms":1262,"n":2,"ph":["F0:1@79","F9:-"],"bw":["1@0:-","10@0:-","10@0m:-"]}]
SAME!  7cd1d937fc4b15e2 [v11] pred=P6 !=P6 1344ms [{"b":2,"p":6,"ms":1270,"n":4,"ph":["F0:6@36","F9:8@35","F4:6@48","F13:6@39"],"bw":["6@0:-","8@0:-","6@9:-"]}]
AVOID  5b2bd046ac569d29 [v11] pred=P4 !=P11 1342ms [{"b":11,"p":4,"ms":1269,"n":4,"ph":["F0:4@57","F9:4@65","F4:4@62","F13:-"],"bw":["4@0:-","9@0:-","4@9:-"]}]
SAME!  468c450250a2fc51 [v11] pred=P5 !=P5 1317ms [{"b":8,"p":5,"ms":1260,"n":2,"ph":["F0:5@59","F9:-"],"bw":["5@0:-","7@0:-","7@0m:-"]}]
PASS   aa507481f964e1b3 [v12] pred=P7 true=P7 1102ms [{"b":8,"p":7,"ms":1042,"n":3,"ph":["F0:7@44","F9:7@58","F4:-"],"bw":["7@0:-"]}]
PASS   3654a326af801965 [v12] pred=P9 true=P9 1110ms [{"b":5,"p":9,"ms":1048,"n":3,"ph":["F0:9@50","F9:9@59","F4:-"],"bw":["9@0:-"]}]
PASS   4b14d6cf99a93421 [v12] pred=P4 true=P4 1103ms [{"b":9,"p":4,"ms":1030,"n":3,"ph":["F0:4@46","F9:4@37","F4:-"],"bw":["4@0:-"]}]
PASS   e98c3b2f48cdcc5a [v12] pred=P1 true=P1 1335ms [{"b":10,"p":1,"ms":1261,"n":3,"ph":["F0:1@84","F9:-","F4:-"],"bw":["1@0:-","12@0:-","12@0m:-"]}]
PASS   c9c0ca93a98b58f1 [v12] pred=P5 true=P5 1366ms [{"b":5,"p":5,"ms":1263,"n":4,"ph":["F0:3@50","F9:5@52","F4:5@73","F13:-"],"bw":["5@0:-","3@0:-","3@0m:-"]}]
PASS   1be5afe2c4f1e073 [v12] pred=P6 true=P6 1229ms [{"b":6,"p":6,"ms":1139,"n":3,"ph":["F0:6@66","F9:5@92","F4:-"],"bw":["6@0:61","5@0:-"]}]
AVOID  1f8cce38b120a370 [v12] pred=P11 !=P7 1292ms [{"b":7,"p":11,"ms":1264,"n":5,"ph":["F0:7@140","F9:5@85","F4:-","F13:-","F6:11@74"],"bw":["11@0:-","5@0:-","5@0m:-"]}]
SAME!  86bbccd4ef1f5f57 [v12] pred=P4 !=P4 1317ms [{"b":7,"p":4,"ms":1282,"n":4,"ph":["F0:4@39","F9:4@43","F4:4@36","F13:10@98"],"bw":["4@0:-","10@0:-","4@9:-"]}]
SAME!  b218ac8a54d2c670 [v12] pred=P1 !=P1 1375ms [{"b":2,"p":1,"ms":1306,"n":2,"ph":["F0:6@86","F9:1@41"],"bw":["1@0:-","6@0:-","6@0m:-"]}]
SAME!  5620cd454ca36c7d [v12] pred=P12 !=P12 1326ms [{"b":9,"p":12,"ms":1276,"n":4,"ph":["F0:6@68","F9:5@61","F4:12@55","F13:-"],"bw":["12@0:-","5@0:-","5@0m:-"]}]
AVOID  843ad327986a9529 [v12] pred=P10 !=P11 1116ms [{"b":11,"p":10,"ms":1037,"n":2,"ph":["F0:10@109","F9:-"],"bw":["10@0:-"]}]
AVOID  2f354a9e6bef3e73 [v12] pred=P2 !=P9 1345ms [{"b":2,"p":2,"ms":1281,"n":3,"ph":["F0:2@60","F9:9@72","F4:-"],"bw":["2@0:-","9@0:-","9@0m:-"]}]
AVOID  0e5567a58b977e47 [v12] pred=P8 !=P12 1113ms [{"b":8,"p":8,"ms":1040,"n":2,"ph":["F0:8@169","F9:-"],"bw":["8@0:-"]}]
AVOID  8ca17b94b2a93dde [v12] pred=P2 !=P3 1118ms [{"b":2,"p":2,"ms":1031,"n":2,"ph":["F0:2@123","F9:-"],"bw":["2@0:-"]}]
SAME!  d4c03fe8c52de78c [v12] pred=P5 !=P5 1337ms [{"b":11,"p":5,"ms":1278,"n":3,"ph":["F0:2@85","F9:5@43","F4:-"],"bw":["5@0:-","2@0:-","2@0m:-"]}]
MISS   3fe0eb2fc62ef9c4 [v13] pred=P2 true=P7 1083ms [{"b":12,"p":2,"ms":1034,"n":2,"ph":["F0:2@87","F9:-"],"bw":["2@0:-"]}]
MISS   1bb2b029e07522a4 [v13] pred=P4 true=P9 1373ms [{"b":9,"p":4,"ms":1274,"n":3,"ph":["F0:9@89","F9:4@67","F4:-"],"bw":["4@0:-","9@0:-","9@0m:-"]}]
PASS   cdac7de26022efca [v13] pred=P5 true=P5 1096ms [{"b":12,"p":5,"ms":1035,"n":3,"ph":["F0:5@50","F9:5@56","F4:-"],"bw":["5@0:-"]}]
PASS   0f0e2c42ec78dfd1 [v13] pred=P12 true=P12 1344ms [{"b":9,"p":12,"ms":1267,"n":3,"ph":["F0:1@85","F9:12@52","F4:-"],"bw":["12@0:-","1@0:-","1@0m:-"]}]
PASS   158e048183add01a [v13] pred=P2 true=P2 1320ms [{"b":5,"p":2,"ms":1268,"n":3,"ph":["F0:2@78","F9:2@65","F4:-"],"bw":["2@0:-","1@0:-","1@0m:-"]}]
PASS   553e04583d60de88 [v13] pred=P10 true=P10 1344ms [{"b":12,"p":10,"ms":1285,"n":4,"ph":["F0:8@74","F9:10@33","F4:10@61","F13:-"],"bw":["10@0:-","8@0:-","8@0m:-"]}]
PASS   2140e91a4a0d1204 [v13] pred=P3 true=P3 1097ms [{"b":6,"p":3,"ms":1032,"n":2,"ph":["F0:3@72","F9:-"],"bw":["3@0:-"]}]
MISS   400d2e60cbe63b50 [v13] pred=P1 true=P2 1020ms [{"b":8,"p":1,"ms":979,"n":3,"ph":["F0:-","F9:-","F4:-"],"bw":["1@0:-"]}]
PASS   61d3a0cea8ac1c6b [v13] pred=P9 true=P9 1239ms [{"b":1,"p":9,"ms":1206,"n":5,"ph":["F0:9@58","F9:9@41","F4:12@102","F13:9@68","F2:12@72"],"bw":["9@0:77","12@0:-","9@9:124"]}]
PASS   d0ce3c1076bf2fbe [v13] pred=P7 true=P7 1157ms [{"b":10,"p":7,"ms":1130,"n":6,"ph":["F0:7@63","F9:12@72","F4:12@54","F13:7@62","F2:7@48","F6:-"],"bw":["7@0:72","12@0:-"]}]
PASS   26666ff04e5771a4 [v13] pred=P3 true=P3 1273ms [{"b":7,"p":3,"ms":1246,"n":6,"ph":["F0:11@119","F9:-","F4:3@57","F13:3@70","F2:3@81","F6:3@35"],"bw":["3@0:-","5@0:-","5@0m:-"]}]
SAME!  4e27821c7cc75121 [v13] pred=P11 !=P11 1304ms [{"b":9,"p":11,"ms":1264,"n":5,"ph":["F0:11@65","F9:7@80","F4:4@85","F13:7@80","F2:11@57"],"bw":["11@0:-","7@0:69","7@0m:-"]}]
AVOID  915fb38a856da6e9 [v13] pred=P10 !=P6 1292ms [{"b":6,"p":10,"ms":1263,"n":4,"ph":["F0:5@78","F9:10@95","F4:10@115","F13:-"],"bw":["10@0:-","5@0:-","5@0m:-"]}]
SAME!  1b1516930daab068 [v13] pred=P1 !=P1 1213ms [{"b":2,"p":1,"ms":1169,"n":4,"ph":["F0:8@109","F9:12@109","F4:1@80","F13:-"],"bw":["1@0:-","8@0:-","8@0m:-"]}]
SAME!  7f53c950d6a7bb17 [v13] pred=P8 !=P8 1057ms [{"b":7,"p":8,"ms":1026,"n":5,"ph":["F0:8@44","F9:8@74","F4:8@58","F13:8@70","F2:11@38"],"bw":["8@0:82","11@0:-","8@9:89"]}]
SAME!  5851414dc7fc2bf6 [v13] pred=P7 !=P7 1226ms [{"b":11,"p":7,"ms":1187,"n":6,"ph":["F0:9@52","F9:7@65","F4:7@44","F13:-","F2:9@44","F6:9@59"],"bw":["9@0:-","7@0:51","9@9:-"]}]
AVOID  3a63e5b34cd05d90 [v13] pred=P4 !=P6 1298ms [{"b":10,"p":4,"ms":1266,"n":5,"ph":["F0:6@83","F9:-","F4:4@69","F13:7@82","F2:-"],"bw":["4@0:-","6@0:-","6@0m:-"]}]
SAME!  14167ec4ee2cdb21 [v13] pred=P8 !=P8 1302ms [{"b":9,"p":8,"ms":1261,"n":6,"ph":["F0:11@46","F9:8@20","F4:8@43","F13:10@102","F2:8@49","F6:8@36"],"bw":["8@0:-","11@0:57","8@9:-"]}]
AVOID  8d6c7349e074e509 [v13] pred=P7 !=P12 1300ms [{"b":11,"p":7,"ms":1263,"n":6,"ph":["F0:7@54","F9:11@66","F4:12@41","F13:11@83","F2:8@106","F6:7@67"],"bw":["7@0:-","12@0:-","12@0m:-"]}]
SAME!  758f54dc0f75156b [pair-ac704b0] pred=P4 !=P4 1292ms [{"b":7,"p":4,"ms":1261,"n":6,"ph":["F0:4@86","F9:3@81","F4:4@75","F13:4@64","F2:3@60","F6:-"],"bw":["4@0:-","3@0:-","4@9:-"]}]
SAME!  47c7d4a91154ae59 [pair-ac704b0] pred=P1 !=P1 1121ms [{"b":5,"p":1,"ms":1086,"n":6,"ph":["F0:1@44","F9:1@50","F4:1@53","F13:10@33","F2:4@33","F6:4@44"],"bw":["1@0:-","4@0:-","1@9:76"]}]
PASS   2222cfba11ede307 [pair-ac704b0] pred=P8 true=P8 1169ms [{"b":3,"p":8,"ms":1139,"n":4,"ph":["F0:8@60","F9:8@51","F4:8@53","F13:8@68"],"bw":["8@0:48","3@0:-"]}]
PASS   b19fab528fbe873e [pair-ac704b0] pred=P1 true=P1 1279ms [{"b":4,"p":1,"ms":1236,"n":6,"ph":["F0:12@56","F9:1@50","F4:1@44","F13:1@39","F2:12@58","F6:12@43"],"bw":["1@0:59","12@0:-","1@9:46"]}]
PASS   9fde2be8ec855a75 [pair-ac704b0] pred=P6 true=P6 1326ms [{"b":9,"p":6,"ms":1288,"n":4,"ph":["F0:6@51","F9:4@82","F4:7@45","F13:-"],"bw":["6@0:-","7@0:-","7@0m:-"]}]
PASS   acdfb78fab4320db [pair-ac704b0] pred=P12 true=P12 1149ms [{"b":5,"p":12,"ms":1122,"n":5,"ph":["F0:10@42","F9:12@48","F4:12@32","F13:12@54","F2:12@79"],"bw":["12@0:47","10@0:-"]}]
MISS   9f324dd9320bc7d6 [pair-ac704b0] pred=P10 true=P5 1309ms [{"b":7,"p":10,"ms":1265,"n":3,"ph":["F0:10@59","F9:10@51","F4:-"],"bw":["10@0:-","12@0:-","12@0m:-"]}]
PASS   4d456a836f6b680e [pair-ac704b0] pred=P4 true=P4 1335ms [{"b":10,"p":4,"ms":1267,"n":3,"ph":["F0:4@44","F9:4@100","F4:-"],"bw":["4@0:-","2@0:-","2@0m:-"]}]
AVOID  9f1b28ba98e2dc19 [pair-ac704b0] pred=P1 !=P12 1119ms [{"b":2,"p":1,"ms":1044,"n":2,"ph":["F0:-","F9:-"],"bw":["1@0:-"]}]
PASS   21879138a37010a3 [pair-ac704b0] pred=P7 true=P7 1322ms [{"b":8,"p":7,"ms":1266,"n":4,"ph":["F0:7@36","F9:7@60","F4:7@46","F13:-"],"bw":["7@0:-","7@9:54"]}]
SAME!  c204b0e459fc501f [pair-ac704b0] pred=P7 !=P7 1101ms [{"b":5,"p":7,"ms":1033,"n":2,"ph":["F0:7@81","F9:-"],"bw":["7@0:-"]}]
PASS   6b2346cad3b1cfe9 [pair-ac704b0] pred=P3 true=P3 1361ms [{"b":10,"p":3,"ms":1272,"n":4,"ph":["F0:3@52","F9:3@68","F4:3@54","F13:-"],"bw":["3@0:-","3@9:-"]}]
SAME!  902540a5870ef625 [pair-ac704b0] pred=P2 !=P2 1162ms [{"b":3,"p":2,"ms":1035,"n":2,"ph":["F0:2@103","F9:-"],"bw":["2@0:-"]}]
AVOID  5b27a0d4ffe11681 [pair-ac704b0] pred=P5 !=P8 1321ms [{"b":9,"p":5,"ms":1264,"n":2,"ph":["F0:5@78","F9:-"],"bw":["5@0:-","8@0:-","8@0m:-"]}]
PASS   71faa6ed5f88314f [pair-ac704b0] pred=P5 true=P5 1356ms [{"b":6,"p":5,"ms":1283,"n":3,"ph":["F0:5@61","F9:5@67","F4:-"],"bw":["5@0:-","8@0:-","8@0m:-"]}]

--- SUMMARY ---
TRUE pass:     32/40 (80.0%)
FALSE avoided: 21/39 (53.8%)
Timeouts:      1
Errors:        0
Solver size:   19498 / 65536 bytes
```
