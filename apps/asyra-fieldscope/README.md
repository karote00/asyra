# Asyra FieldScope

Model a four-bay greenhouse in Asyra and Three.js. Edit the structure, soil
beds, drains, netting and supports. Inspect cucumber and cherry tomato plants
at different scales.

If this directory has no `.env`, create it from `.env.example`. Preserve
existing settings. Run `yarn start:asyra-fieldscope` from the repository
root, or use `yarn workspace @asyra/asyra-fieldscope dev`. The development
server and E2E tests share `APP_URL`. See the
[workflow](../../docs/ai/apps/asyra-fieldscope/WORKFLOW.md) for focused
checks, browser selection and process guards.

[Full dimension contract, modeling assumptions, architecture and follow-up plan](../../docs/ai/apps/asyra-fieldscope/README.md)

Each bay is confirmed at 6.3m of beds/drains plus 0.35m on each side,
for a 7m total. The adjoining margins form 0.7m structural strips with steel
posts. Use the layer controls to inspect plants, covers and supports. Change
a dimension and press Enter to commit the edit. Undo and redo use Core history.

The [greenhouse flow](flows/public-greenhouse.flow.json) covers the initial
50m site, a 30m edit and the public entry points. Crop maturity, fruit identity
and geometry remain independent of camera and layer visibility.

The app imports greenhouse geometry, planting and cameras from the
[scene SDK](../../sdk/fieldscope/README.md). The app owns the editor and history.

## Cloudflare Pages deployment

The App is private and is not published to npm. Use the repository's manual
**FieldScope - Cloudflare Pages** workflow on `main`. It installs locked dependencies,
builds the App and its dependency graph, verifies the static artifact, and
publishes `dist/frontend` to `fieldscope.asyra.dev`.
See [Cloudflare App delivery](../../docs/ai/workflows/app-cloudflare.md).

`public/_headers` owns the native Pages response policy. Static delivery does
not need `APP_URL` or host a backend. Missing scripts and APIs return real 404s.
Pushes and merges do not deploy. Scene edits are not persisted yet, so reloads
return to the default settings.

## Product identity

The official product name is Asyra FieldScope, with workspace
`@asyra/asyra-fieldscope` and source root `apps/asyra-fieldscope`.
The hosted Cloudflare project remains `asyra-fieldscope`.
The locale preference remains `greenhouse-workspace.locale`; this rename
does not migrate user data, runtime identifiers, or frozen source evidence.
