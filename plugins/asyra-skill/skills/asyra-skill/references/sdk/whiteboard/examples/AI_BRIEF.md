<!-- Generated from sdk/whiteboard/examples/AI_BRIEF.md; edit the source and regenerate. External links may describe a newer revision. -->

# Product brief - Ticket review board

Build a visible, locally saved board using only @asyra/whiteboard public imports.
Register a ticket node with status (string), estimate (number), approved (boolean).
Provide accessible Add ticket and Approve selected controls in a host header slot.
Read getSelection() on mount and update the controls through observeSelection.
Observe the selected ticket with observeNode and unsubscribe when selection changes. New tickets must
have readable text and distinct fill/border. Approval edits metadata and is undoable.
Explain temporary versus persisted state and display storage errors visibly.
Support a readonly view, export a portable document, and await cleanup on navigation.
Do not invent APIs, use private imports, or claim a backend/CRDT is included.

Acceptance: typecheck; development and production builds; add/select/approve/Undo;
reload keeps metadata; invalid fields reject; two boards remain independent;
observers and slot listeners stop after awaited destroy. Run from an installed
archive with no workspace aliases. Report measured results and any unmet criteria.
