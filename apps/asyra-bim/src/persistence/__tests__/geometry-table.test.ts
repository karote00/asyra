import { MemberPropertyOwners } from '../../domain/member-properties.js'
import { expect, it } from 'vitest'
import type { CoreRawData } from '@asyra/utils'
import {
  serializeDocument,
  serializeStoredDocument,
  admitDocument
} from '../document.js'
import {
  defaultMember,
  MemberKeys,
  memberPropertyFields
} from '../../domain/member.js'
import { GeometryPreparation } from '../../geometry/prepare.js'
import {
  toRuntimeMemberProperties,
  toStoredMemberProperties
} from '../member-properties.js'
import type { MemberGeometry } from '../../render-layers/member-geometry.js'

const source = () => {
  const { name, ...data } = defaultMember

  return {
    version: '1.0.0',
    sceneTree: {
      workspace: 'w',
      workspaceList: ['w'],
      elements: {
        w: { id: 'w', type: 'workspace', name: 'Model', props: {} },
        a: {
          id: 'a',
          type: MemberKeys.component,
          name,
          parentId: 'w',
          props: { [MemberKeys.storedSlot]: 'pa' }
        },
        b: {
          id: 'b',
          type: MemberKeys.component,
          name: 'Second',
          parentId: 'w',
          props: { [MemberKeys.storedSlot]: 'pb' }
        }
      }
    },
    props: {
      pa: { id: 'pa', type: MemberKeys.storedProperty, ...data },
      pb: {
        id: 'pb',
        type: MemberKeys.storedProperty,
        ...data,
        position: [1, 2, 3]
      }
    }
  } as unknown as CoreRawData
}

const model = () =>
  ({ preparation: new GeometryPreparation() }) as MemberGeometry

it('retains every authored property ID so incremental updates still address the same component', () => {
  const raw = toRuntimeMemberProperties(source())
  const element = raw.sceneTree.elements.a

  for (const [slot, oldId] of Object.entries(element.props ?? {})) {
    const id = 'authored-' + slot

    raw.props[id] = { ...raw.props[oldId], id }
    Reflect.deleteProperty(raw.props, oldId)
    element.props = { ...element.props, [slot]: id }
  }

  const encoded = serializeDocument(raw)

  expect(admitDocument(encoded, model()).core).toEqual(raw)
})

it('indexes shared geometry once per capture and never reuses an index across snapshots', () => {
  const raw = toRuntimeMemberProperties(source())
  let reads = 0
  const geometry = {
    ...defaultMember.geometry,

    get kind() {
      reads++

      return defaultMember.geometry.kind
    }
  }

  for (const id of ['pa', 'pb']) {
    Object.assign(raw.props[id], { geometry })
  }

  const saved = JSON.parse(serializeDocument(raw))

  // One key and one serialized table entry, independent of the reference count.
  expect(reads).toBe(2)
  expect(saved.geometryTable).toEqual([defaultMember.geometry])
  expect(saved.core.props.pa.geometry).toBe(0)
  expect(saved.core.props.pb.geometry).toBe(0)
  Object.assign(geometry, { height: 4 })
  expect(JSON.parse(serializeDocument(raw)).geometryTable[0].height).toBe(4)
  expect(reads).toBe(4)
  expect(raw.props.pa).toHaveProperty('geometry', geometry)
})

it('separates every runtime field owner while preserving the stored graph and identities', () => {
  const encoded = serializeStoredDocument(source())
  const loaded = admitDocument(encoded, model()).core

  expect(Object.keys(loaded.props)).toHaveLength(12)
  expect(loaded.props.pa).not.toHaveProperty('position')
  expect(Object.keys(loaded.sceneTree.elements.a.props ?? {})).toHaveLength(6)
  const owned = new Set<string>()

  for (const id of ['a', 'b']) {
    const ids = Object.values(loaded.sceneTree.elements[id].props ?? {})
    const fields = ids.flatMap((propertyId) => {
      expect(owned.has(propertyId)).toBe(false)
      owned.add(propertyId)
      const keys = Object.keys(loaded.props[propertyId]).filter(
        (key) => key !== 'id' && key !== 'type'
      )

      if (
        propertyId ===
        loaded.sceneTree.elements[id].props?.[
          MemberPropertyOwners.position.slot
        ]
      ) {
        expect(keys.sort()).toEqual(['x', 'y', 'z'])
      } else if (
        propertyId === loaded.sceneTree.elements[id].props?.memberFill
      ) {
        expect(keys.sort()).toEqual(['fillColor', 'fillOpacity'])
      } else {
        expect(keys).toHaveLength(1)
      }

      return keys
    })

    expect(fields.sort()).toEqual(
      memberPropertyFields
        .flatMap(
          (field) =>
            (
              ({
                position: ['x', 'y', 'z'],
                fill: ['fillColor', 'fillOpacity']
              }) as Record<string, string[]>
            )[field] ?? [field]
        )
        .sort()
    )
  }

  const { propertyOwners, ...stored } = JSON.parse(serializeDocument(loaded))

  expect(stored).toEqual(JSON.parse(encoded))
  expect(propertyOwners).toEqual({
    pa: loaded.sceneTree.elements.a.props,
    pb: loaded.sceneTree.elements.b.props
  })
})

