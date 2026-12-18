# Product architecture and workspace commands

Open [the interactive diagram](../../workspace-map.html) in a browser. The file
works offline. A code hosting service may show HTML as source, so download the
file before opening it. Use **Save SVG** for a vector snapshot of the current
view, or print to a landscape PDF.

## Read the three views

- **Products** compares each App from top to bottom. Read across a row to
  compare the same layer. The delivery row shows which App supplies a template
  or an embeddable SDK. Direct use shows internal production dependencies and
  Three.js. Core, Preset and Utils span the Apps that declare them. Profiles
  refer to the actual Preset startup configuration. A custom renderer may
  display 3D content without using the 3D Preset.
- **Dependencies** points from consumer to dependency. A CLI uses its packaged
  template. A template points to the source App from its release configuration
  and to the packages in its own manifest. The rightmost column repeats targets
  to separate internal Framework links from App dependencies. Both appearances
  select the same workspace. Multiple dependency kinds on the same edge share a
  line. Use **Details** to see the individual declarations and root commands.
- **Turbo builds** shows the qualified build prerequisites from the generated
  task graph. Content, templates and generators have no build task. For example,
  Sim builds the Simulation SDK dependency. The Design SDK builds its source App.

Hover to preview links or click to pin a selection. **All paths** follows
dependencies and consumers transitively, keeping the two traversals separate.
These views describe declared workspace dependencies. CI also considers
individual inputs, test ownership, validation cadence and configuration rules
in [affected validation](local-affected-validation.md).

## Run from the repository root

| Intent                                 | Command                                                   |
| -------------------------------------- | --------------------------------------------------------- |
| Start one App                          | `yarn start:asyra-bim`                                    |
| Build one App with its prerequisites   | `yarn build:asyra-framework-site`                         |
| Preview all App tasks without building | `yarn react:build --dry=json`                             |
| Build all Apps                         | `yarn react:build`                                        |
| Check types or lint                    | `yarn typecheck:asyra-office` or `yarn lint:asyra-office` |
| Run ordinary experiment checks         | `yarn test:asyra-relief` or `yarn test:asyra-relief:ci`   |
| Run an explicit local browser check    | `yarn test:e2e:asyra-relief`                              |
| Create a local project                 | `yarn create:asyra-whiteboard my-board`                   |
| Build one SDK or all SDKs              | `yarn build:sdk:design` or `yarn build:sdk`               |
| Run an SDK consumer browser check      | `yarn test:e2e:sdk:design`                                |

Substitute the directory name under `apps/`, `experiments/`, `sdk/` or `create-app/`.
Experiments have individual commands and appear in the dependency and build
views. The Products view and `yarn react:build` cover maintained Apps.
The generator emits commands only for declared capabilities. The private
FieldScope SDK exports TypeScript directly. Its build checks types without
writing artifacts. Use `yarn typecheck:sdk:fieldscope` and
`yarn test:sdk:fieldscope:ci` to check the source. It has no publisher or
browser consumer command. Run the applicable local
browser validation before pushing. Ordinary checks never invoke it.

Release commands remain separate from development checks. The create-app
and full release shortcuts invoke their existing publishers. Use `--plan`
for inspection, for example `yarn release:create-app:starter-app --plan`.
SDK plans such as `yarn release:sdk:simulation --plan` can access the registry
and prepare artifacts. Run publishers only during an authorized release.

## Maintain the diagram

1. Keep package dependencies and commands in each workspace manifest. The
   root workspace patterns define membership. Each build uses the first
   declared command among `build:<package-name>`, `react:build` and `build`.
2. Maintain product order, domain labels and profile membership in
   `scripts/workspace-map/profiles.json`. Keep the corresponding initialization
   files in `scripts/workspace-map/preset-entries.json`.
   Release configurations own the source-to-template mapping.
3. Run `yarn workspaces:sync` to refresh Turbo, generated root shortcuts and
   the offline HTML. Run `yarn workspaces:check` and
   `node --test scripts/__tests__/workspace-{graph,map}.test.mjs` to check drift,
   profile assignments, command targets and diagram links. If public
   documentation inputs changed, refresh them with `yarn docs:public`.
4. Review the generated diff. Keep hand-written root commands outside the
   generated App, SDK and generator command namespaces. A declaration change
   can affect workspace selection. A change to the generator alone checks
   the generated contract without building every product.
