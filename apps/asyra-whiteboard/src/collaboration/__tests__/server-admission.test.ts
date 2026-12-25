// @vitest-environment node
import { expect, it } from 'vitest'
import { EventTypes } from '@asyra/reactive-events'
import { type SharedPublication } from '@asyra/factory'
import { SharedDataChannelNames } from '@asyra/utils'
import {
  BOARD_COMPONENT,
  BOARD_PROPERTY,
  DEFAULT_VALUES
} from '../../domain/model'
import { admitPublication } from '../protocol'

it('admits coalesced creations without an editor runtime or property registry', () => {
  const publication: SharedPublication = {
    publicationId: 'server-publication',
    artifactId: 'server-artifact',
    transactionId: 1,
    origin: 'action',
    mode: 'atomic',
    slices: [
      {
        sliceId: 'slice',
        orderedIds: ['a', 'b'],
        batches: [
          {
            batchId: 'properties',
            channel: SharedDataChannelNames.PROPS,
            deliveries: [
              {
                deliveryId: 'properties',
                eventName: EventTypes.ADD_PROPERTY,
                orderedIds: ['pa', 'pb'],
                payload: {
                  data: ['pa', 'pb'].map((id) => ({
                    id,
                    type: BOARD_PROPERTY,
                    ...DEFAULT_VALUES
                  }))
                }
              }
            ]
          },
          {
            batchId: 'elements',
            channel: SharedDataChannelNames.SCENE_TREE,
            deliveries: ['a', 'b'].map((id, index) => ({
              deliveryId: id,
              eventName: EventTypes.ADD_ELEMENT,
              orderedIds: [id],
              payload: {
                data: {
                  id,
                  type: BOARD_COMPONENT,
                  parentId: 'workspace',
                  props: { [BOARD_PROPERTY]: 'p' + id }
                },
                parentId: 'workspace',
                index
              }
            }))
          }
        ]
      }
    ]
  }

  expect(admitPublication(publication)).toBe(publication)
})
