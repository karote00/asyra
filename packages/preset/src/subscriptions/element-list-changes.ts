import {
  SCENE_TREE_ACTIONS as Actions,
  type SceneTreeChange,
  type UpdateElementChange,
  type UpdateElementPatchChange,
  type UpdateElementBatchChange
} from '@asyra/utils'

// Each column can skip repeated negative decisions in this dispatch only.
export function elementListChanges(
  changes: readonly SceneTreeChange[],
  isList: (key: string) => boolean
) {
  const selected: SceneTreeChange[] = []
  const nonListKeys: string[] = []

  for (const change of changes) {
    switch (change.action) {
      case Actions.UPDATE_ELEMENT_COMPUTED_DATA:
        if (isList((change as UpdateElementChange).key)) {
          selected.push(change)
        }

        break
      case Actions.UPDATE_ELEMENT_COMPUTED_DATA_PATCH:
        if (
          Object.keys(
            (change as UpdateElementPatchChange).patch.values ?? {}
          ).some(isList)
        ) {
          selected.push(change)
        }

        break
      case Actions.UPDATE_ELEMENT_DATA:
      case Actions.UPDATE_ELEMENT_COMPUTED_DATA_BATCH: {
        let index = 0

        for (const { key } of (change as UpdateElementBatchChange).changes) {
          if (nonListKeys[index] !== key) {
            if (isList(key)) {
              selected.push(change)
              break
            }

            nonListKeys[index] = key
          }

          index++
        }

        break
      }

      default:
        selected.push(change)
    }
  }

  return selected
}
