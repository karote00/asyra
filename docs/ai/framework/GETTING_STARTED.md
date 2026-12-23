# Asyra Framework Getting Started

Use this page when you have just opened the repository and need to decide where
to read or change Asyra Framework code. It is a navigation guide; the linked
owner documents remain the implementation contracts.

## Choose an entry point

- Before implementing an App, read the
  [Core App implementation guide](../../public/start/custom-composition.md#build-one-complete-data-path).
  It extracts reusable Design methods for transaction/publication handoff,
  property granularity, localized subscriptions, artifact reuse and lifecycle.
  Identify those actual boundaries and their tests; directory similarity or
  working Undo alone does not establish complete Framework integration.

- Build a product from public Framework packages with the
  [custom composition guide](../../public/start/custom-composition.md).
- Start from the complete, ready-to-use Asyra Design product with
  [`create-asyra-design-app`](../../../create-app/asyra-design/README.md).
- Learn one Framework capability at a time from the maintained
  [Golden Paths](golden-paths/README.md).
- Read the stable consumer guides in the
  [public documentation](../../public/index.md).
- For Framework work, use [request routing](REQUEST_ROUTING.md) and the
  [reference map](README.md#reference-map) to find the applicable contracts.
  Follow the [interpretation priority](README.md#interpretation-priority)
  when sources overlap.

## Mental model

A product intent that edits the model follows this path.

```text
human / UI / automation / AI / device intent
-> registered Feature
-> App or public Framework API
-> one intended transaction
-> canonical state owner
-> Render / UI / serialization / App service projection
```

A read-only operation needs no edit transaction. A
[programmatic Feature task](packages/feature-system.md#authoring-a-feature)
can prepare detached data asynchronously. Only a later accepted edit enters
the mutation path. A session interrupted by the user normally commits its
current changes. Check the [cancellation policy](rules/data-flow-and-transactions.md#audit-an-action)
before predicting the History result.

Load, undo/redo replay, and accepted remote changes are state-application
paths. They validate and apply canonical data; they do not create another
Feature decision path.

Ownership is equally important:

- Framework owns deterministic runtime mechanics and public extension points.
- Preset owns optional official defaults.
- The App owns domain meaning, workflows, schemas, permissions, and product UI.
- Backends and external services own transport, authorization, durability, and
  provider policy.

## Find the right contract

| You need to…                                   | Start here                                                                            |
| ---------------------------------------------- | ------------------------------------------------------------------------------------- |
| Understand supported versions and environments | [`RELEASE_SUPPORT.md`](RELEASE_SUPPORT.md)                                            |
| Find a public API                              | [`API_SURFACES.md`](API_SURFACES.md)                                                  |
| Route a change to its owner                    | [`REQUEST_ROUTING.md`](REQUEST_ROUTING.md)                                            |
| Understand runtime ownership and flow          | [`ARCHITECTURE.md`](ARCHITECTURE.md) and [`RUNTIME_MATRICES.md`](RUNTIME_MATRICES.md) |
| Register or replace a capability               | [`golden-paths/README.md`](golden-paths/README.md)                                    |
| Change a package                               | [`packages/README.md`](packages/README.md)                                            |
| Implement safely in this monorepo              | [`WORKFLOW.md`](WORKFLOW.md) and [`CODING_STANDARDS.md`](CODING_STANDARDS.md)         |
| Check hard constraints                         | [Framework rules](rules/README.md)                                                    |

## First successful checks

Check the chosen workspace manifest and its build task in `turbo.json`.
For example, from the repository root build Feature System with its
dependencies and check only its programmatic task contract.

```bash
yarn turbo run build:feature-system --filter=@asyra/feature-system --concurrency=2
yarn workspace @asyra/feature-system test:local __tests__/feature-task.test.ts --maxWorkers=1 --bail=1
```

For a change across packages, check the affected owners and their direct
consumers. Use [local validation](../workflows/local-affected-validation.md)
to identify applicable tests, lint and builds. Run broad local suites only
when explicitly requested.

Generated app templates are never handwritten sources. Change their canonical
App, then use the commands in
[`rules/generated-artifacts.md`](rules/generated-artifacts.md).

## AI agent handoff

Ask an agent to identify the Framework, Preset, App, and backend owners before
editing. Give it one bounded behavior, the relevant owner document, and the
required checks. For bug fixes, require a formal test that detects the failure
before production code changes. The repository's root `AGENTS.md` and the hard
rules in [the rules index](rules/README.md) are mandatory for repository work.
