import fs from 'node:fs'
import { verifyDelivery, routingChange } from './delivery-policy.mjs'
import { snapshot, changedFiles, evidence } from './acceptance/candidate.mjs'

async function deliver(args) {
  const [input, remote] = args
  const push = input === '--pre-push'

  if (args.length !== (push ? 3 : 1)) {
    throw Error('Run yarn validate:delivery <local-run-id> first')
  }

  let needsRouting
  const candidate = await verifyDelivery({
    snapshot,
    store: evidence,
    run: input,
    hook: push ? { updates: fs.readFileSync(0, 'utf8'), remote } : undefined,

    proof(current) {
      needsRouting ??= routingChange(changedFiles(current))

      return needsRouting ? evidence.read('routing', current) : null
    },

    async review(record) {
      if (needsRouting) {
        const { reviewProof } = await import('./acceptance/local.mjs')

        await reviewProof(record)
      }
    },

    async browser(run) {
      const { localValidation } = await import('../local-validation.mjs')

      return localValidation(['--verify-e2e', run])
    }
  })

  console.log('Delivery verified - ' + candidate.head)
}

if (import.meta.main) {
  deliver(process.argv.slice(2)).catch((error) => {
    console.error(error.message)
    process.exitCode = 1
  })
}
