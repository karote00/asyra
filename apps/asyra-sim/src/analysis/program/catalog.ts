import installed from '../../../samples/process-extensions'
import type {
  ProcessExtension,
  Phase,
  ProcessProgram
} from '../../extensions/process'

export const phases: Phase[] = [
  'Coat',
  'Expose',
  'Develop',
  'Wet etch',
  'Rinse',
  'Strip',
  'Measure'
]
export const objectives = {
  width: 'Closest to target width',
  duration: 'Shortest active time',
  lateral: 'Least lateral removal',
  window: 'Smallest width spread',
  balanced: 'Custom width and time'
}

export const baseProgram: ProcessProgram = {
  methods: {
    equipment: 'bath@1',
    material: 'thermal@1',
    solver: 'isotropic@1',
    measurement: 'csv@1',
    calibration: 'map@1',
    validation: 'residual@1'
  },
  steps: ['expose', 'develop', 'etch', 'rinse', 'strip'].map((id) => ({
    operation: id + '@1',
    percent: 100
  })),
  timeCostNmPerMinute: 20,
  objective: 'width'
}

const builtins: ProcessExtension[] = [
  ...phases.map((phase, i): ProcessExtension => ({
    kind: 'operation',
    phase,
    key:
      ['coat', 'expose', 'develop', 'etch', 'rinse', 'strip', 'measure'][i] +
      '@1',
    title: phase,
    factor: 1,
    conditions: 'One static illumination and oxide stack per experiment.'
  })),
  {
    key: 'bath@1',
    kind: 'equipment',
    title: 'Static bath',
    conditions: 'Uniform bath conditions over time.',

    rate: (p) => p.rateNmMin
  },
  {
    key: 'thermal@1',
    kind: 'material',
    title: 'Thermal oxide',
    conditions: 'Use the supplied oxide removal rates.',

    rate: (p) => p.rateNmMin
  },
  {
    key: 'isotropic@1',
    kind: 'solver',
    title: 'Isotropic front',
    conditions: 'Equal lateral and vertical travel in nm/min.',

    rate: (p) => p.rateNmMin
  },
  {
    key: 'csv@1',
    kind: 'measurement',
    title: 'Wafer CSV',
    format: 'CSV',
    accept: '.csv,text/csv',
    conditions: 'Positions in mm, thickness in nm and time in s.',

    toCsv: (s) => s
  },
  {
    key: 'map@1',
    kind: 'calibration',
    title: 'Wafer field',
    conditions: 'Fit the training sites only.',

    fit: (_sites, _r, field) => ({ ...field })
  },
  {
    key: 'residual@1',
    kind: 'validation',
    title: 'Report residuals',
    conditions: 'No acceptance threshold.',

    accept: () => true
  }
]

export function processCatalog(extensions: readonly ProcessExtension[]) {
  const entries = new Map<string, ProcessExtension>()

  for (const item of [...builtins, ...extensions]) {
    if (
      !/^[a-z][a-z0-9-]{0,62}@[1-9][0-9]{0,5}$/.test(item.key) ||
      entries.has(item.key) ||
      !item.title.trim() ||
      !item.conditions.trim() ||
      item.conditions.length > 512
    ) {
      throw Error('Invalid or duplicate process method ' + item.key)
    }

    if (
      item.kind === 'operation' &&
      (!phases.includes(item.phase) || !(item.factor > 0 && item.factor <= 10))
    ) {
      throw Error('Invalid operation ' + item.key)
    }

    entries.set(item.key, Object.freeze({ ...item }))
  }

  return {
    list(kind: ProcessExtension['kind']) {
      return [...entries.values()].filter((v) => v.kind === kind)
    },

    get<K extends ProcessExtension['kind']>(kind: K, key: string) {
      const method = entries.get(key)

      if (!method || method.kind !== kind) {
        throw Error(
          'Install the required ' +
            kind +
            ' method ' +
            key +
            ' to run this recipe.'
        )
      }

      return method as ProcessExtension & { kind: K }
    }
  }
}

export const catalog = processCatalog(installed)

export type Catalog = ReturnType<typeof processCatalog>
