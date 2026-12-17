import assert from 'node:assert/strict'
import { appendFile } from 'node:fs/promises'

// Public deployment identities; runtime and persisted App identities are unchanged.
export const DEPLOYMENT_APPS = Object.freeze([
  {
    id: 'asyra-design',
    project: 'asyra-design',
    workflow: 'design-cloudflare.yml',
    origin: 'https://design.asyra.dev',
    root: 'apps/asyra-design',
    output: 'apps/asyra-design/dist/frontend'
  },
  {
    id: 'asyra-fieldscope',
    project: 'asyra-fieldscope',
    workflow: 'fieldscope-cloudflare.yml',
    origin: 'https://fieldscope.asyra.dev',
    root: 'apps/asyra-fieldscope',
    output: 'apps/asyra-fieldscope/dist/frontend'
  },
  {
    id: 'asyra-sim',
    project: 'asyra-sim',
    workflow: 'sim-cloudflare.yml',
    origin: 'https://sim.asyra.dev',
    root: 'apps/asyra-sim',
    output: 'apps/asyra-sim/dist'
  },
  {
    id: 'asyra-bim',
    project: 'asyra-bim',
    workflow: 'bim-cloudflare.yml',
    origin: 'https://asyra-bim.pages.dev',
    root: 'apps/asyra-bim',
    output: 'apps/asyra-bim/dist'
  }
])

export function deploymentApps(target) {
  if (target === 'all') {
    return DEPLOYMENT_APPS
  }

  const app = DEPLOYMENT_APPS.find(({ id }) => id === target)

  assert.ok(app, 'Unknown deployment App')

  return [app]
}

// The last production upload before the workspace rename predates release guidance.
// Only this immutable predecessor has the original marker and source directory.
export function deploymentIdentity(id, sourceSha) {
  if (
    id === 'asyra-fieldscope' &&
    sourceSha === 'a65d5be091668f09e9d2fa8bb979c1064d8f9a00'
  ) {
    return 'fieldscope'
  }

  return id
}

export async function writeMatrix(target, output) {
  const include = deploymentApps(target).map(({ id, project, origin }) => ({
    app: id,
    project,
    origin
  }))

  await appendFile(output, `matrix=${JSON.stringify({ include })}\n`)
}
