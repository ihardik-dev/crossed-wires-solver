# Crossed Wires v18 candidate

Keep v17 active for now. The candidate improved the development benchmark but lost two correct answers on a separate replay. No fresh or official run was made.

## Offline QuickJS

Run `node bench_quickjs.mjs --solver solver-v18.js` from the project root.

| Version | Correct on 40 confirmed answers | Avoided one known wrong answer on 39 rounds |
| --- | --- | --- |
| Committed v17, previously reported | 38 | 25 |
| Local wider steering variant at start of testing | 34 | 27 |
| v18 candidate | 40 | 32 |

The v18 run had zero timeouts and errors. The solver uses 22,208 bytes. Results can vary with CPU load because searches stop at a deadline. The 40 confirmed answers were used for tuning. Avoiding one known mistake leaves eleven possible answers and does not establish a pass.

V18 uses seven beam states at a five-pixel stride, tries a longer final stride after repeated failed traces, stops forward tracing after four unanimous votes and gives reverse votes less weight.

## Separate SDK replay

The 30 cached rounds from the v17 verify section in latest_test_results.md were reserved until after tuning. The SDK reported 21 verified, seven incorrect and two ungraded. Both ungraded answers differ from previously verified correct answers on the same boards. The table uses the SDK's zero-based answers.

| Round | Verified v17 answer | v18 answer |
| --- | --- | --- |
| 807a685cb225fb7e | 8 | 3 |
| 9b539feebe1386f7 | 2 | 1 |

V18 matched 21/30 (70%) versus v17 at 23/30 (76.7%). This replay cannot establish the pass rate on unseen rounds. Keep future evaluation rounds separate from development cases.
