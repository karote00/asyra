import fs from 'node:fs'
import { URL } from 'node:url'
import { architectureScenario } from './architecture-protocol.mjs'

export const consultationPrompts = [
  '我要設計一張玻璃與金屬構成的建築插畫。請先提出構圖、立面與材質方向，這一步先不要繪製。',
  '沿用剛才的方向，進一步說明玻璃與金屬的反射、明暗層次，以及如何檢查材質是否一致，先不要繪製。'
]

export function consultationScenario(args) {
  if (!args.length) {
    return { id: 'consultation', prompts: consultationPrompts, attachments: [] }
  }

  if (args.length !== 1 || args[0] !== '--scenario=architecture-101') {
    throw new Error('Unknown continuity scenario')
  }

  const specification = JSON.parse(
    fs.readFileSync(new URL('./architecture-101.json', import.meta.url))
  )

  return {
    id: 'taipei-101-continuity',
    attachments: specification.attachments,
    prompts: [
      architectureScenario(specification).prompt +
        '\n\nFor this first turn, deliver an initial editable pass of the full tower, then finish your response describing what you actually completed and what remains. We will refine the existing drawing in a follow-up. Both turns together have at most two minutes of work; do not wait for a perfect final illustration before handing back the initial pass.',
      'Continue from the drawing and direction you just established. Keep the existing geometry, object identities, viewpoint and composition. Refine only the existing glass and metal material contrast so their reflections and light/dark hierarchy are easier to distinguish. Do not rebuild the tower or add another copy. Describe the changes you actually made and any remaining limitations.'
    ]
  }
}

// Keep one absolute work clock across both ordinary App requests, including
// ordinary predecessor capture. Only the final request enters reporting.
export async function runConsultationPhases({
  now,
  workDeadlineAt,
  reportTimeoutMs = 60000,
  runTurn,
  prompts = consultationPrompts
}) {
  const turns = []

  for (const [index, prompt] of prompts.entries()) {
    if (now() >= workDeadlineAt) {
      return { turns, stopped: 'work-deadline' }
    }

    const evaluationWindow =
      index === prompts.length - 1
        ? { workDeadlineAt, reportTimeoutMs }
        : undefined
    const turn = await runTurn({
      index,
      prompt,
      workDeadlineAt,
      evaluationWindow
    })

    turns.push(turn)
    if (!turn.settled || !turn.resultSaved) {
      return { turns, stopped: 'incomplete-turn' }
    }

    if (!['success', 'no-change', 'partial'].includes(turn.outcome)) {
      return { turns, stopped: 'non-successful-turn' }
    }

    if (turn.outcome === 'partial') {
      const hasFollowUp = index < prompts.length - 1

      if (
        !turn.documentPath ||
        (hasFollowUp &&
          (!turn.inputIdle ||
            !turn.sourceRequestIds?.length ||
            !turn.answer?.turnId ||
            !turn.answer.text?.trim() ||
            turn.answer.attribution !== 'ordinary-assistant-answer'))
      ) {
        return { turns, stopped: 'incomplete-turn' }
      }
    }
  }

  return { turns, stopped: 'completed' }
}