it('rejects duplicate, missing and orphaned property identities on load', () => {
  const encoded = serializeDocument(toRuntimeMemberProperties(source()))

  for (const fault of ['duplicate', 'missing', 'orphan']) {
    const data = JSON.parse(encoded)

    if (fault === 'duplicate') {
      data.propertyOwners.pa.memberPosition = data.propertyOwners.pb.memberFill
    } else if (fault === 'missing') {
      delete data.propertyOwners.pa
    } else {
      data.propertyOwners.orphan = data.propertyOwners.pa
    }

    expect(() => admitDocument(JSON.stringify(data), model())).toThrow(
      /stored member/
    )
  }
})

it('allocates independent position owners without colliding with stored IDs or mutating either graph', () => {
  const stored = source()
  const second = stored.props.pb

  delete stored.props.pb
  stored.props['pa:position'] = { ...second, id: 'pa:position' }
  stored.sceneTree.elements.b.props = { [MemberKeys.storedSlot]: 'pa:position' }
  const original = structuredClone(stored)
  const runtime = toRuntimeMemberProperties(stored)
  const firstId =
    runtime.sceneTree.elements.a.props?.[MemberPropertyOwners.position.slot]
  const secondId =
    runtime.sceneTree.elements.b.props?.[MemberPropertyOwners.position.slot]

  expect(firstId).toBe('pa:position:1')
  expect(secondId).toBe('pa:position:position')
  expect(runtime.props['pa:position:1']).toEqual({
    id: firstId,
    type: MemberPropertyOwners.position.type,
    x: 0,
    y: 0,
    z: 0
  })
  expect(runtime.props['pa:position:position']).toEqual({
    id: secondId,
    type: MemberPropertyOwners.position.type,
    x: 1,
    y: 2,
    z: 3
  })
  expect(stored).toEqual(original)
  const loaded = structuredClone(runtime)

  expect(toStoredMemberProperties(runtime)).toEqual(original)
  expect(runtime).toEqual(loaded)
})

it.each(memberPropertyFields)(
  'rejects invalid runtime ownership for %s without changing the graph',
  (field) => {
    for (const fault of [
      'missing',
      'shared',
      'type',
      'identity',
      'extra-field'
    ] as const) {
      const runtime = toRuntimeMemberProperties(source())
      const slot = MemberPropertyOwners[field].slot
      const ownerId = runtime.sceneTree.elements.a.props?.[slot]

      if (!ownerId) {
        throw new Error('Missing test owner')
      }

      if (fault === 'missing') {
        Reflect.deleteProperty(runtime.props, ownerId)
      } else if (fault === 'shared') {
        runtime.sceneTree.elements.b.props = {
          ...runtime.sceneTree.elements.b.props,
          [slot]: ownerId
        }
      } else if (fault === 'type') {
        runtime.props[ownerId].type = MemberKeys.storedProperty
      } else if (fault === 'identity') {
        runtime.props[ownerId].id = 'incorrect-id'
      } else {
        Object.assign(runtime.props[ownerId], { unrelated: true })
      }

      const before = structuredClone(runtime)

      expect(() => toStoredMemberProperties(runtime)).toThrow(
        /runtime member property/
      )
      expect(runtime).toEqual(before)
    }
  }
)

it('rejects orphan properties and unexpected runtime relations before producing a stored graph', () => {
  for (const fault of ['orphan', 'relation'] as const) {
    const runtime = toRuntimeMemberProperties(source())

    if (fault === 'orphan') {
      runtime.props.orphan = { ...runtime.props.pa, id: 'orphan' }
    } else {
      runtime.sceneTree.elements.a.props = {
        ...runtime.sceneTree.elements.a.props,
        extra: 'pa'
      }
    }

    const before = structuredClone(runtime)

    expect(() => toStoredMemberProperties(runtime)).toThrow(
      /runtime member property/
    )
    expect(runtime).toEqual(before)
  }
})

it('deduplicates only serialized geometry and restores identities, poses and source values', () => {
  const raw = source(),
    before = JSON.stringify(raw)
  const encoded = serializeStoredDocument(raw),
    envelope = JSON.parse(encoded)

  expect(envelope.geometryTable).toHaveLength(1)
  expect(envelope.core.props.pa.geometry).toBe(0)
  expect(envelope.core.props.pb.geometry).toBe(0)
  expect(JSON.stringify(raw)).toBe(before)
  expect(admitDocument(encoded, model()).core).toEqual(
    toRuntimeMemberProperties(raw)
  )
})
it('rejects invalid geometry references before applying a document', () => {
  for (const reference of [-1, 1, 0.5, '0', null]) {
    const envelope = JSON.parse(serializeStoredDocument(source()))

    envelope.core.props.pa.geometry = reference
    expect(() => admitDocument(JSON.stringify(envelope), model())).toThrow(
      'Invalid geometry table reference'
    )
  }
})
it('admits the prior uncompressed solid-fill document at the migration boundary', () => {
  const raw = source()

  const legacy = JSON.parse(JSON.stringify(raw))

  for (const [propertyId, property] of Object.entries(
    legacy.props as Record<string, Record<string, unknown>>
  )) {
    const { id, type, scale: _scale, ...data } = property

    legacy.props[propertyId] = { id, type, data }
  }

  expect(
    admitDocument(JSON.stringify({ version: '2.0.0', core: legacy }), model())
      .core
  ).toEqual(toRuntimeMemberProperties(raw))
})

