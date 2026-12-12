<!-- Generated from sdk/README.md; edit the source and regenerate. External links may describe a newer revision. -->

# Asyra SDKs

SDK Components and the Design, Simulation and Whiteboard SDKs are free for commercial use. No account or license key required. <a href="https://github.com/karote00/asyra/blob/main/LICENSE" target="_blank" rel="noopener noreferrer">MIT License</a>.

Choose an SDK based on what your application needs to do.

| I want to… | Start here |
| --- | --- |
| Embed a whiteboard with sticky notes, arrows, editable styles and typed domain nodes | [Try the packaged board](../docs/public/index.md#embed-the-whiteboard-sdk) or use the [Whiteboard SDK guide](whiteboard/README.md). JavaScript or React, local autosave, custom controls and host-owned persistence/collaboration handoffs. |
| Embed a vector editor with drawing tools, layers, a property inspector and Undo/Redo | [Design SDK](design/README.md). Mount the ready-made React component or use JavaScript to attach the editor to a container. The candidate depends on SDK Components. |
| Play a simulation and display a sample at each time step | [Simulation SDK](simulation/README.md). Attach playback tools to a Canvas binding. Your application supplies the model and renders each sample. |
| Build my own tools on a canvas my application already owns | [SDK Components](sdk-components/README.md). Bind the existing HTML canvas with `createCanvas`, mount a tool session and release it when the view closes. Binding preserves existing pixels and registers no drawing tools. |

## Find the implementation

Each package keeps its public entry files at the top of `src/`. Start at
<a href="https://github.com/karote00/asyra/blob/main/sdk/design/src/index.ts" target="_blank" rel="noopener noreferrer">Design</a>, <a href="https://github.com/karote00/asyra/blob/main/sdk/whiteboard/src/index.ts" target="_blank" rel="noopener noreferrer">Whiteboard</a>,
<a href="https://github.com/karote00/asyra/blob/main/sdk/sdk-components/src/index.ts" target="_blank" rel="noopener noreferrer">SDK Components</a> or <a href="https://github.com/karote00/asyra/blob/main/sdk/simulation/src/index.ts" target="_blank" rel="noopener noreferrer">Simulation</a>.
Follow the export for the operation you want to change. Applications import
only the public paths listed in the package's `exports` map.

| Responsibility | Source examples |
| --- | --- |
| TypeScript contracts | <a href="https://github.com/karote00/asyra/blob/main/sdk/design/src/types/editor.ts" target="_blank" rel="noopener noreferrer">Design editor</a>, <a href="https://github.com/karote00/asyra/blob/main/sdk/design/src/types/ui.ts" target="_blank" rel="noopener noreferrer">UI contracts</a>, <a href="https://github.com/karote00/asyra/blob/main/sdk/whiteboard/src/types/board.ts" target="_blank" rel="noopener noreferrer">Whiteboard options</a>, <a href="https://github.com/karote00/asyra/blob/main/sdk/simulation/src/types/frame-scheduler.ts" target="_blank" rel="noopener noreferrer">frame scheduler</a> |
| Supported values and identifiers | <a href="https://github.com/karote00/asyra/blob/main/sdk/design/src/constants/features.ts" target="_blank" rel="noopener noreferrer">Design features</a>, <a href="https://github.com/karote00/asyra/blob/main/sdk/whiteboard/src/constants/slots.ts" target="_blank" rel="noopener noreferrer">Whiteboard slots</a> |
| Extension and field definitions | <a href="https://github.com/karote00/asyra/blob/main/sdk/design/src/definitions/node-field.ts" target="_blank" rel="noopener noreferrer">Design fields</a>, <a href="https://github.com/karote00/asyra/blob/main/sdk/whiteboard/src/definitions/extensions.ts" target="_blank" rel="noopener noreferrer">Whiteboard definitions</a> |
| Mount, session and playback behavior | <a href="https://github.com/karote00/asyra/blob/main/sdk/design/src/runtime/workspace.ts" target="_blank" rel="noopener noreferrer">Design workspace</a>, <a href="https://github.com/karote00/asyra/blob/main/sdk/whiteboard/src/runtime/editor.ts" target="_blank" rel="noopener noreferrer">Whiteboard editor</a>, <a href="https://github.com/karote00/asyra/blob/main/sdk/simulation/src/runtime/playback-clock.ts" target="_blank" rel="noopener noreferrer">playback clock</a> |
| Native UI and React bindings | <a href="https://github.com/karote00/asyra/blob/main/sdk/design/src/ui/inspector-templates.ts" target="_blank" rel="noopener noreferrer">Design inspector</a>, <a href="https://github.com/karote00/asyra/blob/main/sdk/whiteboard/src/react/scope.ts" target="_blank" rel="noopener noreferrer">Whiteboard React scope</a> |

For shared behavior, start in <a href="https://github.com/karote00/asyra/blob/main/sdk/sdk-components/src/shared/definitions/customization.ts" target="_blank" rel="noopener noreferrer">SDK Components</a>.
Its `definitions/` helpers describe extensions, `types/` declares their contracts,
`runtime/` installs them and `react/` adapts them to JSX. The two editor builds
copy these compiled modules into their own `dist/shared/` directory.
The <a href="https://github.com/karote00/asyra/blob/main/docs/ai/sdk/README.md" target="_blank" rel="noopener noreferrer">SDK build guide</a> explains how App Definitions,
build inputs and generated methods fit together.

## Choose the SDK version

Work from the workspace that imports the SDK. Check its dependency declaration, the repository's lockfile and the package actually resolved there. A range such as `^0.2.0` can resolve to different patch versions in different projects. Use the resolved package's README, exports and type declarations when choosing an API.

| Project state | What to do |
| --- | --- |
| The app already resolves the SDK | Use that version, even if it is older or newer than the Skill guide. Keep the dependency declaration and lockfile intact for ordinary feature work. |
| The SDK is declared but dependencies have not been installed | Restore with the project's package manager and lockfile, for example `npm ci` or modern Yarn's `yarn install --immutable`. Check the version resolved by the app afterward. If the manifest and lockfile disagree, surface the conflict before changing the resolution. With no lockfile, honor the declared range or source and report the version installed. |
| The SDK is new to this app | Honor an explicit version, supplied archive or version constraint, including a workspace catalog or override. With no preference or constraint, use the registry's current stable release. The install command in each quickstart is for this case. |

If a requested API is missing, check for an equivalent public API in the installed package. Explain what works on that version and what an upgrade would enable. Change the SDK version and follow its migration guide only when the user chooses an upgrade. After an upgrade, [recheck the app's workarounds](#review-workarounds-after-an-update).

## Start with Design

Follow the [React quickstart](design/README.md#draw-your-first-board-in-react)
or the [JavaScript example](design/README.md#javascript) to draw your first board.
To adapt it to your product, use the [feature catalog](design/FEATURES.md) to
choose which editing tools are available and the [UI guide](design/UI.md) to
place controls in your own layout. For an unpublished build, the
[Design release notes](design/RELEASE_NOTES.md#integration-requirements)
explain how to install the local package archives.

## Using a coding agent

<a href="https://github.com/karote00/asyra/blob/main/plugins/asyra-skill/README.md#install-and-update-with-a-skill-installer" target="_blank" rel="noopener noreferrer">Install Asyra Skill</a>, then describe what your product should do. For example,
ask it to add a drawing board that saves automatically. The same Skill guides
SDK selection, integration and verification. Use the Framework directly when
your product needs behavior beyond the available SDK extension points.

## Maintain an SDK integration

### Diagnose a failure on the installed version

Record the resolved package version and reproduce the symptom on a small copy
of the affected document. Start with the operation named in the report.
For a routing defect, invoke that exact operation on the first board while
the second is active, then inspect both. A
passing check of a different shortcut cannot explain the reported failure. Compare the app's control with the equivalent public
operation on the same editor, using the installed declarations and documented
preconditions. For a suspected built-in control defect, also exercise that
control directly. Verify the affected editor and the underlying data after the
operation. A passing command alongside a failing custom button can point to
the app's event handler or provider. Fix the first reproducible failure.

If a built-in path fails, try a supported alternative on that version. For
example, an app button can issue a public command on its own editor if the
built-in button misroutes it. Exercise the failure conditions, normal product
behavior and affected contracts such as two-board isolation, Undo or reload.
If every public route still corrupts data, contain the affected operation and
keep safe reads available. Keep a minimal reproduction for the SDK owner.
Private imports, direct document mutations and a second editable store bypass
the very guarantees the reproduction should exercise.

### Leave a workaround another developer can retire

Keep a temporary adapter at the app's existing integration point. Alongside
it or its regression, record the resolved SDK version, affected public API,
trigger and expected result, an upstream issue if known, and how to run the
direct reproduction. Keep the product regression green through the adapter.
Keep the direct probe runnable independently, even while it demonstrates the
upstream failure. Run the original failing product test again before reporting a repair.
Record which surrounding behavior belongs to the product,
such as requiring an archive reason. Ordinary custom UI needs no workaround
record. Use the project's existing notes and tests.

### Review workarounds after an update

Read the lockfile and installed package metadata, then the owning SDK's release
notes and migration guide for those versions. A Skill update can identify an
available fix while the app still runs an affected version. Report that option
and keep the working adapter until the user chooses an SDK upgrade. SDK-owned
document conversions belong to the SDK. Follow its instructions for public API
changes. The host owns its custom fields, business rules and integration code.

Find candidates in integration modules, issue references, tests and history,
including adapters without a workaround label. Trace callers and list each public operation the app bypasses, including
those omitted from the release notes. Distinguish intentional customization
from a temporary bypass. For each candidate, run
the original public path **without the adapter** on the installed version
under the original failure conditions. A changelog entry alone cannot verify
a fix. When the probe passes, remove only the bypass, separate the upstream effect
from any app-owned writes combined in the adapter. For example, a required
archive reason must still reject blank input **and store the accepted reason**
when the SDK takes over archiving. Run the original product tests and compare
the resulting fields on each editor before marking the adapter retired. Retain coverage of the
original failure. If the probe still fails or its intent cannot be established,
keep the adapter and report why. In an assessment, report candidates and
evidence before making changes.
