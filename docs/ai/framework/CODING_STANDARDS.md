# Coding Standards (Framework)

## Module extensions

Follow the flexible defaults in [Agent Protocol](../../../AGENTS.md#module-extensions).
Choose the extension for the runtime that loads the file. A .js file inherits
the nearest package type. Use .mjs or .cjs to make the module format explicit.

## Readability spacing

The root ESLint configuration enforces blank lines before returns (except the
first statement of a scope), after completed control-flow blocks, between
declaration groups and implementation, around function declarations, between
class members, and around function-valued object members. Consecutive ordinary
declarations may remain grouped. Keep overload signatures adjacent to their
implementation and comments attached to the declaration they describe.

Use `yarn lint` to check and `yarn lint --fix` to apply layout fixes. Review the
diff and run the affected verification gates after fixing. Generated app
templates remain excluded; manifest-pinned historical source fixtures retain
their exact bytes and are exempt from layout rules. Other maintained sources,
including create-app implementation files outside templates, remain checked.

## Import Boundaries

1. Cross-package imports

- Always use `@asyra/package-name`.
- Never use deep relative imports across packages.

2. Same-package imports

- Use relative imports.

3. App-level dependency rule

- App code should call framework via exposed APIs (`core` and app wrappers).
- Use the receiving Core instance for runtime operations. Import package-specific helpers from their owner and declare the dependency directly.
- Avoid direct manipulation of package internals.

## Registry and Extension Standards

### Capability semantics before implementation

- First identify the capability being queried and its canonical owner, then
  inspect existing public APIs, App APIs, utils, and registration contracts before
  writing a helper or condition. Reuse the authoritative contract when equivalent.
- Capability checks (for example, whether an element can contain children) must
  consume the registered capability through the public owner API. Do not maintain
  a consumer-local list of concrete component types or infer capability from a
  display icon/name.
- A similarly named utility is not sufficient evidence of equivalent semantics.
  Verify support for custom registrations, inheritance and the current runtime
  contract before choosing it; a builtin-only type predicate cannot substitute
  for an extensible capability query.
- Compare an exact type only when the behavior is deliberately specific to that
  type. Do not mechanically replace type-specific geometry, admission, or
  permission checks with a broader capability check.
- Regression tests for extensible capability consumers must cover a registered
  custom type and a non-capable type, not only the current builtin types.

- Prefer shared registry utility for map-like register/get/has/unregister behavior.
- Registry names must reflect ownership, not UI assumptions.
- If behavior is package-specific, wrap shared utility rather than forking patterns.
- Duplicate keys are not allowed for `register(...)` flows.
- Use shared `MapRegistry.register(...)` and fail fast on duplicate keys with explicit error messages.
- For bounded extension targets, use `ExtensionRegistry` rather than ad-hoc
  arrays or override flags. Declare supported strategies explicitly, return a
  cleanup function from every installer, and preserve the public structured
  error/result contract.
- `ExtensionRegistry` is package-author additive composition only
  (`before`/`after`/`append`). App-facing registration composition does not use
  a replace strategy; it uses explicit relation removal or capability
  unregister followed by ordinary definition.

## State and Mutation Standards

- Mutations with data changes must be transaction-bounded.
- Getter paths should not mutate state.
- Validation belongs to system layer, not UI-only handlers.
- Prefer one API boundary per concern (feature -> app/common API -> framework package API).
- Do not keep pre-release legacy mutation or render branches as product fallbacks; remove or migrate them per `rules/pre-release-legacy-removal.md`.

## Validation Standards

- Runtime `set/update`: valid -> write, invalid -> reject.
- Load path: invalid -> fallback to defaults/initialized value.
- Keep validation simple and explicit.

## Schema and Naming Standards

- Join authored display-name parts and appended metadata with ` - ` only.
  Apply this to every app, tool, report and generated surface, not just element
  names. Preserve user text and saved evidence without character normalization;
  `rules/naming-and-persisted-identities.md` defines scope and exceptions.
- Resolve naming before implementation, including the semantic owner, public
  identity distinction, and persisted/wire compatibility. Run `yarn lint:naming`
  before identifiers spread to downstream consumers, not only at PR time.
  `rules/naming-and-persisted-identities.md` owns the complete contract.
- Before adding a new data type or property key, check existing shared contracts first (`@asyra/utils` and existing package/app types) and reuse when equivalent.
- For persisted or frequently-updated model data, prefer compact property keys by default to reduce payload size.
- Use longer, descriptive names only when contract readability/interoperability clearly requires it.
- If external readability requires long names, prefer adapter/alias layers instead of expanding persisted core schema keys.

## Code Readability Standards

- Use `return` for an empty early exit when the function contract permits
  `undefined`; do not spell the statement as `return undefined`.
- Keep an explicit `undefined` only where an expression or data value is
  required, such as a property value, conditional expression, or returned
  object field.
- A conditional expression must contain only one ternary level. Never place a
  ternary inside another ternary's true or false branch.
- Express multi-branch decisions with a named value and independent `if`
  statements, an explicit `if`/`else` flow, or a focused helper so each
  condition remains directly readable.
- Root and generated-app ESLint configurations enforce this contract with
  `no-nested-ternary`.

## Render and UI Standards

- Framework render orchestration and state synchronization stay in
  `@asyra/render`.
- Engine-neutral lifecycle, command, query, handle, resource, capability,
  event, and error contracts stay in `@asyra/render-engine`.
- Pixi imports and concrete SDK behavior stay in
  `@asyra/render-engine-pixi`; it must not import `@asyra/render`.
- Concrete engines and `@asyra/render` meet only through
  `@asyra/render-engine`. The optional `@asyra/preset/spatial` subpath is the
  shared Three.js concrete adapter boundary; Apps retain scene and domain policy.
- UI and render are outputs of data/system state updates, not authoritative sources.

## App Runtime Boundary

- Production apps use Core as the entry for framework runtime capabilities
  whose lifecycle, transaction, or projection is Core-coordinated.
- Consumer-side adapters may import the side-effect-free
  `@asyra/core/contracts` subpath for public contract values and types only;
  that subpath is not a runtime facade. An app backend that requires framework
  independence owns its wire contract and must not import this subpath.
- `core.deps` is compatibility state, not an App API.
- Do not import Factory, Feature System, Input System, Reactive Events, or
  Render singletons from production App code when Core owns the lifecycle or
  exposes a facade. Add the smallest Core facade when one is missing.
- Independently composed packages may remain direct App dependencies for their
  own Provider/wire/policy contracts. If their runtime participates in Core
  startup, register a neutral lifecycle with Core rather than bypassing it.

## Computation Ownership and Data Reuse

[Computation Ownership and Data Reuse](rules/computation-ownership-and-reuse.md)
applies across framework, apps, and tools. It owns recurring-work analysis,
producer/consumer lifetimes, valid artifact reuse, evidence-driven caches, and
permanent work-count/equivalence tests. Function reuse and correct output alone
do not prove that underlying work is reused.

## App Structure, Styling, and Optimization

All apps follow
[App Optimization and Maintainability](rules/app-optimization-and-maintainability.md)
from the first implementation slice. It owns responsibility-based organization,
controller/helper separation, localized updates, evidence-driven optimization,
Tailwind component styling, and readable TSX. Existing apps demonstrate these
concepts; their complete architecture is not a required template.
UI update isolation belongs to state ownership, fine-grained subscriptions,
and composition, not `React.memo` or equivalent props-comparison wrappers.
Independent computation caches follow the separate evidence and lifecycle
requirements in the shared computation rule above.

## Test Placement Standards

Choose the owner and environment using [test layering](rules/test-layering.md).
Keep presentation checks separate from business rules across all workspaces.

For oversized files, test necessity, incorrect oracles and environment-sensitive
timeouts, follow [file and test maintainability](rules/file-and-test-maintainability.md).

- Unit, integration, and contract test files must live in a `__tests__`
  directory at the same directory level as the source or contract area they
  verify.
- Do not place `*.test.*` or `*.spec.*` files directly beside production or
  contract files.
- Dedicated Playwright suites are the exception: their `*.spec.*` files remain
  in the app's `e2e` directory.
- `scripts/__tests__/test-file-placement.test.mjs` enforces this layout across
  the monorepo, including generated app templates.

## Documentation Standards

- Every architectural rule must have one source-of-truth doc in this folder.
- Plans are concrete and implementation-ready after implementation is accepted.
- Use consistent naming: Asyra (framework), Asyra Design (design-tool product).

### External Link Standard

- Every project-authored link that navigates outside the current rendered
  website or document host must open in a new tab.
- In HTML or JSX, use `target="_blank"` with
  `rel="noopener noreferrer"`.
- In rendered Markdown surfaces such as README files and GitHub Release notes,
  use an HTML `<a>` element when ordinary Markdown link syntax cannot express
  the required new-tab behavior.
- Same-host navigation may use ordinary links and remain in the current tab.

## Generated Output Standards

- Treat only `create-app/<app>/template` as generated output, not the whole
  `create-app/<app>` CLI package.
- Maintain CLI-owned files such as its manifest, executable, tests, and
  documentation directly in `create-app/<app>`.
- Do not apply manual feature/refactor fixes directly in the generated template.
- Make template changes in source locations (`packages/*`, `apps/*`, and
  generation scripts), then regenerate.
