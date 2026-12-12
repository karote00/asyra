<!-- Generated from docs/public/learn/canonical-state.md; edit the source and regenerate. External links may describe a newer revision. -->

# Give every state one canonical owner

Correct Asyra products distinguish four kinds of state:

1. **Canonical state** - durable product information owned by its Framework
   package and app schema.
2. **Local derived state** - effective computed presentation values and UI or
   computation results. Computed values can also change independently of Props.
3. **Projection state** - engine handles, render resources, and interaction
   indexes derived from canonical information.
4. **Transport state** - presence, receipts, connection status, and encoded
   messages used to move canonical changes.

Only canonical state participates as product truth. The other forms may be
cached or synchronized for their own purpose, but they cannot independently
decide the document.

## Authored base and effective presentation

Canonical Props retain the editor's authored values. Scene Tree projects their
resolved values into local computed data for presentation. An optional animation
or presentation module may update computed values alone, preserving the authored
base, saved document and document history. Render and consumers of displayed
geometry, bounds or picking must therefore observe computed changes even when
no canonical property event occurs. Raw hierarchy/metadata and controls editing
authored values retain their own source semantics.

This separation lets modules be added to an editor without rewriting its tool
data. Removing a module retires its updates and restores the current authored
base through projection. The base can have changed through normal edits; never
restore a stale initial snapshot or write the last presented frame into Props.
The principle applies equally to 2D and 3D and does not require an animation
module to exist before composing a plain editor. See
[computed presentation and its proof](../start/custom-composition.md#keep-authored-data-separate-from-computed-presentation).

## Canonical owners

Props Manager owns registered property values and their validation. Scene Tree
owns element hierarchy and relations. System Context owns registered
system-level managed properties. Factory owns transaction history and replay.
Core coordinates these owners through public facades; it does not turn UI,
Render, Collaboration, or a backend into a second owner.

The app still owns domain meaning. A Framework owner can guarantee a field is a
valid number or a hierarchy operation is structurally valid; only the app knows
whether that number is a temperature limit or whether moving a BIM subsystem
is allowed.

## Write route

Apps submit the intended changed fields through the Framework. They do not
snapshot the model, copy elements, freeze payloads, or reconstruct changes from
before/after document reads. The canonical owner already produces detail changes
for transaction history, projection and observers. Consumers retain and observe
those values without mutating handed-off data; the next edit enters through its
owner. Authored/computed separation describes different write authorities, not
an App obligation to clone model data.

Enter canonical changes through the app's Feature or common API, open one
Factory transaction for one intended action, validate with the canonical owner,
and let ordinary publication/projection adapters observe the committed result.

Do not:

- write directly to CRDT internals from UI code;
- let a render engine update canonical geometry as a side effect;
- treat collaboration presence as document state;
- accept a server response by replacing local owners without validation; or
- mirror a canonical object into component state and write both copies.

## Load and remote changes

Load and remote collaboration use the same canonical owner rules as local
intent. The app validates versions and policy, then passes ordered canonical
changes through the public coordination boundary. Remote origin affects
transport and history policy; it does not create a different model.

## Validate ownership

- each field, relation, order, and history entry names one canonical owner;
- every projection can be destroyed and rebuilt;
- local, remote, load, undo, redo, and AI changes converge through declared
  owner APIs;
- disabled adapters leave no partial duplicate state; and
- tests assert owner state, not only rendered pixels or UI labels.

## Canonical sources

- <a href="https://github.com/karote00/asyra/blob/main/docs/ai/framework/ARCHITECTURE.md" target="_blank" rel="noopener noreferrer">Framework architecture</a>
- <a href="https://github.com/karote00/asyra/blob/main/docs/ai/framework/packages/system-context.md" target="_blank" rel="noopener noreferrer">System Context contract</a>
- <a href="https://github.com/karote00/asyra/blob/main/docs/ai/framework/packages/props-manager.md" target="_blank" rel="noopener noreferrer">Props Manager contract</a>

## Next

- [Learn transactions and durability](transactions-and-durability.md)
- [Learn validation, load, and migration](validation-load-migration.md)
