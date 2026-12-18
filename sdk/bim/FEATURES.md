# Modeling commands

All commands act on the same model as the toolbar and inspector. Each mounted
editor has independent selection, history, keyboard focus and camera state.

## Tools and objects

| Operation | Contract |
| --- | --- |
| `getTool()`, `await setTool(tool)` | Use `select`, `pan`, `orbit`, `create-box` or `create-cylinder`. Geometry tools support click and drag. |
| `componentFields(kind)` | Inspect the App's field names, labels, defaults, groups and section options. |
| `await createComponent(kind, values?)` | Create and select a column, beam, slab, wall or pier. Omitted parameters use App defaults. Returns the member ID. Unknown field names are rejected. |
| `addMembers(members, parentId?)` | Add validated complete `Member` records in one command. Returns member IDs. |
| `getIds()`, `read('treeIds')` | Read leaf member IDs or all tree row IDs including groups. |
| `getElement(id)`, `getMember(id)` | Read tree metadata or the authored member. A group has metadata but no member geometry. |
| `select(ids)`, `getSelection()` | Select by ID. An empty list clears selection. A fully selected subtree resolves to its group. |
| `group()`, `ungroup()`, `duplicate()`, `remove(ids)` | Use App hierarchy and history semantics. |
| `updateMember(id, fields)`, `updateMembers([{id, values}])` | Author changed fields only. Use individual x, y and z values or a complete position tuple. Never mix both forms in a patch. |
| `editSelection(field, text)` | Submit an inspector edit. Group positions use the bounds center. Rotation fields take degrees. |
| `updateMetadata(id, fields)` | Change name, visibility or lock state using the metadata command. |
| `view(direction)`, `fit(ids?)` | Choose front, back, top, bottom, left, right or perspective. Omitting IDs restores the whole-model orientation and framing. |
| `await undo()`, `await redo()` | Use the current editor's journal. |

```js
const pier = await editor.createComponent('pier', { base: 0, top: 12 })
const beam = await editor.createComponent('beam', { startY: 12, endY: 12 })
editor.select([pier, beam])
const group = editor.group()
editor.editSelection({ property: 'position', axis: 0 }, '8')
editor.fit([group])
```

## Files

- `await save()` returns the App's serialized JSON file. Camera, zoom, pan,
  selection and the Undo journal stay outside the document.
- `await load(json)` validates the file before replacing the session. A rejected
  document leaves the current model available.
- `await loadDemo('taipei')` and `await loadDemo('bridge')` replace the model.
  The demos are public-source reconstructions with estimated detail. Do not
  use them as as-built records.
- `await retrySaving()` and `await reopen()` use the optional local key. A
  temporary editor can still export and load JSON. Browser quotas apply.
  Use `saveError` for failed local writes and provide a download option.
- Passing a compatible `factory` is optional. Sharing a Factory shares its
  transaction owner. Replay and reset can affect other workspaces. Omit it
  for isolated history.

These operations cover the current BIM App. The package does not supply IFC
exchange, collaborative synchronization or construction certification.
