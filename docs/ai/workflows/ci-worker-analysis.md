# CI worker time and Design created-targets

## Decision

Keep the current four-slot ceiling and test coverage. On the large successful
runs, one group accounted for 94.4% to 98.0% of worker job seconds. Its
dependencies and shared resources tied that group together before job placement.
Extra matrix capacity alone cannot split it.

The time of `created-targets.integration.test.ts` varied with the speed of
other commands on the same worker. Even serial commands slowed down. The
strongest evidence points to variation in worker throughput across runs.
Historical timings cannot isolate host CPU contention, processor speed, I/O,
memory pressure or time spent waiting for the VM.

Measure success by the time from plan start through validation, together
with total runner seconds and unchanged results. For example, in PR #500
the file ran for 272.81 seconds. Halving its duration in a replay saved
only 0.33 seconds because the worker still had other tests to finish.

## What ran

This snapshot covers PRs #490 through #506 in `karote00/asyra` at
commit `e81597f06d46ac6cfb7bbbfe81c5dc74146fec06`. All 27 pull request
runs of [CI](../../../.github/workflows/main.yml) had one attempt.
17 passed, eight failed and two were cancelled. One failed in planning.
Of the 26 plans, three launched one worker, 19 launched two and four
launched four. The job intervals confirm those peaks. There were 47
successful, eight failed and two cancelled worker jobs.

For this comparison, a large plan has at least 250 operations assigned
to workers. This separates the 262–2,029 operation plans from the rest
at 106 or fewer. It is an analysis threshold only. Operations include
individual file checks that can share a process. The 13 large plans
include five successful runs, six failures and two cancellations.

The following columns list groups in order from `g0`. Job seconds include
setup and transfer. F and C mark failed and cancelled jobs. Peak counts
overlapping worker jobs, excluding the planner and validator.

|  PR |         Run | Result    | Planned operations | Job seconds       | Peak |
| --: | ----------: | :-------- | :----------------- | :---------------- | ---: |
| 490 | 51357335019 | failure   | –                  | –                 |    0 |
| 490 | 51358398923 | success   | 523, 8             | 1190, 33          |    2 |
| 491 | 51377331965 | failure   | 847, 15            | 1891, 37          |    2 |
| 491 | 51389290391 | failure   | 847, 15            | 1973, 49          |    2 |
| 491 | 51401089433 | success   | 847, 15            | 1690, 40          |    2 |
| 492 | 51382682040 | success   | 27, 50             | 111, 112          |    2 |
| 493 | 51393968748 | success   | 27                 | 49                |    1 |
| 494 | 51563578959 | failure   | 759, 9             | 2077, 15F         |    2 |
| 494 | 51570953602 | cancelled | 774, 9             | 667C, 27F         |    2 |
| 494 | 51572851136 | success   | 780, 9             | 1437, 30          |    2 |
| 495 | 51608979003 | success   | 76, 13             | 123, 46           |    2 |
| 496 | 51631340358 | success   | 20, 50             | 77, 27            |    2 |
| 497 | 51637186929 | success   | 56, 10             | 62, 30            |    2 |
| 498 | 51649851384 | success   | 30, 6              | 20, 47            |    2 |
| 499 | 51651932731 | success   | 9                  | 37                |    1 |
| 500 | 51672553640 | failure   | 1936, 15, 14, 15   | 438F, 23, 29F, 51 |    4 |
| 500 | 51677170151 | failure   | 1941, 15, 14, 15   | 1031F, 24, 34, 41 |    4 |
| 500 | 51692012533 | failure   | 1982, 13, 15, 16   | 1715F, 34, 33, 45 |    4 |
| 500 | 51698761623 | success   | 1985, 13, 15, 16   | 1707, 35, 29, 37  |    4 |
| 501 | 51755377267 | success   | 52, 5              | 118, 26           |    2 |
| 502 | 51913784977 | success   | 65, 17             | 379, 25           |    2 |
| 503 | 51929238182 | success   | 62, 17             | 327, 29           |    2 |
| 504 | 52076611956 | cancelled | 249, 13            | 307C, 28F         |    2 |
| 504 | 52077161629 | success   | 251, 13            | 736, 41           |    2 |
| 505 | 52081777330 | success   | 27                 | 123               |    1 |
| 506 | 52086828953 | failure   | 103, 3             | 512, 14F          |    2 |
| 506 | 52088405560 | success   | 103, 3             | 347, 23           |    2 |

## Where the time went

[Dispatch](../../../scripts/ci/planning/dispatch.mjs) connects operations
through executed prerequisites, mounts, installation resources, restored
resources and runner affinities. It assigns whole components using relative
costs. A Vitest launch costs four units regardless of the test's duration.
A heavier weight cannot subdivide a connected component.

- In #500, `g0` ran for 1,707 of the 1,775 seconds from plan start to
  validation finish. The three other jobs finished within 37 seconds of
  starting. All four started 6–7 seconds after planning. The 1,985 operations
  in `g0` formed one component. Following dependency and mount edges alone
  from the file reached 735 operations including 592 Vitest launches.
  Including resource and affinity edges reached all 1,985, including 622
  Vitest launches. The other jobs could finish without freeing a slot on
  this runner.
