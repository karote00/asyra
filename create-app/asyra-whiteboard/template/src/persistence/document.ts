import { validateGeometry } from './geometry-import'
import {
  admitElement,
  admitProperty,
  record,
  identity,
  finiteData
} from '../domain/admission'
import type { PortableAsset } from '../assets/store'
import type { CoreRawData } from '@asyra/utils'
import {
  BOARD_COMPONENT,
  BOARD_FRAME,
  BOARD_PROPERTY,
  DOCUMENT_VERSION
} from '../domain/model'
export interface PortableDocument {
  version: typeof DOCUMENT_VERSION
  assets?: PortableAsset[]
  core: CoreRawData
}

export function readPortableDocument(text: string): PortableDocument {
  if (text.length > 64 * 1024 * 1024) {
    throw new Error('Document exceeds 64 MiB')
  }

  const document = JSON.parse(text) as PortableDocument

  if (
    !document ||
    document.version !== DOCUMENT_VERSION ||
    !document.core?.sceneTree ||
    !document.core.props
  ) {
    throw new Error('Unsupported whiteboard document')
  }

  finiteData(document)
  const properties = record(document.core.props)

  for (const [id, value] of Object.entries(properties)) {
    const property = admitProperty(value)

    if (property.id !== id) {
      throw new Error('Property identity mismatch')
    }
  }

  const tree = document.core.sceneTree
  const elements = record(tree.elements)

  identity(tree.workspace)
  if (
    !Array.isArray(tree.workspaceList) ||
    tree.workspaceList.length !== 1 ||
    tree.workspaceList[0] !== tree.workspace ||
    record(elements[tree.workspace]).type !== 'workspace'
  ) {
    throw new Error('Invalid workspace')
  }

  const assets = new Set<string>()

  if (document.assets !== undefined) {
    if (!Array.isArray(document.assets)) {
      throw new Error('Invalid assets')
    }

    for (const asset of document.assets) {
      identity(asset.id)
      if (
        assets.has(asset.id) ||
        !['image/png', 'image/jpeg', 'image/webp'].includes(asset.type) ||
        typeof asset.data !== 'string' ||
        !asset.data.startsWith(`data:${asset.type};base64,`) ||
        asset.data.length > 12 * 1024 * 1024
      ) {
        throw new Error('Invalid portable image')
      }

      assets.add(asset.id)
    }
  }

  for (const [id, value] of Object.entries(elements)) {
    const element = admitElement(value)

    if (element.id !== id) {
      throw new Error('Object identity mismatch')
    }

    const refs = element.props ? record(element.props) : {}

    for (const ref of Object.values(refs)) {
      if (!properties[String(ref)]) {
        throw new Error('Missing property reference')
      }
    }

    if (element.type === BOARD_COMPONENT || element.type === BOARD_FRAME) {
      const property = record(properties[String(refs[BOARD_PROPERTY])])

      if (
        property.type !== BOARD_PROPERTY ||
        (element.type === BOARD_FRAME) !== (property.kind === 'frame') ||
        property.kind === 'group'
      ) {
        throw new Error('Object kind does not match its component')
      }

      validateGeometry(refs, properties, property)
      for (const endpoint of [property.start, property.end]) {
        if (endpoint === null || endpoint === undefined) {
          continue
        }

        const anchor = record(endpoint),
          target = elements[String(anchor.targetId)]

        if (
          property.kind !== 'arrow' ||
          !target ||
          anchor.targetId === id ||
          record(target).type === 'workspace'
        ) {
          throw new Error('Invalid binding target')
        }

        const targetProps = record(record(target).props)

        if (
          record(properties[String(targetProps[BOARD_PROPERTY])] ?? {}).kind ===
          'arrow'
        ) {
          throw new Error('Arrows cannot bind to arrows')
        }
      }

      if (property.kind === 'image' && !assets.has(String(property.assetId))) {
        throw new Error('Missing portable image')
      }
    }

    if (id !== tree.workspace) {
      const parent = record(elements[String(element.parentId)])

      if (!Array.isArray(parent.children) || !parent.children.includes(id)) {
        throw new Error('Inconsistent parent membership')
      }
    }

    if (Array.isArray(element.children)) {
      for (const child of element.children) {
        if (record(elements[String(child)]).parentId !== id) {
          throw new Error('Inconsistent child parent')
        }
      }
    }

    let current = id
    const visited = new Set<string>()

    while (current !== tree.workspace) {
      if (visited.has(current) || visited.size >= 64) {
        throw new Error('Cyclic or excessively deep hierarchy')
      }

      visited.add(current)
      current = String(record(elements[current]).parentId)
    }
  }

  return document
}
