import { expect, it } from 'vitest'
import type { CoreRawData } from '@asyra/utils'
import { serializeDocument, admitDocument } from '../document.js'
import { defaultMember, MemberKeys } from '../../domain/member.js'
import { GeometryPreparation } from '../../geometry/prepare.js'
import type { ModelProjection } from '../../derived-state/model.js'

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
          props: { [MemberKeys.slot]: 'pa' }
        },
        b: {
          id: 'b',
          type: MemberKeys.component,
          name: 'Second',
          parentId: 'w',
          props: { [MemberKeys.slot]: 'pb' }
        }
      }
    },
    props: {
      pa: { id: 'pa', type: MemberKeys.property, ...data },
      pb: {
        id: 'pb',
        type: MemberKeys.property,
        ...data,
        position: [1, 2, 3]
      }
    }
  } as unknown as CoreRawData
}

const model = () =>
  ({ preparation: new GeometryPreparation() }) as ModelProjection

it('deduplicates only serialized geometry and restores identities, poses and source values', () => {
  const raw = source(),
    before = JSON.stringify(raw)
  const encoded = serializeDocument(raw),
    envelope = JSON.parse(encoded)

  expect(envelope.geometryTable).toHaveLength(1)
  expect(envelope.core.props.pa.geometry).toBe(0)
  expect(envelope.core.props.pb.geometry).toBe(0)
  expect(JSON.stringify(raw)).toBe(before)
  expect(admitDocument(encoded, model()).core).toEqual(raw)
})
it('rejects invalid geometry references before applying a document', () => {
  for (const reference of [-1, 1, 0.5, '0', null]) {
    const envelope = JSON.parse(serializeDocument(source()))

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
    const { id, type, ...data } = property

    legacy.props[propertyId] = { id, type, data }
  }

  expect(
    admitDocument(JSON.stringify({ version: '2.0.0', core: legacy }), model())
      .core
  ).toEqual(raw)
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
  const admitted = admitDocument(serializeDocument(raw), model())

  expect(admitted.prepared.size).toBe(2)
  expect(admitted.core.sceneTree.elements).toEqual(raw.sceneTree.elements)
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
    expect(() => admitDocument(serializeDocument(raw), model())).toThrow(
      /hierarchy/
    )
  }
})

it('migrates v3 positions while preserving edited geometry and canonical identities', () => {
  const raw = source()
  const envelope = JSON.parse(serializeDocument(raw))

  envelope.version = '3.0.0'
  for (const [propertyId, property] of Object.entries(
    envelope.core.props as Record<string, Record<string, unknown>>
  )) {
    const { id, type, ...data } = property

    envelope.core.props[propertyId] = { id, type, data }
  }

  expect(admitDocument(JSON.stringify(envelope), model()).core).toEqual(raw)
  envelope.core.props.pa.data.position = [0, Infinity, 0]
  expect(() => admitDocument(JSON.stringify(envelope), model())).toThrow(
    /position/
  )
})

it('migrates independent v4 positions and rejects legacy definition fields that shadow property metadata', () => {
  const raw = source()
  const envelope = JSON.parse(serializeDocument(raw))

  envelope.version = '4.0.0'
  for (const [key, property] of Object.entries(
    envelope.core.props as Record<string, Record<string, unknown>>
  )) {
    const { id, type, position, ...data } = property

    envelope.core.props[key] = { id, type, position, data }
  }

  expect(admitDocument(JSON.stringify(envelope), model()).core).toEqual(raw)
  envelope.core.props.pa.data.id = 'pa'
  expect(() => admitDocument(JSON.stringify(envelope), model())).toThrow()
})

it('migrates version five identity only at the document boundary', () => {
  const raw = source()
  const envelope = JSON.parse(serializeDocument(raw))

  envelope.version = '5.0.0'
  for (const property of Object.values(envelope.core.props) as Record<
    string,
    unknown
  >[]) {
    delete property.deformation
  }

  expect(admitDocument(JSON.stringify(envelope), model()).core).toEqual(raw)
  envelope.version = MemberKeys.version
  expect(() => admitDocument(JSON.stringify(envelope), model())).toThrow()
})

it('round-trips nonuniform deformation and rejects singular stored transforms', () => {
  const raw = source()
  const property = raw.props?.pa as unknown as Record<string, unknown>

  property.deformation = [2, 0.5, 0, 0, 0, 3, 0, 0, 0, 0, 4, 0]
  expect(admitDocument(serializeDocument(raw), model()).core).toEqual(raw)
  property.deformation = [0, 0, 0, 0, 0, 3, 0, 0, 0, 0, 4, 0]
  expect(() => admitDocument(serializeDocument(raw), model())).toThrow()
})

it('preserves version six geometry and affine poses when admitting the component-capable format', () => {
  const raw = source()
  const envelope = JSON.parse(serializeDocument(raw))

  envelope.version = '6.0.0'
  expect(admitDocument(JSON.stringify(envelope), model()).core).toEqual(raw)
})
