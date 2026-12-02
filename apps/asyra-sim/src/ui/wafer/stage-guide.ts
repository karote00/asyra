import { formatSeconds } from '../../presentation/format-seconds'
import type { WaferRecipe } from '../../analysis/wafer/process'
import type { ProcessStage } from './use-wafer-playback'

interface WaferStep {
  id: ProcessStage
  label: string
  short: string
  reason: string
  next: string
}

export function waferStageGuide(recipe: WaferRecipe): WaferStep[] {
  const seconds = formatSeconds(recipe.seconds)

  return [
    {
      id: 'mask',
      label: recipe.opticalTransfer ? 'Transferred mask' : 'Patterned resist',
      short: recipe.opticalTransfer ? 'Mask' : 'Resist',
      reason:
        'The mask covers part of the oxide. Its openings let the liquid reach the oxide underneath.',
      next: 'Next, lower the wafer into the bath.'
    },
    {
      id: 'load',
      label: 'Immerse wafer',
      short: 'Immerse',
      reason:
        'The wafer enters the bath. The view moves closer so you can follow one opening in the mask.',
      next: 'Wet etch begins in the close-up.'
    },
    {
      id: 'etch',
      label: 'Wet etch',
      short: 'Etch',
      reason:
        'Etchant dissolves oxide through the mask openings. The recipe sets how long the wafer stays in the bath.',
      next: `Rinse at ${seconds} s of bath exposure.`
    },
    {
      id: 'rinse',
      label: 'Rinse',
      short: 'Rinse',
      reason: `The ${seconds} s bath exposure is over. Rinsing washes away the etchant and stops oxide removal.`,
      next: 'Remove the mask after rinsing.'
    },
    {
      id: 'strip',
      label: 'After strip',
      short: 'Strip',
      reason:
        'The etchant has been rinsed away. Removing the mask reveals the pattern etched into the oxide.',
      next: 'Inspect the pattern once the mask is gone.'
    }
  ]
}
