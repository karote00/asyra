import { validateCandidate } from './identity.mjs'
import { revision } from './impact.mjs'
import { resolvePlan } from './plan.mjs'
import { gitCandidate } from './trees.mjs'

export async function planSources(input) {
  validateCandidate(input.identity)
  const collect = input.collect ?? gitCandidate(input)
  const state = revision({ collect })
  const scheduled = ['daily', 'weekly'].includes(input.identity.event)

  if (!state.effective.length && !input.full && !scheduled) {
    return resolvePlan(input, state)
  }

  const load = input.load ?? (() => import('./compiler.mjs'))
  const configured = input.prepare ? { ...input, ...input.prepare() } : input
  const { compiler } = await load(configured)
  const provider = compiler(configured)

  const result = resolvePlan({ ...configured, ...provider }, state)

  if (input.saveIndex) {
    await input.saveIndex(provider.save())
  }

  return result
}
