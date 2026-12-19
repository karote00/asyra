# AI Documentation Structure

This directory is the AI documentation root for framework, SDK, and app work.

Asyra's engineering guides and design notes by Asa Tsai use
[CC BY 4.0](../LICENSE.md). Code, examples and Skill instructions use
[MIT](../../LICENSE). See [CITATION.cff](../../CITATION.cff) to cite the software.

## Directory Structure

### **[framework/](./framework/)**

Framework source-of-truth contracts:

- Architecture, package ownership, rules, and workflows.
- Planning and completed-plan archives.
- Framework-scoped decision history.
- **Entry point**: `framework/README.md`

### [SDK](sdk/README.md)

Embedding contracts, SDK plans, and verification for external consumers of the
Canvas, Design, Design UI, and Simulation packages.

### **[apps/](./apps/)**

App-level source-of-truth contracts:

- Per-app architecture, modules, features, BDD/PRD docs.
- App plans and app-scoped decision history.
- **Entry point**: `apps/README.md`

### [Audits](audit/README.md)

Cross-project findings on API discovery, architecture, documentation and agent guidance.

### **[decisions/](./decisions/)**

Global decision-history standard:

- Shared rules for framework/app decision history.
- Cross-cutting release decision log (repo-wide decisions).
- **Entry point**: `decisions/README.md`

### **[skills/](./skills/)**

[Repository skill index](skills/README.md) for the versioned Codex procedures
in `.agents/skills/` and the contracts that own other development checks.

### **[workflows/](./workflows/)**

Development procedures (`/feature`, `/refactor`, `/bugfix`, `/docs`).
Use [owner routes](workflows/README.md#find-the-owner) to search the current checkout.

### **[project/](./project/)**

Legacy reference docs.
Use as historical context only. Current contracts live under `framework/`,
`sdk/`, and `apps/`.
**Entry point**: `project/README.md`

## Getting Started

1. Framework work: start with `framework/README.md`
2. SDK work: start with [the SDK guide](sdk/README.md)
3. App work: resolve the workspace through the [App index](apps/README.md)
4. Cross-cutting governance/history: use `decisions/README.md`
