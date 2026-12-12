import type { Group } from 'three'
import { disposeObject } from '@asyra/preset/spatial-engine'

export function replaceContents(group: Group) {
  for (const child of [...group.children]) {
    disposeObject(child)
  }
}