- In both #506 plans, all 103 operations in `g0` formed one component.
  Resources alone connected the 65 Vitest files. The final job lasted
  347 seconds. Its group spent 30.67 seconds preparing, about 21.98 in
  parallel builds and 255.36 in two parallel test waves. Other work took
  22.51 seconds, including serial checks, the intervening fixture and
  replay residual. The job also spent about 16 seconds outside group timing.
- In #505, only one Vitest file ran. It occupied 87.82 of 111.09 group
  seconds. This is a case where optimizing the individual file pays off.
  The fixture workload changed in #505 and preparation changed in #506.
  Equal case counts across those PRs do not establish equal work.

### Within one worker

[Execution](../../../scripts/ci/execution/test-scheduling.mjs) bounds slots
by four, available parallelism and one per 3 GiB of total memory, subject
to any lower process memory limit. The minimum is one. Independent builds
and independent Vitest files run in separate waves. Fixtures, supervised
work, Next.js and other serial commands interrupt them.
Each [Vitest harness](../../../scripts/ci/execution/vitest-child.mjs)
uses one fork worker. Four simultaneous commands can also have helper
processes and threads. Four slots do not guarantee four dedicated CPU cores.

The scheduler orders ready tests by static registrations. In #506 it
counted 82 for the target. The other files in the first four of its wave
were `local-ai-provider` (301), `execution-flow-proof` (88) and
`discovery-delivery` (80). Dynamic data brought the target to 93 cases
at runtime. Raising its priority would gain no earlier slot. The fixture
barrier put `local-operation-tools` (149) in the next wave.

All 13 complete reports for the file recorded 93 passing cases in `g0`.
Four came from failed runs with successful `g0` jobs. Missing reports
contribute no timings. Prep, Group and File are observed seconds. Group
includes preparation. Mean is summed command duration divided by group
time after preparation. It measures average concurrency. Twelve means
exceed three, proving that four slots were in use at some point.

The Peers column counts distinct commands overlapping the file in the replay.
Width is mean concurrent commands during the file, including itself.
Saved is the modeled reduction in group seconds if only the file takes
half as long. A value of zero means other work still determined completion.

|  PR |         Run | Launches |   Prep |   Group | Mean |   File | Peers | Width | Saved |
| --: | ----------: | -------: | -----: | ------: | ---: | -----: | ----: | ----: | ----: |
| 490 | 51358398923 |      484 | 171.96 | 1111.04 | 3.18 | 225.34 |    37 |  3.95 |  0.00 |
| 491 | 51377331965 |      716 | 236.84 | 1840.92 | 3.19 | 347.06 |    41 |  3.97 |  0.00 |
| 491 | 51389290391 |      721 | 263.78 | 1916.39 | 3.19 | 359.11 |    41 |  3.96 |  0.00 |
| 491 | 51401089433 |      721 | 257.85 | 1581.72 | 3.18 | 282.24 |    41 |  3.95 |  0.00 |
| 494 | 51563578959 |      718 | 324.65 | 2011.67 | 3.19 | 364.31 |    41 |  3.95 |  0.00 |
| 494 | 51572851136 |      723 | 220.66 | 1354.90 | 3.14 | 231.99 |    41 |  3.97 |  0.00 |
| 500 | 51698761623 |      778 | 257.99 | 1599.47 | 3.20 | 272.81 |    41 |  3.95 |  0.33 |
| 502 | 51913784977 |       37 |  34.10 |  354.85 | 3.77 | 294.04 |    15 |  3.91 | 15.74 |
| 503 | 51929238182 |       23 |  23.43 |  302.89 | 3.84 | 221.95 |    11 |  4.00 | 22.97 |
| 504 | 52077161629 |      215 | 118.42 |  687.10 | 3.37 | 234.66 |    45 |  3.86 | 10.92 |
| 505 | 52081777330 |        7 |  17.90 |  111.09 | 1.00 |  87.82 |     0 |  1.00 | 43.91 |
| 506 | 52086828953 |       72 |  31.22 |  495.75 | 3.53 | 184.48 |    21 |  4.00 | 11.96 |
| 506 | 52088405560 |       91 |  30.67 |  330.52 | 3.45 | 106.75 |    19 |  4.00 |  7.59 |

## Why the same test can take longer

Use the slower run as the numerator in each comparison. Match a control
by operation ID and key, and exclude the target from all controls. Ratios
use sums of command milliseconds, which include overlapping time.

- **#494** provides the strongest comparison. The target key matched.
  Its ratio was 1.570 (364.31 versus 231.99 seconds). Every one of 562
  other matched Vitest commands was slower, with a combined ratio of
  1.538 (4,434.51 versus 2,883.43 seconds). The 41 tests alongside it
  had a ratio of 1.543. The 25 matched serial type checks had a ratio
  of 1.467. Dividing the target ratio by the broad Vitest ratio leaves
  a 2.1% relative difference. Queue delay, which precedes command timing,
  cannot explain that slowdown.
