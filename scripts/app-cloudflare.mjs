import assert from 'node:assert/strict'
import { pathToFileURL } from 'node:url'
import { runArtifactTasks } from './production-artifact-verification.mjs'
import { deploymentApps, writeMatrix } from './cloudflare-targets.mjs'
import { prepareApps, verifyDeployment } from './cloudflare-pages.mjs'

export function runDeploymentVerification(mode, target, execute) {
  runArtifactTasks(mode, deploymentApps(target), execute)
}

if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(process.argv[1]).href
) {
  const [, , mode, target] = process.argv

  if (mode === 'matrix') {
    await writeMatrix(target, process.env.GITHUB_OUTPUT)
  } else if (mode === 'build' || mode === 'test') {
    runDeploymentVerification(mode, target)
  } else if (mode === 'prepare') {
    await prepareApps({ target })
  } else if (mode === 'ensure-project') {
    const { ensureProject } = await import('./cloudflare-release-guidance.mjs')

    await ensureProject(target)
  } else {
    assert.equal(mode, 'verify', 'Unknown deployment command')
    await verifyDeployment(target)
  }
}
