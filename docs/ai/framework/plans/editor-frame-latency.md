# Editor gesture and history latency

## Task - shorten synchronous edits and replay

Framework and App development on 1a5eb59bca1514ae2b7e9dde76d9a093731136ea,
following #457. The editor performance PR owner coordinates review. See the
[original matrix](editor-document-lifecycle.md#performance-protocol) and
[presentation contract](../ARCHITECTURE.md#required-edit-and-presentation-lifecycle).

The scope is Design, Whiteboard and BIM gesture admission, presentation,
commit and replay. Include their focused tests, measurement tools and
directly responsible shared owners only when the App cannot avoid the work.
No new persistence format, dependency, protocol, release, SDK redesign or
merge. Preserve generated consumers when their tracked inputs change.

### Write timeline and review gates

1. Measure the existing input path on a clean build. Record press dispatch,
   the first visibly moved frame, steady movement, release to commit and
   release to next animation callback separately. The callback includes
   synchronous work and microtasks. It cannot measure physical scanout.
   Record Undo and Redo through command completion and the next callback
   where available. Use separate instrumented runs to locate costs.
2. Input System dispatches to the Feature and App movement API. Prefer
   Core's existing selected field reads and computed batches. Resolve
   ownership and coordinate spaces once per gesture. Recheck identity and
   invalidation. Keep authored origins separate from presented values.
3. Preview changes computed fields only. On release submit the final sparse
   values once through the existing Core transaction. Check the last sample,
   reversed axes, no-op, cancellation, lock and group behavior. A selected
   parent cannot replace an independent leaf selection.
4. Trace Props admission, effective projection, event delivery, Factory
   journal and history, then document consumers. Remove repeated work at
   the actual owner. Any shared change must handle ordinary component
   validation, custom getters, shared or nested properties, source order,
   rollback and instance isolation. Prove work counts and invalidation with
   formal tests before accepting a shortcut. Keep the original synchronous
   settlement, observer order and one publication per committed document
   action. Never defer the measured work or discard notifications.
5. Replay the entire action in both directions, checking document values,
   computed values, rendered positions, selection, history depth and
   stationary controls. Confirm an independent second gesture. Preserve
   recovery and ordering on local and network paths. Review the changed
   diff, tradeoffs, direct consumers and measurement tails.

### Iteration review - retained fields and replay

The first dictionary experiment lowered cold input cost but missed the
steady cadence gate. Defining each property at seed time retained cadence
without addressing the cold stall. Reject both. Compare plain writable
layouts and ordered reuse against the original, including load cost and
invalidation. Keep neither if steady movement or the full lifecycle loses.
The measured replay stack also rebuilds owner evidence, policies and ordered
lookups. Prove their safe lifetime on consecutive owners and exact reverse
order, with a changed member as the negative case. Use App readers for the
two pose fields without constructing a complete node. Re-run the same
acceptance matrix after the last implementation change.

### Iteration review - mesh coordinate ownership

The first complete matrix reached the median goal, but BIM Redo still
regressed in an additional three-trial check. A CPU trace identifies
materialization of the last batch during the next binding's eligibility
check. Verify current handles and topology separately from native pose
reads. Preserve exact positions on changed axes, order, rejected updates,
individual edits and queries. Render must retain omitted axes while the
engine's slot store owns its pending values. Check work counts before
changing either owner. Rebuild, repeat the entire matrix and keep the
outlier and the extra check in the review record.

### Acceptance protocol

Use the same Chrome, viewport, DPR, build mode, storage and real input
fixtures on both revisions. Run sequentially with three trials per row.
Keep all samples and report median and worst. Compare the large independent
selections and grouped selection separately. Reprofile a repeatable
regression before accepting any iteration.

- Whiteboard production, 40,000 objects. Use the App's drag-performance
  script with MEASURE_HISTORY=1. Select all and all except one at scale 32
  for 120 moves, then 1,000 live links at scale 16 for 600 moves. Require
  80,000, 79,998 and 2,000 final fields and 608,000 link refreshes in the
  linked case. Reject any stale geometry or incorrect preview.
- Design Taipei, development server and reference document service. Use
  taipei-area-drag-performance with DESIGN_AREA_DRAG=1 and both comparison
  modes for 8,407 and 4,512 selected elements. Include actual socket work.
- BIM hardware renderer and IndexedDB. Use drag-comparison and the current
  delivery diagnostic for 4,512, then multi-101 for 40,000 independent
  leaves with 5,625 stationary and five roots with 45,625 members.
- Aim for 60 Hz steady movement. Require median cadence within one frame
  per second of 60 on the reference display and p95 below 20 ms where
  recorded. Report slow frames even on passing runs. Treat latency as a
  separate distribution. Target at least 10% lower median combined
  press, first frame, release to callback, Undo and Redo cost per editor
  on its largest independent fixture. Inspect each stage separately.
  Investigate any repeatable median regression over 5% and one display
  interval. Do not count commit twice. Keep hardware timing out of unit CI.
- Run targeted owner and consumer tests, type and lint checks, App
  scenarios, relevant builds, naming, security audit and delivery checks.
  Verify the affected local E2E receipt on the exact head before pushing.
  Open a ready PR, follow CI and leave the PR open for review.

### Review on the #457 baseline

The same Mac and Chrome 159.0.8154.110 ran the reference workloads in
sequence. The comparison excludes optional CPU profiling. Whiteboard
runs against an in-memory document. Design includes the reference
document service. BIM uses the hardware renderer. The workloads and
storage costs differ, so compare revisions within a row only.

For each revision the table gives the median and worst of three trials
in milliseconds. Press covers the harness input dispatch, including the
driver boundary where Playwright sends it. First starts with movement.
Next starts at release and includes Commit. BIM records history through command
completion. Design and Whiteboard also await the next callback.
The total is computed per trial as
Press + First + Next + Undo + Redo before taking the median. It excludes
the continuous gesture, setup and time between commands.

| Workload               | Build |       Press |         First |        Commit |          Next |          Undo |          Redo |         Total |
| ---------------------- | ----- | ----------: | ------------: | ------------: | ------------: | ------------: | ------------: | ------------: |
| Whiteboard 40,000      | Base  |   0.3 / 0.4 | 171.3 / 171.8 | 119.6 / 122.7 | 121.8 / 124.9 | 154.0 / 163.5 | 130.8 / 147.0 | 576.3 / 607.0 |
| Whiteboard 40,000      | PR    |   0.4 / 0.5 | 102.6 / 132.1 | 108.9 / 113.8 | 111.1 / 118.3 | 145.2 / 145.7 | 118.5 / 128.1 | 478.5 / 509.4 |
| Whiteboard 39,999      | Base  |   0.5 / 0.5 | 181.5 / 182.5 | 122.2 / 130.3 | 125.3 / 134.0 | 155.8 / 164.1 | 133.3 / 133.5 | 597.6 / 613.4 |
| Whiteboard 39,999      | PR    |   0.5 / 0.6 | 117.0 / 120.4 | 113.3 / 116.1 | 115.6 / 118.5 | 144.8 / 146.3 | 122.9 / 125.0 | 500.6 / 503.5 |
| Whiteboard 1,000 links | Base  |   0.5 / 0.6 |   75.6 / 92.0 |   17.0 / 18.5 |   17.2 / 18.8 |   25.6 / 30.1 |   21.6 / 23.9 | 142.8 / 161.2 |
| Whiteboard 1,000 links | PR    |   0.5 / 0.6 |   63.5 / 65.2 |   16.2 / 16.4 |   16.5 / 16.7 |   24.2 / 30.1 |   21.9 / 22.2 | 127.6 / 132.8 |
| Design 8,407           | Base  | 94.4 / 95.4 |   75.0 / 75.1 |   49.3 / 54.3 |   55.5 / 60.1 | 225.4 / 227.6 | 189.6 / 192.0 | 638.2 / 640.7 |
| Design 8,407           | PR    | 21.2 / 22.5 |   74.1 / 74.9 |   51.7 / 82.6 |   58.0 / 90.8 | 212.6 / 216.7 | 162.9 / 168.1 | 532.8 / 563.7 |
| Design 4,512           | Base  | 55.0 / 55.4 |   41.7 / 42.6 |   31.0 / 32.6 |   34.6 / 36.1 | 135.4 / 136.5 | 105.1 / 105.4 | 372.2 / 373.7 |
| Design 4,512           | PR    | 16.3 / 16.9 |   41.9 / 42.4 |   28.9 / 29.2 |   32.4 / 33.0 | 120.6 / 127.1 |   89.7 / 93.0 | 302.4 / 307.3 |
| BIM 40,000             | Base  | 28.8 / 30.3 | 144.1 / 150.0 | 140.7 / 147.0 | 142.8 / 149.1 | 222.4 / 224.7 | 171.7 / 172.6 | 712.5 / 719.5 |
| BIM 40,000             | PR    |   2.0 / 2.1 | 101.2 / 102.6 | 141.1 / 141.3 | 143.3 / 143.6 | 167.8 / 168.0 | 150.7 / 157.1 | 563.8 / 571.7 |
| BIM 5 roots            | Base  | 30.9 / 34.6 | 208.0 / 214.5 | 168.1 / 173.0 | 170.4 / 175.4 | 276.1 / 287.9 | 220.4 / 240.3 | 908.6 / 947.7 |
| BIM 5 roots            | PR    |   2.8 / 3.0 | 143.8 / 145.5 | 152.5 / 156.1 | 154.9 / 158.4 | 192.1 / 192.5 | 174.1 / 174.4 | 667.4 / 667.8 |
| BIM 4,512              | Base  |   5.5 / 6.3 |   51.6 / 52.7 |   28.5 / 29.6 |   29.6 / 30.6 |   42.4 / 43.6 |   25.8 / 26.6 | 153.1 / 157.5 |
| BIM 4,512              | PR    |   1.7 / 1.9 |   30.4 / 31.2 |   29.0 / 30.6 |   29.9 / 31.5 |   38.2 / 39.2 |   24.7 / 25.3 | 126.3 / 127.7 |

Steady cadence is reported as median and minimum fps. Interval p95 is
the median and largest per-trial p95 in milliseconds. Slow frames count
intervals over 25 ms across the three measured spans. BIM reports the
full span, so individual interval tails are unavailable.

| Workload               |    Base fps |      PR fps |    Base p95 |      PR p95 | Base slow | PR slow |
| ---------------------- | ----------: | ----------: | ----------: | ----------: | --------: | ------: |
| Whiteboard 40,000      | 60.0 / 59.0 | 60.0 / 58.1 | 16.7 / 16.8 | 16.7 / 16.8 |         2 |       3 |
| Whiteboard 39,999      | 59.5 / 59.0 | 59.5 / 59.5 | 16.7 / 16.8 | 16.8 / 16.8 |         3 |       2 |
| Whiteboard 1,000 links | 59.6 / 59.5 | 60.0 / 59.9 | 16.8 / 16.8 | 16.7 / 16.8 |        12 |       1 |
| Design 8,407           | 60.0 / 60.0 | 60.0 / 60.0 | 16.8 / 16.8 | 16.8 / 16.8 |         0 |       0 |
| Design 4,512           | 60.0 / 60.0 | 60.0 / 60.0 | 16.7 / 16.8 | 16.7 / 16.8 |         0 |       0 |
| BIM 40,000             | 60.0 / 60.0 | 60.0 / 59.5 |           - |           - |         - |       - |
| BIM 5 roots            | 60.0 / 60.0 | 60.0 / 60.0 |           - |           - |         - |       - |
| BIM 4,512              | 60.0 / 60.0 | 60.0 / 60.0 |           - |           - |         - |       - |
| BIM cadence            | 60.0 / 60.0 | 60.0 / 60.0 |           - |           - |         - |       - |

The median combined cost fell by 17.0% for Whiteboard 40,000, 16.5% for
Design 8,407 and 20.9% for BIM 40,000. All met the combined and median
cadence goals. On the full Design workload Next increased by 2.5 ms
with a 90.8 ms outlier. BIM 40,000 Next increased by 0.5 ms. The Whiteboard
40,000 low of 58.1 fps includes three slow intervals in a single run.
Other trials stayed near 60. Do not interpret these medians as a bound
on individual pauses.

The earlier iteration had a 55.8 fps BIM run and a 178.2 ms median
Redo on 40,000 members. Three more trials reproduced the Redo cost
(186.5 ms median) with 60 fps. The CPU profile showed that checking a
new binding read pending coordinates on every mesh. A two-member test
counted four slot reads just to bind two batches. It now records zero and
checks a change of axes, query precision and a subsequent individual edit.
The tables use the complete rerun after that change.

The 40,000-member BIM test uses the remaining 5,625 members as stationary
controls. The five-root test moves all 45,625 members separately from
that fixture. The Playwright wall time includes model creation, the
gesture, replay, saving and reloading. The six cases took 25.2 to
25.8 seconds each, compared with 25.4 to 26.2 seconds on the baseline.
These totals cannot isolate model load time.

Focused verification covered 592 tests in 51 files, the shared package
build, three App typechecks and production builds, scoped lint and
formatting, naming, and 27 measured browser trials per revision. The
BIM delivery probe checks all 27,072 deliveries per trial with no preview
publication. Whiteboard checks all three field counts, selection, replay,
stationary controls and 608,000 link refreshes in each linked trial.
The tests use observable outcomes and work counts. CI does not assert
wall-clock limits on user hardware.

### Review of ownership and costs

- Design reads authored positions through Core and the two presented
  values through the computed reader. Checking the growing selection
  bounds can finish early without truncating the move target list.
  Whiteboard reads the same two fields and checks parent metadata without
  materializing each node. BIM resolves each member row once and matches
  every visual identity before consuming a reversed history sample.
  Lock, hierarchy, omitted axes and stationary controls still apply.
- Render owns the lookup because only the runtime knows which handles
  are bound. Spatial engines index visual identity on bind, rename and
  unbind. At query time they still verify live ancestry, handles and
  ambiguity. This trades memory proportional to bound identities for
  avoiding a traversal on each pick. A temporary writer seeds writable
  fields while copying records. The retained objects stay plain. This
  moves allocation work to scene construction and reduces first fractional
  write cost. Loading a scene remains a separate concern.
- SceneTree owns validated order and creates reusable event rows only
  for a changed, admitted sample. Both SceneTree and Render validate
  the entire reversed order before using it. A changed order invalidates
  field admission. A different suffix rebuilds uniqueness from the prefix.
  Reverse order still costs a linear pass. The App cannot decide which
  bindings are valid inside these owners.
- Utils avoids deep operations on primitive numbers. PropsManager shares
  frozen owner evidence only for adjacent fields. Factory resolves journal
  policy before sharing it within replay and preserves distinct shared
  envelopes. Collaboration collects updates once per component between
  structural barriers. Only those owners know the canonical ordering,
  inversion and grouping rules. The extra branches need the accompanying
  mixed-field, duplicate, reversal, mutation and publication tests.
- RenderMesh only transfers axes that a replacement leaves out. The 3D
  Preset checks handle ownership and topology without consuming pending
  coordinates. The slot store accumulates the axis mask until a native
  read or individual update. The cost is maintaining a clear distinction
  between topology lookup and reading a current pose. New callers needing
  positions must use the latter.
- No new SDK or protocol, suppressed observers, deferred settlement or
  translated workspace. Replaying and publishing every changed field is
  still linear. A 60 Hz drag does not guarantee a 16.7 ms press, first
  movement, release or replay. Results do not establish end-to-end
  network performance at 40,000 members.

### Review after the Factory replay correction

The first hosted run caught two internal freezes in history replay. The
existing detail-change handoff test remains unchanged. The channel now
projects a plain policy once per source batch and direction, applying
per-payload overrides independently. The new replay test checks reuse,
separate directions, transaction-end delivery and the unfrozen contract.
The focused Factory, Core and Collaboration runs passed 310 cases across
19 files. No Preset or CI changes were needed for the correction.

All 27 browser trials were repeated against the same baseline and protocol.
The earlier PR rows describe the initial candidate. These results supersede
them for the corrected version. Times are median and worst in milliseconds,
FPS is median and minimum, and slow counts intervals over 25 ms. A dash
means the measurement is unavailable.

| Workload               |       Press |         First |        Commit |          Next |          Undo |          Redo |         Total |         FPS |         P95 | Slow |
| ---------------------- | ----------: | ------------: | ------------: | ------------: | ------------: | ------------: | ------------: | ----------: | ----------: | ---: |
| Whiteboard 40,000      |   0.4 / 0.7 | 105.1 / 107.7 | 112.9 / 124.4 | 115.1 / 126.6 | 146.2 / 150.2 | 120.7 / 126.0 | 493.4 / 494.1 | 60.0 / 60.0 | 16.7 / 16.8 |    0 |
| Whiteboard 39,999      |   0.5 / 0.6 | 116.6 / 120.0 | 114.1 / 115.4 | 116.4 / 117.5 | 147.5 / 154.8 | 122.5 / 126.2 | 507.5 / 509.0 | 59.5 / 59.0 | 16.7 / 16.8 |    3 |
| Whiteboard 1,000 links |   0.6 / 0.7 |   64.8 / 65.9 |   15.8 / 16.2 |   16.0 / 16.5 |   29.2 / 32.3 |   23.0 / 23.2 | 135.0 / 135.5 | 59.9 / 59.8 | 16.7 / 16.7 |    3 |
| Design 8,407           | 21.6 / 22.4 |  73.7 / 103.7 |   47.7 / 51.8 |   54.0 / 58.1 | 208.2 / 226.8 | 160.0 / 165.9 | 513.3 / 576.9 | 60.0 / 60.0 | 16.8 / 16.8 |    0 |
| Design 4,512           | 15.8 / 21.1 |   42.1 / 43.5 |   28.9 / 31.4 |   32.3 / 35.0 | 120.0 / 120.0 |   88.7 / 91.9 | 298.1 / 311.5 | 60.0 / 60.0 | 16.8 / 16.8 |    0 |
| BIM 40,000             |   2.1 / 2.3 |  99.8 / 105.7 | 142.6 / 150.2 | 144.7 / 152.5 | 167.7 / 171.9 | 149.9 / 150.6 | 559.9 / 564.5 | 60.0 / 60.0 |           - |    - |
| BIM 5 roots            |   2.7 / 3.0 | 140.5 / 157.2 | 150.6 / 155.9 | 153.1 / 158.3 | 192.6 / 197.8 | 167.6 / 176.0 | 655.6 / 687.1 | 60.0 / 60.0 |           - |    - |
| BIM 4,512              |   1.4 / 1.6 |   29.9 / 30.6 |   28.1 / 29.5 |   29.1 / 30.5 |   37.3 / 38.6 |   22.6 / 23.2 | 120.1 / 124.5 | 60.0 / 60.0 |           - |    - |
| BIM cadence            |           - |             - |             - |             - |             - |             - |             - | 60.0 / 60.0 |           - |    - |

Median combined cost fell by 14.4% for Whiteboard 40,000, 19.6% for
Design 8,407 and 21.4% for BIM 40,000. The 1,000-link case had a smaller
5.5% combined gain. Its median Undo rose from 25.6 to 29.2 ms and Redo
from 21.6 to 23.0 ms. Each linked run completed 608,000 refreshes with no
stale routes. The cadence and large independent selection targets passed.
Synchronous release and replay still exceed one frame on large documents.