- **#491** provides a smaller change with matching keys in the first two
  runs. The second took 1.035 times as long for the file and 1.024 times
  as long across 568 other matched Vitest commands. Both runs failed in
  validation. Their worker measurements remain useful for diagnosis.
- **#506** changed the target key. The 184.48 versus 106.75 seconds
  therefore require a weaker comparison. All 11 matched Vitest controls
  were slower by a combined factor of 1.636. Across the 64 other Vitest
  files matched by ID alone the factor was 1.666, against 1.728 for the
  target. The slow run restored 19 builds and executed one. The fast run
  built 20. Preparation took 31.22 and 30.67 seconds respectively. The
  two parallel test waves took an estimated 427.96 versus 255.36 seconds.
  That 172.60-second gap exceeds the observed 165.23-second group gap
  because the faster test run spent more time building.

### Controlled local check

The local experiment ran the full file at the baseline in independent Vitest processes
in four rounds of 1, 4, 4 and 1 concurrent copies. Each used the Node
environment, one worker and a separate result path with file parallelism
and Vitest caching disabled. All ten copies passed all 93 cases. On arm64 macOS with
16 available CPUs and Node 24.22.1, the median per-copy wall times were
43.57 seconds alone and 45.72 seconds in parallel (+4.9%). Median child
user plus system CPU times were 51.88 and 53.83 seconds respectively.
CPU time includes the process tree. The four copies collectively demanded
about 4.7 CPU seconds per second.

This small experiment shows that a single test process can consume more
than one CPU on average with helpers. It cannot measure contention on
the hosted Linux workers. Repeating one file on a host with spare cores
also differs from running a mix of tests on a constrained VM.

## Improvements in priority order

1. **Measure the worker before tuning it.** In a separate instrumentation
   change, record the resolved slot limit and each command's monotonic
   start offset with the existing durations. Capture child CPU time
   separately from wall time where supported. For controlled runner
   experiments, collect CPU pressure, throttling, memory pressure and I/O
   wait over the same intervals. Keep unavailable counters explicit.
   Compare equal input keys, runner class and restore state. Keep all
   measurements outside selection, cache keys, deadlines and pass criteria.
2. **Reduce costs that repeat across the whole group.** Profile the
   57 installation steps in #500 (249.49 of 257.99 preparation seconds)
   and separate private tree setup, transforms, test execution and cleanup
   for the 622 Vitest files. Check reuse of verified immutable inputs
   before adding caches. Preserve private trees and independent reports.
   A uniform 10% reduction in Vitest command durations would save about
   97.72 seconds in #500 and 26.05 seconds in the last #506 replay.
   These are sensitivity estimates. No such speedup has been measured.
3. **Test a lower slot count only as a paired experiment.** At fixed
   durations, three slots stretch the target wave from 282.82 to 385.57
   seconds in #500 and from 145.14 to 191.09 in the last #506 run.
   Three slots would need roughly 27% and 24% shorter command times
   respectively just to break even in those waves. Alternate three and
   four slots on the same input and runner class. Compare both cold and
   restored inputs. Require identical operations, registrations, completions
   and outputs. Check median and tail time through validation and total
   runner seconds before changing a default.
4. **Defer placement changes.** In the last #506 run, the target started
   in the first four and overlapped 19 other commands in succession.
   Its wave still ran for 38.39 seconds after it finished. Even ordering
   Vitest waves using their actual durations, longest first, saved only
   14.12 seconds across the group in replay. Reconsider cross-worker
   build sharing only with a separate design that accounts for verification,
   transfer, cold misses and duplicated installation costs.

## How to reproduce the comparison

1. Read the Actions jobs for each run and attempt. Use
   [scheduleSummary](../../../scripts/ci/hosted/costs.mjs) for successful
   runs. Measure peak jobs using half-open start and end intervals.
   Keep failures and cancellations separate from successful latency.
2. While artifacts are retained, verify the download digests, then match
   `source-plan-1` and `source-group-1-gN` by run, attempt, request,
   head and plan identity. Count assignments from the plan and actual
   launches from [timing.commands](../../../scripts/ci/execution/timings.mjs).
   Check the report key and finished cases for
   [created-targets](../../../apps/asyra-design/server/__tests__/created-targets.integration.test.ts).
   Match controls only among single-operation launches.
3. For each launch in plan order, resolve its IDs to the planned operations.
   Feed those tasks to `runCommands` with four slots and a virtual clock.
   Resolve each pending command at its start plus observed milliseconds.
   Advance to the earliest finish, release ties together and drain pending
   scheduling work before advancing again. Use the original registration
   priority, dependencies, barriers and fixture flags. The single-file
   #505 wave needs only one slot.
4. Intersect each other interval with the target interval. Divide the
   summed intersections by the target duration and add one for Width.
   To estimate savings, rerun admission after changing the chosen durations
   and subtract the new finish from the baseline finish. Keep preparation
   fixed. Baseline replay plus preparation was within 0.35% of observed
   group time in every row. This checks aggregate consistency only.
   Command starts, CPU use, contention feedback and changes to host
   conditions cannot be recovered from elapsed durations alone.
