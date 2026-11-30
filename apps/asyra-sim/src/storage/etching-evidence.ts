import { isPlainRecord } from '../domain/records'
import {
  sectionId,
  ComponentTypes,
  PropertyFields,
  PropertyNames,
  PropertyTypes
} from '../constants'
import { validEtchingRun } from '../analysis/etching/result'
import { validEtchingInput } from '../analysis/etching/model'

/** Verify identities and serialized properties before Core can recover invalid defaults. */
export function inspectEtchingDocument(document: unknown) {
  if (
    !isPlainRecord(document) ||
    !isPlainRecord(document.sceneTree) ||
    !isPlainRecord(document.sceneTree.elements) ||
    !isPlainRecord(document.props)
  ) {
    throw new Error('Unreadable process document')
  }

  const elements = document.sceneTree.elements
  const section = elements[sectionId]
  const runs = new Set<string>()
  const children = new Set<string>()

  for (const [id, element] of Object.entries(elements)) {
    if (!isPlainRecord(element)) {
      continue
    }

    const isSection = element.type === ComponentTypes.ETCHING

    if (
      !isSection &&
      element.type !== ComponentTypes.ETCHING_RESULT &&
      id !== sectionId
    ) {
      continue
    }

    const key = isSection ? 'ETCHING' : 'ETCHING_RESULT'
    const propId =
      isPlainRecord(element.props) && element.props[PropertyNames[key]]
    const prop = typeof propId === 'string' && document.props[propId]

    if (
      element.id !== id ||
      !isPlainRecord(prop) ||
      prop.type !== PropertyTypes[key]
    ) {
      throw new Error('Invalid etching property reference')
    }

    const value = prop[PropertyFields[key]]

    if (isSection) {
      if (
        id !== sectionId ||
        !validEtchingInput(value) ||
        !Array.isArray(element.children)
      ) {
        throw new Error('Invalid etching section')
      }

      for (const child of element.children) {
        if (typeof child !== 'string' || children.has(child)) {
          throw new Error('Invalid etching section membership')
        }

        children.add(child)
      }
    } else {
      if (
        id === sectionId ||
        element.parentId !== sectionId ||
        !validEtchingRun(value) ||
        value.id !== id
      ) {
        throw new Error('Invalid retained etching run')
      }

      runs.add(id)
    }
  }

  if (
    children.size !== runs.size ||
    [...runs].some((id) => !children.has(id))
  ) {
    throw new Error('Invalid etching run membership')
  }

  return { hasSection: !!section, count: runs.size }
}
