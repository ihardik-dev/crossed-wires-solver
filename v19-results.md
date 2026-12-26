# Crossed Wires v19 evaluation

V19 passed 14 of 20 fresh practice rounds (70%). V17 previously passed 23 of 30 fresh rounds (76.7%). Those runs used different puzzles. Neither establishes the pass rate for a 100-round official run. No official submission was made.

## Same-board comparison

Each cell lists confirmed right answers on the positive labels, followed by the count of previously wrong choices avoided on the negative labels. Avoiding a wrong choice leaves the new prediction unresolved.

| Suite | Rounds | V17 correct | V19 correct | V17 avoided | V19 avoided |
| --- | ---: | ---: | ---: | ---: | ---: |
| Development | 79 | 39/40 | 40/40 | 25/39 | 30/39 |
| Historical replay | 60 | 37/39 | 36/39 | 6/21 | 8/21 |
| Cached verdicts | 48 | 31/31 | 27/31 | 0/17 | 7/17 |
| Fresh v19 practice | 20 | 14/14 | 14/14 | 1/6 | 0/6 |

The development and historical rows use QuickJS replays. The cache row uses exact SDK matches from the v17 audit and QuickJS for v19. The practice row uses server verdicts for v19 and QuickJS for v17. No timeouts or runtime errors occurred in the reported runs. Timing can change the number of completed searches.

V17 stays active. V19 recovered one confirmed answer in development and lost five net across the historical and cache suites. It also repeated fewer known wrong choices. The cache suite favors v17 because it was selected by matching that solver's input history. The practice labels come from v19 and favor v19 in the same way. Use a new independent batch before promoting a candidate.

## Dataset provenance

- All 79 original rounds had the full 16 frames.
- Git revisions 5d83eb0, dc158a7 and ce1a6f4 contained 60 more practice verdicts in latest_test_results.md. The replay labels retain their source revision.
- Of 92 remaining local samples, 48 matched saved SDK verdicts when replayed using v17. The other 44 were ungraded and excluded from scoring.
- The 20 new practice rounds were collected with v19 frozen. The four suites contain 207 distinct IDs with 124 confirmed answers and 83 single exclusions. IDs and labels are used only by the evaluation tools. The solver sees rendered pixels.
- Local SDK files and rendered replay frames are excluded from Git. See the README for reproduction commands.

## Candidate changes

V19 normally keeps seven paths per step. It widens the search after an isolated miss and uses a longer stride with a smaller beam after repeated stalls. Four unanimous forward traces can end the first stage early. Near-tied alternatives retain more weight and reverse traces receive less weight because they reuse the same images. If no trace finishes, the solver estimates the nearest plug at the furthest point reached. A fast path skips channel calculations on solid wire pixels.

Screening included four starting phases on the development boards. Alternate centering, direction order, smoothing and denser motion searches did not consistently improve the development results. The final benchmark used the normal starting phase. No inference service was used.
