# Workflow

Use a feature worktree based on current `origin/main`. Freeze the task boundary and read the relevant specification before editing. Plans with an Inspector flow execute one owner step at a time.

## Local validation

From the repository root:

```sh
yarn lint:naming
yarn workspace @asyra/asyra-fieldscope test:local
yarn workspace @asyra/asyra-fieldscope typecheck
yarn workspace @asyra/asyra-fieldscope lint
yarn turbo run react:build --filter=@asyra/asyra-fieldscope --concurrency=2
yarn workspace @asyra/asyra-fieldscope test:e2e
```

CI runs `yarn test:e2e:asyra-fieldscope`. Its six purpose-based Playwright groups run
sequentially in separate browser processes. A permanent contract test verifies
that the groups assign every browser spec exactly once. Each test retains its
existing individual timeout and the full suite keeps its 15-minute budget; failed group
reports and Playwright diagnostics remain available to CI. Desktop panel toggles,
responsive canvas/state retention and reference-dialog accessibility are separate
cases with 60-second guards; their complete assertions do not share one timer. Software-rendered
runs omit artifact-only page screenshots while retaining interaction checks
and screenshot comparisons that prove canvas behavior.

Readiness assertions for responsive layout, return navigation, the first rendered
robot and the initial recovery owner share their existing case deadlines.
The greenhouse-ready label does not imply that the chassis has drawn; recovery
begins after the first clearance result. Playwright's default five-second
assertion wait is not a separate product responsiveness SLA. Each case retains
its declared deadline. Recovery still proves an enabled independent wrist during
search/detour, the same resumed fruit, preservation of that wrist change and the
existing 30-second resume guard.

Build workspace dependencies before app checks when working in a fresh checkout. E2E must use the current worktree's development server and the configured `APP_URL`, not another checkout on the same port. Retain formal test files and inspect synchronized screenshots for visual changes. Preserve test timeouts and resource guards.

Private changes still need an empty changeset. Review the staged diff, create an English PR, and verify all checks on its current head. Do not infer CI success from a previous head.

Ordinary Vitest files run in one worker so geometry-heavy cases do not compete
with another test file for CPU. Full and affected selections use the same
configuration. Keep every case and assertion, the 10-second per-test deadline,
and the external supervisor's 20-minute deadline and process cleanup unchanged.

## Cloudflare Pages

[Cloudflare App delivery](../../workflows/app-cloudflare.md) owns the manual
production workflow. Select **FieldScope - Cloudflare Pages** on `main` for an
isolated deployment to `fieldscope.asyra.dev`. Build from the repository root using Node 24 and locked
Yarn dependencies, serve `dist/frontend`, and preserve `public/_headers`.
Production does not require `APP_URL`; development and E2E do. Pushes and merges
never deploy. Successful local checks do not prove a public deployment.

The macOS browser suite uses ANGLE Metal to match the desktop GPU. `WEBGL_RENDERER=swiftshader` explicitly selects CPU software rendering; Linux defaults to SwiftShader. Software-rendered cases keep the 1440 × 1100 CSS layout and use a 0.25 device scale factor; the renderer selects level of detail from physical pixels. Software results are not a desktop responsiveness claim. Robot panel-closure and greenhouse panel cases request reduced motion in software-rendered runs and still assert edits, canvas identity and final scene geometry. Hardware-rendered runs retain transitions. Test timeout/resource guards remain unchanged.

For optional Blender inspection, run `node apps/asyra-fieldscope/scripts/export-crop-review.mjs`; it exports the exact current domain meshes and vertex colors to the app-owned `.artifacts/crop-models.json`, without adding runtime assets or dependencies.

Affected validation uses `yarn validate:local --base origin/main --run` at the
repository root. It consumes the same ordinary/profile file selection as CI.
Source dependencies select tests transitively; shared configuration, upstream
packages, removed sources and unknown resource relations retain full coverage.
Profile CI groups run independently on separate runners and only when nonempty;
local profiles remain sequential through the same guarded supervisor.
Browser-spec-only changes run selected specs inside their existing groups;
runtime changes still require the full browser suite.