it('round-trips nested organizational groups without changing member poses', () => {
  const raw = JSON.parse(JSON.stringify(source()))

  raw.sceneTree.elements.g = {
    id: 'g',
    type: MemberKeys.group,
    name: 'Tower',
    parentId: 'w',
    props: {},
    children: ['h']
  }
  raw.sceneTree.elements.h = {
    id: 'h',
    type: MemberKeys.group,
    name: 'Floor',
    parentId: 'g',
    props: {},
    children: ['a', 'b']
  }
  raw.sceneTree.elements.a.parentId = 'h'
  raw.sceneTree.elements.b.parentId = 'h'
  const admitted = admitDocument(serializeStoredDocument(raw), model())

  expect(admitted.prepared.size).toBe(2)
  expect(admitted.core.sceneTree.elements).toEqual(
    toRuntimeMemberProperties(raw).sceneTree.elements
  )
  expect(admitted.prepared.get('b')?.member.position).toEqual([1, 2, 3])
})

it('rejects cyclic groups, missing parents and children of non-container members', () => {
  for (const parent of ['g', 'missing', 'a']) {
    const raw = JSON.parse(JSON.stringify(source()))

    raw.sceneTree.elements.g = {
      id: 'g',
      type: MemberKeys.group,
      name: 'Group',
      parentId: parent,
      props: {},
      children: []
    }
    expect(() => admitDocument(serializeStoredDocument(raw), model())).toThrow(
      /hierarchy/
    )
  }
})

it('migrates v3 positions while preserving edited geometry and canonical identities', () => {
  const raw = source()
  const envelope = JSON.parse(serializeStoredDocument(raw))

  envelope.version = '3.0.0'
  for (const [propertyId, property] of Object.entries(
    envelope.core.props as Record<string, Record<string, unknown>>
  )) {
    const { id, type, scale: _scale, ...data } = property

    envelope.core.props[propertyId] = { id, type, data }
  }

  expect(admitDocument(JSON.stringify(envelope), model()).core).toEqual(
    toRuntimeMemberProperties(raw)
  )
  envelope.core.props.pa.data.position = [0, Infinity, 0]
  expect(() => admitDocument(JSON.stringify(envelope), model())).toThrow(
    /position/
  )
})

it('migrates independent v4 positions and rejects legacy definition fields that shadow property metadata', () => {
  const raw = source()
  const envelope = JSON.parse(serializeStoredDocument(raw))

  envelope.version = '4.0.0'
  for (const [key, property] of Object.entries(
    envelope.core.props as Record<string, Record<string, unknown>>
  )) {
    const { id, type, position, scale: _scale, ...data } = property

    envelope.core.props[key] = { id, type, position, data }
  }

  expect(admitDocument(JSON.stringify(envelope), model()).core).toEqual(
    toRuntimeMemberProperties(raw)
  )
  envelope.core.props.pa.data.id = 'pa'
  expect(() => admitDocument(JSON.stringify(envelope), model())).toThrow()
})

it('migrates version five identity only at the document boundary', () => {
  const raw = source()
  const envelope = JSON.parse(serializeStoredDocument(raw))

  envelope.version = '5.0.0'
  for (const property of Object.values(envelope.core.props) as Record<
    string,
    unknown
  >[]) {
    delete property.scale
  }

  expect(admitDocument(JSON.stringify(envelope), model()).core).toEqual(
    toRuntimeMemberProperties(raw)
  )
  envelope.version = MemberKeys.version
  expect(() => admitDocument(JSON.stringify(envelope), model())).toThrow()
})

it('round-trips nonuniform scale and rejects singular stored transforms', () => {
  const raw = source()
  const property = raw.props?.pa as unknown as Record<string, unknown>

  property.scale = [2, 3, 4]
  expect(admitDocument(serializeStoredDocument(raw), model()).core).toEqual(
    toRuntimeMemberProperties(raw)
  )
  property.scale = [0, 3, 4]
  expect(() => admitDocument(serializeStoredDocument(raw), model())).toThrow()
})

it('preserves version six geometry and affine poses when admitting the component-capable format', () => {
  const raw = source()
  const envelope = JSON.parse(serializeStoredDocument(raw))

  envelope.version = '6.0.0'
  for (const property of Object.values(envelope.core.props) as Record<
    string,
    unknown
  >[]) {
    delete property.scale
    property.deformation = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0]
  }

  expect(admitDocument(JSON.stringify(envelope), model()).core).toEqual(
    toRuntimeMemberProperties(raw)
  )
})
