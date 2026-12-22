import { validateCandidate } from './identity.mjs'
import { revision } from './impact.mjs'
import { resolvePlan } from './plan.mjs'
import { gitCandidate } from './trees.mjs'

export async function planSources(input) {
  validateCandidate(input.identity)
  const collect = input.collect ?? gitCandidate(input)
  const { measure = (_, fn) => fn() } = input
  const state = measure('revision', () => revision({ collect }))
  const scheduled = ['daily', 'weekly'].includes(input.identity.event)

  if (!state.effective.length && !input.full && !scheduled) {
    return resolvePlan(input, state)
  }

  const load = input.load ?? (() => import('./compiler.mjs'))
  const configured = input.prepare
    ? { ...input, ...(await input.prepare()) }
    : input
  const { compiler } = await load(configured)
  const provider = compiler(configured)

  const compile = (snapshot) =>
    measure('compile', () => provider.compile(snapshot))

  const result = measure('resolve', () =>
    resolvePlan({ ...configured, ...provider, compile }, state)
  )

  if (input.saveIndex) {
    await measure('storeSyntax', () => input.saveIndex(provider.save()))
  }

  return result
}
