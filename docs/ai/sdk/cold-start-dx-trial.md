# Design SDK cold-start trial - 2026-11-30

On the candidate built from `ecc4f753d`, each of three independent first submissions passed strict TypeScript, Vite production build and browser interaction. Each agent received only its [product requirement](../../../fixtures/canvas/release/cold-start/cases.mjs). No human supplied an API name or corrected a submission.

| Task | First submission | Human hints | Separate repair drill and observed diagnostic | First repair |
| --- | --- | --- | --- | --- |
| Autosaving board | Passed drawing, Undo/Redo and reload with the original geometry | 0 | Removed the persistence key. After drawing, save state stayed `null` instead of reaching `saved`. | Passed |
| Custom sidebar | Passed three relocations, X edits and Undo with the same board | 0 | Substituted Dimension for Position. Opening the sidebar produced zero Position rows. | Passed |
| Ticket editor | Passed adding and selecting a ticket, reloading its status and undoing a second ticket | 0 | Misspelled the action at its call site. TypeScript reported TS2345 and included the registered action in the expected type. | Passed |

All three agents opened the project's `llms.txt` and installed Design README without prompting. Each requested two batches of files before submitting. The first two products used the standard React board. The sidebar used a scoped provider and the packaged Position row. The ticket editor used a typed board, a registered node and action, and its own toolbar. Only the ticket submission added a visible mount-error message. Its extra styling also made the sample much longer than the autosave integration.

The repaired runs received their failing source and the diagnostic in the table. No one supplied the cause or recommended fix. All deliberately broken revisions first failed the checker. There were no natural first-submission failures, so the observed repair rate applies only to these three seeded faults.

## Environment and reproducibility

- Fresh consumer per task. React 19.2.8, strict TypeScript 5.8.3, Vite 6.4.4, local Chrome. Each installed only Design by name from the candidate registry.
- Codex CLI 0.160.0, `gpt-6-astra`, medium reasoning. Model-directed file reads were confined to one consumer; the agent could inspect the installed packages, index and offline Skill. No parent checkout, prior conversation, other case, network lookup or test source was provided. The checker ran after submission.
- Asyra Skill 0.1.19 was available in the app. None of the agents requested its files; this run measured the index and package guide route. The Skill bundle was verified separately.
- During setup the initial host compiler inherited unrelated parent `@types`. The fixture now limits type roots to the consumer and builds the blank app before handing it to an agent. All six unchanged submissions passed again in a second set of clean installations.
- Three tasks on one model cover these workflows after package installation. A [separate native OpenCode trial](../tools/developer-agent/support-evidence.md#native-skill-selection-and-public-npm-installation---0119) covers Skill selection and public npm installation from a blank React app.

### Candidate archive integrity

| Package | SHA-512 (SRI) |
| --- | --- |
| `asyra-canvas-0.1.0.tgz` | `sha512-baZIJwoR4duTaD4MfKRZ4GqPj6V998Y4EANrBVmYb4uGlfMJQPdhzsTzJmw/QSnpx0t+K1OS7EPJ/cep+qjJVA==` |
| `asyra-design-0.1.0.tgz` | `sha512-Mx2esUbRmc8A5PBUUxA0r30kmNBAt5OSXPNrDnGspHfEJEpd1psd67km48hJqBadF1xpHM+/4FjBUd1egypsjA==` |

### Submitted source integrity

SHA-256 covers the exact UTF-8 bytes of each submitted `src/App.tsx`. The original submission and its repair were checked independently.

| Task | First submission | Repair |
| --- | --- | --- |
| autosave | `59e0e514e776ed7341ccf6374f4c48ffe77bd1e5722cc078113f0335f98d137a` | `f68ba0cfc06d0e03d86bd4cd996ab82d793caa0a235e4e7492ca95235028c99a` |
| sidebar | `ff79673b791dd615b0dfbe58b3dcbd480eac3b7061b03f127e268649d1feb545` | `ff79673b791dd615b0dfbe58b3dcbd480eac3b7061b03f127e268649d1feb545` |
| tickets | `245fc8181ce08fe31c608cf1b6fe396c2b208b57160a63b46f4e6665ab459468` | `2ef9c0f65270842352e05a913e39b1380165c83292dbdb7cd7abca257002b3ef` |
