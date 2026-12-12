import type { Core } from '@asyra/core'
import {
  ComponentTypes,
  PropertyFields,
  PropertyNames,
  PropertyTypes
} from '../constants'
import { installModelProperties } from './properties'

import {
  PropertyTypes as FrameworkProperties,
  DefaultPositionData
} from '@asyra/utils'
const componentNames = {
  PATTERN: 'Process design',
  PATTERN_RESULT: 'Process study',
  OPTICAL: 'Optical experiment',
  OPTICAL_HEAD: 'Projection head',
  OPTICAL_RESULT: 'Developed resist',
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
  core.definePropertyComponent({
    type: FrameworkProperties.POSITION,
    defaults: { ...DefaultPositionData, scaleX: 1, scaleY: 1 }
  })
  for (const key of [
    'PATTERN',
    'PATTERN_RESULT',
    'OPTICAL',
    'OPTICAL_HEAD',
    'OPTICAL_RESULT',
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
        key === 'PATTERN' ||
        key === 'OPTICAL' ||
        key === 'WAFER' ||
        key === 'ETCHING' ||
        key === 'BODY' ||
        key === 'CANDIDATE',
      properties: [
        ...(key === 'OPTICAL_HEAD'
          ? [
              {
                name: FrameworkProperties.POSITION,
                type: FrameworkProperties.POSITION,
                alias: ['x', 'y', 'rotation', 'scaleX', 'scaleY']
              }
            ]
          : []),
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
