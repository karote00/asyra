## 2026-12-18 - Route CI once and verify local browser evidence before delivery

Repeated change detection and broad test commands made small PR updates repeat
unrelated work. PR #447 replaced the incremental routing strategy with one
operation plan per candidate. Workers execute the remaining work after reuse
checks, and the collector reconciles results against that plan.

The owner chose strict GitHub Actions `validate` and mandatory local E2E
verification by the person or agent delivering the change. This supersedes
Task 6's proposed independent hosted verifier. A web merge cannot verify
local browser receipts. Main records integration and checks affected artifacts.
Daily and weekly runs provide broader regression coverage.

The baseline and follow-up confirmed cross-push reuse. Manual runs
`50259099967` and `50259887605` passed on `cfcd81699`.
See the [completed CI routing plan](../../plans/completed/ci-routing-infrastructure-plan.md#closeout)
at `docs/ai/framework/plans/completed/ci-routing-infrastructure-plan.md`
for the measurements and hardware exclusion. Related commits include
`b9cd01eb7`, `d46facb77`, `c92d5f545` and `c156fe62b`.
