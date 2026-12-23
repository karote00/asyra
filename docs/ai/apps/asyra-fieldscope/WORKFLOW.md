# Workflow

Use a feature worktree based on current `origin/main`. Freeze the task boundary and read the relevant specification before editing. Execute one owner step at a time.

## Local development

Work from the repository root. Build workspace dependencies in this checkout
before starting the App. If `apps/asyra-fieldscope/.env` is missing, create
it from the adjacent `.env.example`. Preserve existing values. The development
server and Playwright use the same local HTTP origin in `APP_URL`. A process
value takes precedence over the file.

Run `yarn start:asyra-fieldscope` to start Vite. The root command delegates to
`yarn workspace @asyra/asyra-fieldscope dev`. Confirm the listener belongs
to this checkout before reusing the server for a browser check.

## Local validation

Use [local validation](../../workflows/local-affected-validation.md) to select
checks for the current work. Preview source checks with `yarn validate:local`.
Add `--run` to execute the authorized selection. A branch comparison does
not authorize running every unrelated local test.

For individual checks, use the applicable commands below. The example
selects the greenhouse test file by its App-relative path. Substitute the
file that covers your change.

```sh
yarn lint:naming
yarn workspace @asyra/asyra-fieldscope test:local --file src/domain/__tests__/greenhouse.test.ts
yarn workspace @asyra/asyra-fieldscope typecheck
yarn workspace @asyra/asyra-fieldscope lint
yarn turbo run react:build --filter=@asyra/asyra-fieldscope --concurrency=2
```

Source dependencies select ordinary and profile tests. Shared configuration,
upstream packages, deleted sources and unknown resource relationships can
require full coverage. Check the selection before running. Ordinary Vitest
files use one worker. Keep functional case and hook timeouts disabled. Retain
the external supervisor's default 20-minute hang guard, process cleanup and
controlled performance budgets. Local profile groups run sequentially. Hosted
profile jobs run only selected nonempty groups on separate runners.

## Browser verification

Ordinary source checks and PR CI do not run browsers. Preview the affected
browser selection with `yarn validate:local --e2e` and execute it with
`yarn validate:local --e2e --run` when applicable. Keep the required local
E2E checks before a push. The selection controls the files to run. Report
desktop GPU requirements separately from software-renderer results.

- `yarn test:e2e:asyra-fieldscope` calls the App's `test:e2e` script for
  direct Playwright runs. Supply the relevant spec path to limit the run.
- `yarn test:e2e:asyra-fieldscope:ci` calls the grouped `test:e2e:ci`
  runner with a fixed local origin. Explicit or scheduled browser runs can
  use this runner with selected files. Its five groups cover configuration,
  camera, greenhouse, locale and panels. It verifies that each spec belongs
  to one group and shares a 15-minute outer budget across selected groups.
  Retain failure diagnostics and verify every selected case.

Verify visible plants and the canvas separately from application readiness.
Preserve formal tests and inspect synchronized screenshots for visual changes.
A successful browser assertion alone cannot establish visual acceptance.

macOS uses ANGLE Metal. Linux defaults to SwiftShader. Set
`WEBGL_RENDERER=swiftshader` to explicitly select CPU software rendering.
The software renderer keeps the desktop layout at reduced device scale.

## Delivery

FieldScope is private. Its development PRs and plan closeout require no
Changeset, including an empty one. Follow the
[package release policy](../../workflows/package-release-validation.md).
Review the staged diff. Follow [Git policy](../../workflows/git-commit-push-policy.md)
for authorization, English PR content and checks on the exact head. A previous
head cannot establish current CI success.

## Cloudflare Pages

[Cloudflare App delivery](../../workflows/app-cloudflare.md) owns the manual
production workflow. Select **FieldScope - Cloudflare Pages** on `main` for an
isolated deployment to `fieldscope.asyra.dev`. Build from the repository root using Node 24 and locked
Yarn dependencies, serve `dist/frontend`, and preserve `public/_headers`.
Production does not require `APP_URL`; development and E2E do. Pushes and merges
never deploy. Successful local checks do not prove a public deployment.

## Optional inspection

For optional Blender inspection, run `node apps/asyra-fieldscope/scripts/export-crop-review.mjs`; it exports the exact current domain meshes and vertex colors to the app-owned `.artifacts/crop-models.json`, without adding runtime assets or dependencies.
