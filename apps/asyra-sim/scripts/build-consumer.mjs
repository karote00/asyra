import path from 'node:path'
import process from 'node:process'
import { fileURLToPath } from 'node:url'
import { buildConsumer } from './consumer-builder.mjs'
import { createReleasePackageArtifactPlan } from '../../../scripts/release-package-artifacts.js'

if (
  process.argv[1] &&
  path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)
) {
  if (process.argv.length > 2) {
    throw new Error(
      'This command accepts no options; it always verifies the exact clean source.'
    )
  }

  await buildConsumer(createReleasePackageArtifactPlan)
}
