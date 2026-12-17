# Knowledge Context

Knowledge is an independent repository domain, alongside Framework, Apps and
Tools. It is not a Framework subsystem. This folder owns shared knowledge
content contracts, composition semantics, plans and their decision history.

## Read order

1. [Architecture](ARCHITECTURE.md): ownership and dependency boundaries.
2. [Plans](PLANS.md): active work and acceptance contracts.
3. The selected plan and its direct implementation/test references.

The organization follows the Framework context's separation of architecture,
plans and completed records. Add further documents only when they have an actual
owner and purpose; do not copy Framework runtime rules into knowledge content.

## Source boundaries

- `domain-knowledge/`: independent root workspace `@asyra/domain-knowledge`.
  Only flat Markdown knowledge files and necessary package metadata belong here.
- `packages/ai-agent-runtime/`: optional Framework adapter contracts, owned by
  Framework documentation. It consumes normalized knowledge metadata and content.
- Apps: file selection, loading, parsing, retrieval, content caching, specialized
  knowledge and persistence, owned by each App's documentation.

Repository-wide instructions still apply to development. They do not turn
advisory knowledge into system instructions or make Framework its owner.

## Publish the knowledge package

Set the intended version in `domain-knowledge/package.json` and merge the
reviewed change. From the clean merged commit, run:

```sh
yarn release:knowledge --plan
yarn release:knowledge --publish
yarn release:knowledge --verify
```

Run `yarn test:release-knowledge` to exercise the release lifecycle against an
isolated local registry. Source validation checks the content contract directly.

The plan verifies the same contract, packs the workspace and installs the
tarball in a clean consumer. It compares every public Markdown file and the
manifest with the sources. The publish command uses that exact SHA-512 artifact
and asks npm for interactive authorization when needed. Verification installs
the exact public version and checks its lockfile integrity and resolved files.
Evidence is retained in `tmp/knowledge-releases/` by commit and registry.

An interrupted release can resume with the same checkout and artifact. If npm
accepted the upload but the registry is still processing it, run `--verify`
again. A version already published with different bytes requires investigation.
For a local rehearsal use the same `--registry http://127.0.0.1:PORT` on each
command. Knowledge versions advance independently of Framework and SDK versions.
