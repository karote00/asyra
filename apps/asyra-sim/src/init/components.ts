import type { Core } from '@asyra/core'
import {
  ComponentTypes,
  PropertyFields,
  PropertyNames,
  PropertyTypes
} from '../constants'
import { installModelProperties } from './properties'

const componentNames = {
  WAFER: 'Wafer',
  WAFER_RESULT: 'Wafer result',
  ETCHING: 'Etching section',
  ETCHING_RESULT: 'Etching result',
  BODY: 'Body',
  CANDIDATE: 'Candidate',
  EXPERIMENT: 'Experiment',
  RUN_REFERENCE: 'Retained run'
} as const

export function installModelComponents(core: Core): void {
  installModelProperties(core)
  for (const key of [
    'WAFER',
    'WAFER_RESULT',
    'ETCHING',
    'ETCHING_RESULT',
    'BODY',
    'CANDIDATE',
    'EXPERIMENT',
    'RUN_REFERENCE'
  ] as const) {
    core.defineComponent({
      type: ComponentTypes[key],
      idPrefix: ComponentTypes[key],
      namePrefix: componentNames[key],
      isContainer:
        key === 'WAFER' ||
        key === 'ETCHING' ||
        key === 'BODY' ||
        key === 'CANDIDATE',
      properties: [
        {
          name: PropertyNames[key],
          type: PropertyTypes[key],
          alias:
            PropertyNames[key] === PropertyFields[key]
              ? []
              : [PropertyFields[key]]
        }
      ],

      // The registered spatial layer owns visual output; there is no 2D surrogate.
      renderStrategy: () => null
    })
  }
}
