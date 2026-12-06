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
      pa: { id: 'pa', type: MemberKeys.property, data },
      pb: {
        id: 'pb',
        type: MemberKeys.property,
        data: { ...data, position: [1, 2, 3] }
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
  expect(envelope.core.props.pa.data.geometry).toBe(0)
  expect(envelope.core.props.pb.data.geometry).toBe(0)
  expect(JSON.stringify(raw)).toBe(before)
  expect(admitDocument(encoded, model()).core).toEqual(raw)
})
it('rejects invalid geometry references before applying a document', () => {
  for (const reference of [-1, 1, 0.5, '0', null]) {
    const envelope = JSON.parse(serializeDocument(source()))

    envelope.core.props.pa.data.geometry = reference
    expect(() => admitDocument(JSON.stringify(envelope), model())).toThrow(
      'Invalid geometry table reference'
    )
  }
})
it('admits the prior uncompressed solid-fill document at the migration boundary', () => {
  const raw = source()

  expect(
    admitDocument(JSON.stringify({ version: '2.0.0', core: raw }), model()).core
  ).toEqual(raw)
})
