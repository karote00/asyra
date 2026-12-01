import { getSessionManager, type Core } from '@asyra/core'
import {
  SessionCancelPolicies,
  type SystemContextSnapshotWithDetail
} from '@asyra/utils'
import { headIds, FeatureNames, InputSystemEvents } from '../constants'
import { editOptical, opticalRecipe } from '../common-apis/lithography'
import {
  validOpticalRecipe,
  type OpticalHead
} from '../analysis/lithography/model'

export interface PlacementActions {
  start: (index: number, token: string) => Promise<boolean>
  finish: (token: string, head: OpticalHead | null) => Promise<void>
}
interface PlacementState extends Record<string, unknown> {
  index: number
  token: string
}

export function installOpticalPlacement(core: Core) {
  const input = InputSystemEvents.PLACE_OPTICAL_HEAD

  const snapshot = (
    detail: Record<string, unknown>
  ): SystemContextSnapshotWithDetail => ({
    ...core.getSystemContextSnapshot(),
    detail
  })

  const api = {
    start: (index: number, token: string) =>
      getSessionManager().handleStart(input, snapshot({ index, token })),

    finish: (token: string, head: OpticalHead | null) =>
      getSessionManager().handleEnd(input, snapshot({ token, head }))
  }

  return core.defineFeature<typeof api, PlacementState>(
    FeatureNames.PLACE_OPTICAL_HEAD,
    input,
    {
      priority: 110,
      exclusive: true,
      cancelPolicy: SessionCancelPolicies.ROLLBACK,
      api,
      session: {
        onStart: ({ detail }: SystemContextSnapshotWithDetail) => {
          const index = detail?.index,
            token = detail?.token

          return (index === 0 || index === 1) &&
            typeof token === 'string' &&
            core.getElementData(headIds[index])
            ? { index, token }
            : null
        },

        onUpdate: () => undefined,

        onEnd: ({ detail }: SystemContextSnapshotWithDetail, state) => {
          if (!detail?.head || detail.token !== state.token) {
            return
          }

          const next = opticalRecipe(core)

          next.heads[state.index] = detail.head as OpticalHead
          if (!validOpticalRecipe(next)) {
            throw Error(
              'The projection head would leave the supported optical field.'
            )
          }

          editOptical(core, next)
        }
      }
    }
  ).api
}
