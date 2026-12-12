import { EntityTypes } from '@asyra/utils'
import {
  patternId,
  ComponentTypes,
  PropertyNames,
  PropertyTypes,
  PropertyFields
} from '../constants'
import { isPlainRecord } from '../domain/records'
import { validStudy } from '../analysis/pattern/study'
import { validStudyRun } from '../analysis/pattern/search'

// A pattern project is a single study and its immutable result children.
// Reject foreign and orphaned evidence before Core applies property defaults.
export function inspectPatternEvidence(
  elements: Record<string, unknown>,
  props: Record<string, unknown>
) {
  const root = elements[patternId]

  if (!Object.hasOwn(elements, patternId)) {
    if (
      Object.values(elements).some(
        (el) =>
          isPlainRecord(el) &&
          (el.type === ComponentTypes.PATTERN ||
            el.type === ComponentTypes.PATTERN_RESULT)
      )
    ) {
      throw Error('Missing pattern root')
    }

    return null
  }

  if (!isPlainRecord(root) || !Array.isArray(root.children)) {
    throw Error('Invalid pattern root')
  }

  const workspace = typeof root.parentId === 'string' && elements[root.parentId]

  if (
    !isPlainRecord(workspace) ||
    workspace.type !== EntityTypes.WORKSPACE ||
    !Array.isArray(workspace.children) ||
    workspace.children.length !== 1 ||
    workspace.children[0] !== patternId
  ) {
    throw Error('Missing pattern workspace')
  }

  const children = new Set(root.children)

  if (children.size !== root.children.length || children.has(patternId)) {
    throw Error('Invalid pattern membership')
  }

  for (const [id, element] of Object.entries(elements)) {
    if (
      isPlainRecord(element) &&
      element.type === EntityTypes.WORKSPACE &&
      id !== patternId
    ) {
      if (
        element.id !== id ||
        !Array.isArray(element.children) ||
        element.children.some((child) => child !== patternId)
      ) {
        throw Error('Invalid pattern workspace')
      }

      continue
    }

    const key = id === patternId ? 'PATTERN' : 'PATTERN_RESULT'

    if (
      !isPlainRecord(element) ||
      element.type !== ComponentTypes[key] ||
      element.id !== id ||
      !isPlainRecord(element.props)
    ) {
      throw Error(
        'Unexpected pattern component ' +
          id +
          ' ' +
          (isPlainRecord(element) ? String(element.type) : 'invalid')
      )
    }

    const propId = element.props[PropertyNames[key]]
    const prop = typeof propId === 'string' && props[propId]

    if (!isPlainRecord(prop) || prop.type !== PropertyTypes[key]) {
      throw Error('Invalid pattern property')
    }

    const value = prop[PropertyFields[key]]

    if (key === 'PATTERN') {
      if (!validStudy(value)) {
        throw Error('Invalid pattern recipe')
      }
    } else if (
      element.parentId !== patternId ||
      !children.delete(id) ||
      !validStudyRun(value) ||
      value.id !== id ||
      Object.hasOwn(element, 'children')
    ) {
      throw Error('Invalid pattern result')
    }
  }

  if (children.size) {
    throw Error('Missing pattern result')
  }

  return root.children.length
}
