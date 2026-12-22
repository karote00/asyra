<!-- Generated from sdk/design/RELEASE_NOTES.md; edit the source and regenerate. External links may describe a newer revision. -->

# Design SDK release notes

## Unreleased

Container editors support reversible command and tool extensions, semantic
shortcut remapping, host UI contributions and interactive views on registered
nodes. See [workspace customization](./README.md#customize-one-workspace).
Borrowed canvas sessions retain their minimal controls.

Workspace editors expose `editor.observe('selectionBounds', listener)`. The
listener receives the selection rectangle in workspace coordinates, including
selected hidden and locked elements, or `null` when the selection is empty.

## 0.2.0

Design 0.2.0 uses the published Canvas 0.1.0 runtime.
Start with the [React quickstart](./README.md#draw-your-first-board-in-react)
or the [JavaScript example](./README.md#javascript).

### Update UI placement calls

Rename the React prop and workspace option `uiTargets` to `moveUITo`.
In plain JavaScript, rename `editor.toolGroups.setTargets(map)` to
`editor.toolGroups.moveUITo(map)`. Keep the same map of component IDs to
host element IDs. Pass an empty map to restore all configured placements.

### What a host can do

- Embed the complete editing workspace with `<AsyraDesign />`. A plain JavaScript
  host can mount it with `await createDesign(container)`. Passing an existing
  HTML canvas selects the smaller Rectangle, Select and history API.
- Place built-in or extension controls in the host layout with `moveUITo`
  or `editor.getUI(id).mount(element)`. Use `hideUI` for a custom layout.
  In React, scope controls to their board with `DesignEditorProvider`.
- Discover available operations on each editor through `editor.features`,
  `editor.uiKeys` and `editor.observeKeys`. Bind extension actions to the
  editor passed to the action and compose number, text and checkbox fields.
- Change `disabledFeatures` while the board is open. Installed extension panels
  remain visible and read-only by default. A group can opt into hiding.
- Give each local board a stable `storageKey` to save and restore committed
  edits through IndexedDB. Subscribe to `localSave` for write status and call
  `retrySaving()` after a failed write. A host providing its own document or a
  collaboration service owns that document's persistence.

### React and extension diagnostics

- Hydrated React pages mount the configured editor after hydration. The
  configured board accepts per-instance snapshots and collaboration settings.
- Re-rendering equivalent UI targets after a startup failure reports the
  failure once. Correcting the target retries startup.
- Action collisions report the action and both registration sources. Document
  validation identifies unregistered node types. Replacing a running catalog
  reports the remount required to install the new definitions.

### Integration requirements

Use a browser bundler that can serve the workspace assets. The packed quickstart
is exercised with React 19 in Vite development and production preview. Plain
JavaScript consumers use the root package entry. The published package format
includes JavaScript and TypeScript declarations. Design depends on
`@asyra/sdk-components`; an application using the registry installs only
`@asyra/design`.

For this repository candidate, install both matching archives together before
the shared package is available on the registry:

```sh
npm install ./asyra-sdk-components-0.1.0.tgz ./asyra-design-0.2.0.tgz
```

### Verify an integration

1. Set a storage key, draw a rectangle, undo it, redo it, then reload on the same
   origin. The rectangle should reappear. For a temporary board, omit the key.
2. Move a control to a host element using the [UI guide](./UI.md). Use the
   control there and verify its change on the same board.
3. Use the [feature catalog](./FEATURES.md) to choose a feature to disable.
   For example, disable fills on a board with a filled rectangle. The existing
   fill remains visible. Re-enable the feature to edit its value again.

For general support availability, see the
<a href="https://github.com/karote00/asyra/blob/main/SUPPORT.md" target="_blank" rel="noopener noreferrer">project support policy</a>.
Report security concerns through the
<a href="https://github.com/karote00/asyra/blob/main/SECURITY.md" target="_blank" rel="noopener noreferrer">private reporting process</a>.
