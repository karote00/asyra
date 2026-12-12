export interface RateField {
  centerRate: number
  edgeRate: number
  xSlope: number
  ySlope: number
}

export type Phase =
  'Coat' | 'Expose' | 'Develop' | 'Wet etch' | 'Rinse' | 'Strip' | 'Measure'

export interface RateInput {
  xMm: number
  yMm: number
  radiusMm: number
  oxideNm: number
  rateNmMin: number
}

export interface ReferenceSite {
  xMm: number
  yMm: number
  rateNmMin: number
}

export interface ValidationError {
  predictedNm: number
  observedNm: number
  residualNm: number
}

// Private implementations are trusted build inputs. Projects hold versioned keys only.
export type ProcessExtension = {
  key: string
  title: string
  conditions: string
} & (
  | { kind: 'operation'; phase: Phase; factor: number }
  | {
      kind: 'equipment' | 'material' | 'solver'
      rate(input: Readonly<RateInput>): number
    }
  | {
      kind: 'measurement'
      format: string
      accept: string
      toCsv(contents: string): string
    }
  | {
      kind: 'calibration'
      fit(
        training: readonly ReferenceSite[],
        radiusMm: number,
        fitted: Readonly<RateField>
      ): RateField
    }
  | { kind: 'validation'; accept(errors: readonly ValidationError[]): boolean }
)

export type ProcessMethod = Exclude<ProcessExtension['kind'], 'operation'>
export type Objective = 'width' | 'duration' | 'lateral' | 'window' | 'balanced'

export interface ProcessStep {
  operation: string
  percent: number
}

export interface ProcessProgram {
  methods: Record<ProcessMethod, string>
  steps: ProcessStep[]
  objective: Objective
  timeCostNmPerMinute: number
}
