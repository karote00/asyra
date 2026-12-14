/* eslint-disable @typescript-eslint/no-require-imports */
const path = require('node:path')
const {
  collect,
  isSameRunEvidence,
  hash
} = require('../../../scripts/ci/browser-results.cjs')

// Additional localization never grants passing authority to the required gate.
// It consumes the full producer bundle, not the representative case inventory.
function projectObservations(
  root,
  directory,
  identity,
  selectedSuites,
  envelopes
) {
  const { readBundle } = require('./observation-files.cjs')
  const { safePath } = require('./snapshot.cjs')
  const result = { producers: {}, blockers: [] }

  for (const [producer, suite] of [
    ['design', 'functional'],
    ['collaboration', 'collaboration']
  ]) {
    if (!selectedSuites.includes(suite)) {
      result.producers[producer] = { status: 'not-selected' }
      continue
    }

    try {
      const matches = envelopes.filter((entry) => entry?.producer === producer)

      if (
        matches.length !== 1 ||
        !isSameRunEvidence(matches[0].identity, identity)
      ) {
        throw new Error('Missing matching producer identity')
      }

      const expected = matches[0].identity
      const bundle = path.join(
        directory,
        'flow-observations-' +
          producer +
          '-' +
          expected.run +
          '-' +
          expected.attempt
      )

      safePath(root, bundle)
      const { state, records } = readBundle(root, bundle, expected)

      if (
        !records.some(
          (record) =>
            hash(JSON.stringify(record.report)) === matches[0].reportDigest
        )
      ) {
        throw new Error('Bundle does not contain the collected product report')
      }

      if (!state.currentCases.length) {
        throw new Error('No observed cases in selected bundle')
      }

      let status = 'observed'

      if (state.currentCases.some((item) => item.status === 'failed')) {
        status = 'failed'
      } else if (
        state.warningGroups.current.length ||
        state.currentCases.some((item) => item.resolution === 'stale')
      ) {
        status = 'unverified'
      }

      if (status !== 'observed') {
        result.blockers.push(producer + ': retained observations are ' + status)
      }

      result.producers[producer] = { status, ...state }
    } catch (error) {
      result.producers[producer] = {
        status: 'unverified',
        reason: error.message
      }
      result.blockers.push(producer + ': ' + error.message)
    }
  }

  return result
}

module.exports = { collect, projectObservations }
