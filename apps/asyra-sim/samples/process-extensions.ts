import type { ProcessExtension } from '../src/extensions/process'

// Synthetic fixtures for local extension development. No measurements from a fab.
export default [
  {
    kind: 'equipment',
    key: 'tilted-bath@1',
    title: 'Bath gradient',
    conditions: 'Synthetic. ±5% along wafer X.',

    rate: (p) => p.rateNmMin * (1 + (0.05 * p.xMm) / p.radiusMm)
  },
  {
    kind: 'material',
    key: 'dense-oxide@1',
    title: 'Dense oxide',
    conditions: 'Synthetic. 80% of the reference rate.',

    rate: (p) => 0.8 * p.rateNmMin
  },
  {
    kind: 'solver',
    key: 'limited-rate@1',
    title: 'Rate ceiling',
    conditions: 'Synthetic. Isotropic front limited to 85 nm/min.',

    rate: (p) => Math.min(85, p.rateNmMin)
  },
  {
    kind: 'operation',
    key: 'gentle-etch@1',
    phase: 'Wet etch',
    title: 'Gentle etch',
    factor: 0.5,
    conditions: 'Synthetic. Half the bath rate for this pass.'
  },
  {
    kind: 'measurement',
    key: 'tabs@1',
    title: 'Wafer TSV',
    format: 'TSV',
    accept: '.tsv,text/tab-separated-values',
    conditions: 'Tab-delimited wafer records without embedded delimiters.',

    toCsv: (s) => s.replaceAll('\t', ',')
  },
  {
    kind: 'calibration',
    key: 'constant@1',
    title: 'Constant mean',
    conditions: 'Mean training rate without spatial variation.',

    fit: (sites) => {
      const mean = sites.reduce((sum, p) => sum + p.rateNmMin, 0) / sites.length

      return { centerRate: mean, edgeRate: mean, xSlope: 0, ySlope: 0 }
    }
  },
  {
    kind: 'validation',
    key: 'ten-nm@1',
    title: '10 nm check',
    conditions: 'Require every held-out thickness error to be within 10 nm.',

    accept: (rows) =>
      rows.length > 0 && rows.every((r) => Math.abs(r.residualNm) <= 10)
  }
] satisfies ProcessExtension[]
