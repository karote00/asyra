# App delivery

Base 1aca13369. The delivery owner implements this plan through review in one PR.
No public publishing, deployment, framework mutation, document format or editor behavior changes.

## Implement and verify delivery

Design and Whiteboard own their workspace, commands, tools, UI and persistence.
The CLI delivers editable sources. SDK builds consume the same App entrypoints.
React adapts the native SDK. Keep native defineNode and inline JSX placement.
Preserve instance isolation, explicit Factory sharing and editor-local key ownership.

Design review found 14 stale template paths, an exported build hook referencing
repository scripts and no Whiteboard CLI. A single generated UI or declaration
model would erase real product choices. Instead share infrastructure and keep
typed policies beside their owners. Use the existing release configs, public
package versions, Turbo graph, API Extractor, preset and shared editor host.

1. Source distribution. Generate both self-contained CLI executables and templates
   from one CLI source plus product metadata. Keep SDK build inputs outside Apps. Strip
   private files and workspace dependency protocols. Preserve standalone tests and
   product servers. Fail on drift, unresolved public dependencies or invalid
   targets. Compare generated output to source, exercise installed bins, and
   compile both generated projects with built public dependencies and open the
   production outputs in Chrome. Require a visible engine canvas covering the
   center of the interactive surface without relying on DOM nesting.
2. SDK distribution. Stage type checks, shared modules, Vite workspace chunks,
   URL modules and declarations once per build. Validate product policies before
   replacing dist. Keep Design borrowed canvas and document store, Whiteboard
   canvas dependency, notices and size limits. Fail on absent entry or CSS,
   forbidden modules, missing bindings or leaking workspace declarations.
3. React. Share one provider store implementation, one registration per mounted
   provider, live snapshots, release and definition checks. Design supplies
   ready/release events, Whiteboard supplies abort. No global mutable editor.
   Reject duplicate binding, ignore stale cleanup, support remount and SSR.
4. Integration. Compile current Apps and SDKs. Run installed consumer suites for
   native and React, custom controls, independent and injected history, key
   ownership, lifecycle, dev and production. Run script tests, graph, lint,
   naming and dependency audit. Fail on unexpected skips or stale generated
   files. Use negative cases for malformed products and duplicate registrations.

Review each numbered boundary in order. CLI and SDK consume App sources independently.
React consumes the published native surface. Keep product-specific declarations
and editing semantics explicit. Test failure belongs to the producing step.
Review the final diff against these contracts and leave the PR open.

## Configuration review

The SDK step reads a per-App configuration. Validate target package, entry,
declaration inputs and runtime name before compilation. Emit only in staging.
Generate forwarding methods only for explicitly declared APIs. Compare built public exports and declaration
changes with a selected built baseline. Review every changed signature including
React providers. Verify the comparison rejects a removed export. Shared build
changes require both products. Single-product config edits require that product.

## Generate editor APIs and adapters

Continue PR 414 from 86556d4e6. The first pass coupled CLI cleanup to two SDK-only
files and a package export. Neither belongs to standalone execution. Keep the
mountable App workspace and public workspace export. Move definition, type
extraction, build policy and API choices to each SDK. No CLI SDK blacklist.

1. Distribution and components. Classify generated file attributes as shared
   validation input. Verify the scope regression on the previous PR tree.
   Replace the local canvas package with @asyra/sdk-components. Keep the
   canvas binding native, export definitions without React, add a React-only
   entry with a canvas component. Reuse the same native sources in the two
   editors. Preserve the dependency-free Whiteboard archive. Migrate release
   groups, fixtures, Sim, Design, developer guidance and CI graph together.
   Test isolated install, pixel identity, duplicate mount, async destroy and
   both CLI archives. Existing registry releases remain untouched.
2. API generation. Each SDK declares the App workspace, commands, queries,
   subscriptions, custom owners and React selection source. Generate only
   within a fresh staging tree. Handwritten code imports generated modules.
   Reject conflicts, invalid names and absent methods. Resolve the active
   session on every call. Keep permissions, publication replay, schema
   checks, replacement and transactions with existing owners. Verify stable
   outputs, removal of obsolete members, stale host replacement and unchanged
   handwritten sources. Compare public declarations against the PR baseline.
3. Adapter factory. Share provider, selection, JSX composition and initial
   schema handling. Keep Design custom element and Whiteboard abort lifetimes
   with their products. Test SSR, conditional JSX, cancellation, remount,
   sibling isolation, Factory injection and shortcuts in installed packages.
4. Consumer review. Run CLI previews, packed SDK and mixed browser suites,
   local registry simulation, lint, dependencies, scope and script gates.
   Update the SDK, public docs, Skill and website entry together. Check
   navigable links, generated inputs, static content and website build.
   Fail on missing products, drift, leaked private imports or stale evidence.
   Only push this PR for review. No merge or public release.
