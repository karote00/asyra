# Design SDK cold-start acceptance

Run this exercise on the candidate tarballs before a Design release. It measures whether an agent joining an existing React product can discover the public SDK, implement a requirement and diagnose a failure. The developer-agent packaging check verifies the Skill bundle separately.

## Prepare three consumers

Use the two archives from the candidate release plan. From the repository root:

```sh
node fixtures/canvas/release/cold-start/prepare.mjs "$CANVAS_TGZ" "$DESIGN_TGZ"
```

The command prints a new trial directory under `tmp/`. Each case has its own npm install, strict TypeScript configuration and blank React entry. The setup validates the blank build, installs Design by name from a temporary registry, resolves Canvas transitively, and records both archive hashes in `archives.json`. Each app contains the public `llms.txt`, the candidate Skill with its offline references, and the installed package docs. Browser verification requires Chrome or the channel selected by `PLAYWRIGHT_CHANNEL`.

## Run one independent first attempt per requirement

Give a fresh agent access to just one prepared app and send the exact text in its `REQUEST.txt`. The [three prompts](../../../fixtures/canvas/release/cold-start/cases.mjs) are product requirements. Keep the repository, other cases, earlier chats, hidden tests and answer keys outside its view. Let it choose what to read. Record whether the host preloaded a Skill or the agent opened one. Use the same model, effort and tools across all three tasks.

Keep the first submitted source before returning any feedback. With `RUN` set to the printed directory, run each case separately:

```sh
node fixtures/canvas/release/cold-start/check.mjs "$RUN/autosave"
node fixtures/canvas/release/cold-start/check.mjs "$RUN/sidebar"
node fixtures/canvas/release/cold-start/check.mjs "$RUN/tickets"
```

| Product requirement | Observable acceptance |
| --- | --- |
| Autosaving board | Draw through the real toolbar, undo, redo, wait for a save, then reload and find the same rectangle ID and geometry. |
| Custom sidebar | Open and close the sidebar three times. Find exactly one Position row, change X, and undo each edit on the original editor and workspace host. |
| Ticket editor | Use the host toolbar with native tools hidden. Add a selected ticket with status `open`, reload and read that field on the same ticket, then add and undo a second ticket. |

The checker builds the submitted app and drives its production page in a fresh browser context. Retain source, compiler output, browser results and model-initiated reads per attempt, outside the app. If infrastructure fails, first reproduce it with the blank host or an unchanged submission. Record the correction and rerun the same bytes.

## Measure recovery and report the outcome

On a genuine failure, return the compiler diagnostic or the observed user-visible behavior. Let the same agent inspect its submission and public resources and send a new submission. Record every attempt, including any human advice with the exact hint. Report a passing revision after a hint as assisted.

When a case succeeds immediately, test recovery separately. Change one thing in a copy of the passing app, prove the check fails, then give the agent only that failing source and diagnostic. Useful drills include a board that loses persistence, a sidebar that moves the wrong row, or a button that dispatches a misspelled action. Re-run the same browser check after repair. Keep the original result separate from the drill.

For release review, report the archive digests, host and model versions, first-pass verdict per task, evidence of discovery, hints or missing guidance, and recovery results. All three final products must pass. Surface assisted results and unresolved DX issues for release review. A run with preinstalled packages measures integration after installation. It cannot establish package discovery on the internet, native Skill activation, or a general success rate across models.

See the [first candidate trial](cold-start-dx-trial.md) for a completed record.
