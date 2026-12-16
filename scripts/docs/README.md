# Public documentation checks

Run `yarn docs:public` to refresh generated files and `yarn docs:public:check`
to compare the entire publication. Both commands enter
`public-documentation.mjs` and share one package inventory per invocation.

Individual contracts run with `node --test scripts/docs/__tests__/<name>.test.mjs`.

| Contract | Reads and verifies |
| --- | --- |
| `public-api-sources` | TypeScript exports from the package sources against the tracked API index, independent of local builds |
| `public-documentation` | Publication pages, discovery text and release history, with tracked indexes for cross-references |
| `public-source-map` | Canonical source digests and published page identities |
| `public-package-reference` | The release inventory, package guides and contract digests |
| `public-documentation-validation` and `public-readme-validation` | Markdown, linked targets and documented symbols from the tracked API index |

Keep the generation CLI out of individual validators. Changes to canonical
sources must reach their owning checks even when no published page changes.
A changed API index also invalidates consumers that read its symbols.
