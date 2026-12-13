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

CI runs `yarn test:e2e:asyra-fieldscope` in five groups covering configuration,
camera, greenhouse, locale and panels. The runner assigns every browser spec
exactly once, with a 15-minute suite guard and retained failure diagnostics.
Verify visible plants and the canvas separately from application readiness.


Build workspace dependencies before app checks when working in a fresh checkout. E2E must use the current worktree's development server and the configured `APP_URL`, not another checkout on the same port. Retain formal test files and inspect synchronized screenshots for visual changes. Preserve test timeouts and resource guards.

Private changes still need an empty changeset. Review the staged diff, create an English PR, and verify all checks on its current head. Do not infer CI success from a previous head.

Ordinary Vitest files run in one worker so geometry-heavy cases do not compete
with another test file for CPU. Full and affected selections use the same
configuration and the external supervisor's 20-minute deadline and process cleanup.

## Cloudflare Pages

[Cloudflare App delivery](../../workflows/app-cloudflare.md) owns the manual
production workflow. Select **FieldScope - Cloudflare Pages** on `main` for an
isolated deployment to `fieldscope.asyra.dev`. Build from the repository root using Node 24 and locked
Yarn dependencies, serve `dist/frontend`, and preserve `public/_headers`.
Production does not require `APP_URL`; development and E2E do. Pushes and merges
never deploy. Successful local checks do not prove a public deployment.

macOS uses ANGLE Metal. Linux defaults to SwiftShader. Set
`WEBGL_RENDERER=swiftshader` to explicitly select CPU software rendering.
The software renderer keeps the desktop layout at reduced device scale.

For optional Blender inspection, run `node apps/asyra-fieldscope/scripts/export-crop-review.mjs`; it exports the exact current domain meshes and vertex colors to the app-owned `.artifacts/crop-models.json`, without adding runtime assets or dependencies.

Affected validation uses `yarn validate:local --base origin/main --run` at the
repository root. It consumes the same ordinary/profile file selection as CI.
Source dependencies select tests transitively; shared configuration, upstream
packages, removed sources and unknown resource relations retain full coverage.
Profile CI groups run independently on separate runners and only when nonempty;
local profiles remain sequential through the same guarded supervisor.
Browser-spec-only changes run selected specs inside their existing groups;
runtime changes still require the full browser suite.
