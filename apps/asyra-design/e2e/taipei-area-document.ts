type RecordData = Record<string, unknown>
interface TaipeiElement extends RecordData {
  id: string
  children?: string[]
  props?: Record<string, string>
}

interface TaipeiDocument {
  sceneTree: { workspace: string; elements: Record<string, TaipeiElement> }
  props: Record<string, RecordData>
}

/** Two complete towers and the base detail of the third, from the pinned archive. */
export function createTaipeiAreaDocument(source: TaipeiDocument) {
  const { sceneTree, props } = source
  const root = sceneTree.elements[sceneTree.workspace]
  const towerId = root.children?.[0]
  const tower = towerId && sceneTree.elements[towerId]

  if (!tower || !tower.props?.position) {
    throw new Error('Missing tower or tower position')
  }

  const detail = tower.children?.find(
    (id) => sceneTree.elements[id].children?.length === 3744
  )

  if (!detail) {
    throw new Error('Missing tower detail')
  }

  const ids = new Map<string, string>()

  for (const group of [sceneTree.elements, props]) {
    for (const id in group) {
      if (id !== root.id) {
        ids.set(id, ids.size.toString(36))
      }
    }
  }

  const buildings: string[] = []
  const elements: Record<string, TaipeiElement> = {
    [root.id]: { ...root, children: buildings }
  }
  const fields: Record<string, RecordData> = {}

  for (let copy = 0; copy < 3; copy++) {
    const rename = (id: string) => 'design-' + copy + '-' + ids.get(id)

    const duplicate = (value: unknown): unknown => {
      if (typeof value === 'string' && ids.has(value)) {
        const name = rename(value)

        if (Object.hasOwn(props, value) && !fields[name]) {
          fields[name] = {}
          fields[name] = duplicate(props[value]) as RecordData
        }

        return name
      }

      if (Array.isArray(value)) {
        return value.map(duplicate)
      }

      if (value && typeof value === 'object') {
        const next: RecordData = {}

        for (const [key, item] of Object.entries(value)) {
          next[key] = duplicate(item)
        }

        return next
      }

      return value
    }

    const visit = (id: string) => {
      const element = sceneTree.elements[id]
      const node =
        id === tower.id && copy === 2
          ? { ...element, children: [detail] }
          : element

      elements[rename(id)] = duplicate(node) as TaipeiElement
      node.children?.forEach(visit)
    }

    visit(tower.id)
    buildings.push(rename(tower.id))
    fields[rename(tower.props.position)].x = copy * 22000
  }

  const count = Object.keys(elements).length - 1

  if (count !== 40320) {
    throw new Error('Unexpected Taipei fixture size ' + count)
  }

  return { ...source, sceneTree: { ...sceneTree, elements }, props: fields }
}
