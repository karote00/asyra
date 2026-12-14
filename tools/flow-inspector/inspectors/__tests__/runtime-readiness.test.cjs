const test = require('node:test')
const assert = require('node:assert/strict')
const inspector = require('../ai-agent-runtime-flow-inspector.data.cjs')

test('Inspector covers each required Gate 4 owner and bypass family', () => {
  const ids = new Set(inspector.steps.map((item) => item.id))

  ;[
    'compose-ai-runtime',
    'route-natural-language-intent',
    'collect-app-context',
    'describe-action-registry',
    'request-provider-plan',
    'normalize-provider-result',
    'validate-complete-plan',
    'evaluate-app-permissions',
    'preview-confirm-plan',
    'run-plan-transaction',
    'execute-app-actions',
    'mutate-canonical-state',
    'settle-plan-transaction',
    'project-derived-output',
    'transport-optional-publication',
    'produce-redacted-audit',
    'cleanup-feature-invocation'
  ].forEach((id) => assert.ok(ids.has(id), id))

  const routeIds = new Set(inspector.routes.map((item) => item.id))

  ;[
    'bypass-ai-disabled',
    'bypass-provider-disabled',
    'retry-provider-attempt',
    'fail-complete-validation',
    'deny-complete-plan',
    'cancel-confirmation',
    'fail-action-batch',
    'bypass-non-collaborative',
    'finish-feature-invocation'
  ].forEach((id) => assert.ok(routeIds.has(id), id))
})

test('every Inspector step maps to a bounded product case and DoD', () => {
  const covered = new Set(
    inspector.acceptanceContracts.flatMap((contract) => contract.stepIds)
  )

  inspector.steps.forEach((item) => {
    assert.ok(covered.has(item.id), `${item.id} lacks acceptance coverage`)
    assert.ok(
      item.specRefs.some(
        (reference) =>
          reference === '#product-cases' ||
          reference === '#definition-of-done' ||
          reference === '#supported-behavior' ||
          reference === '#provider-adapter-decision'
      ),
      `${item.id} lacks a product/DoD reference`
    )
  })
})
