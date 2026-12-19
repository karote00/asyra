import { EntityTypes, IDTypes, id, type CoreRawData } from '@asyra/utils'
import { MemberKeys, type Member } from '../domain/member.js'
import { serializeStoredDocument } from '../persistence/document.js'
import { taipei101 } from './taipei.js'
import { landmarkGroups } from './hierarchy.js'

/** Build a detached document; loading owns validation, replacement and history reset. */
export function landmarkDocument(
  members: readonly Member[],
  landmark: 'taipei' | 'bridge'
): string {
  return buildDocument(members, landmarkGroups(members, landmark))
}

// Keep the hierarchy under each tower, with distinct member and property IDs.
export function multi101Document(): string {
  const tower = taipei101()
  const groups = landmarkGroups(tower, 'taipei')
  const members: Member[] = []
  const paths: string[][] = []

  for (const [index, offset] of [-480, -240, 0, 240, 480].entries()) {
    tower.forEach((member, i) => {
      const [x, y, z] = member.position

      members.push({ ...member, position: [x + offset, y, z] })
      const [root, ...children] = groups[i]

      paths.push([root + ' - ' + (index + 1), ...children])
    })
  }

  return buildDocument(members, paths)
}

function buildDocument(
  members: readonly Member[],
  paths: readonly (readonly string[])[]
): string {
  const workspace = id(IDTypes.WORKSPACE)
  const elements: Record<
    string,
    {
      id: string
      type: string
      name: string
      parentId: string
      visible: boolean
      lock: boolean
      props?: Record<string, string>
      children?: string[]
    }
  > = {
    [workspace]: {
      id: workspace,
      type: EntityTypes.WORKSPACE,
      name: 'Model',
      parentId: '',
      visible: true,
      lock: false,
      children: []
    }
  }

  const append = (parent: string, child: string) => {
    const children = elements[parent].children

    if (!children) {
      throw new Error('Missing document container')
    }

    children.push(child)
  }

  const properties: Record<string, unknown> = {}
  const groups = new Map<string, string>()

  members.forEach(({ name, ...data }, index) => {
    let parent = workspace

    paths[index].forEach((name, depth) => {
      const path = JSON.stringify(paths[index].slice(0, depth + 1))
      let group = groups.get(path)

      if (!group) {
        group = id(MemberKeys.group)
        groups.set(path, group)
        elements[group] = {
          id: group,
          type: MemberKeys.group,
          name,
          parentId: parent,
          visible: true,
          lock: false,
          props: {},
          children: []
        }
        append(parent, group)
      }

      parent = group
    })
    const element = id(MemberKeys.component),
      property = id(IDTypes.PROPS)

    elements[element] = {
      id: element,
      type: MemberKeys.component,
      name,
      parentId: parent,
      visible: true,
      lock: false,
      props: { [MemberKeys.storedSlot]: property }
    }
    append(parent, element)
    properties[property] = {
      id: property,
      type: MemberKeys.storedProperty,
      ...data
    }
  })

  return serializeStoredDocument({
    version: '1.0.0',
    props: properties,
    sceneTree: { workspace, workspaceList: [workspace], elements }
  } as unknown as CoreRawData)
}
