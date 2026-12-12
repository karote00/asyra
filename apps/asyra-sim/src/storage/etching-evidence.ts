import { inspectPatternEvidence } from './pattern-evidence'
import { inspectOpticalEvidence } from './optical-evidence'
import { validRecipe, validWaferRun } from '../analysis/wafer/process'
import { isPlainRecord } from '../domain/records'
import {
  sectionId,
  waferId,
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
  const count = inspectPatternEvidence(elements, document.props)

  if (count !== null) {
    return { hasSection: true, count }
  }

  const wafer = Object.hasOwn(elements, waferId)

  if (wafer && Object.hasOwn(elements, sectionId)) {
    throw new Error('Mixed wafer and section projects')
  }

  const rootId = wafer ? waferId : sectionId
  const rootKey = wafer ? 'WAFER' : 'ETCHING'
  const resultKey = wafer ? 'WAFER_RESULT' : 'ETCHING_RESULT'
  const section = elements[rootId]
  const runs = new Set<string>()
  const children = new Set<string>()

  for (const [id, element] of Object.entries(elements)) {
    if (!isPlainRecord(element)) {
      if (id === rootId) {
        throw new Error('Invalid process root')
      }

      continue
    }

    const foreignRoot = wafer ? ComponentTypes.ETCHING : ComponentTypes.WAFER
    const foreignResult = wafer
      ? ComponentTypes.ETCHING_RESULT
      : ComponentTypes.WAFER_RESULT

    if (element.type === foreignRoot || element.type === foreignResult) {
      throw new Error('Unexpected process family')
    }

    const isSection = element.type === ComponentTypes[rootKey]

    if (
      !isSection &&
      element.type !== ComponentTypes[resultKey] &&
      id !== rootId
    ) {
      continue
    }

    const key = isSection ? rootKey : resultKey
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
        id !== rootId ||
        !(wafer ? validRecipe(value) : validEtchingInput(value)) ||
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
        id === rootId ||
        element.parentId !== rootId ||
        !(wafer ? validWaferRun(value) : validEtchingRun(value)) ||
        !isPlainRecord(value) ||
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

  const opticalCount = inspectOpticalEvidence(elements, document.props)

  return { hasSection: !!section, count: runs.size + opticalCount }
}
