import assert from 'node:assert/strict'
import { identityRules, identifierSource } from '../naming/identity.mjs'
import { displaySource, separatorLines } from '../naming/display.mjs'
import {
  checkDelivery,
  checkHomePaths,
  repositoryTextViolations
} from '../naming/text.mjs'
import { checkCopy } from '../naming/copy.mjs'

export function checkName({ args, context, runner }, read) {
  assert.equal(args.length, 1)
  const [file] = args
  const bytes = read(file)
  const source = bytes.toString()

  assert.equal(runner, 'naming')
  checkDelivery(file, source)
  assert.deepEqual(
    checkHomePaths([file], () => bytes, { [file]: context.retained }),
    [],
    file
  )
  assert.deepEqual(
    repositoryTextViolations([file], () => source),
    [],
    file
  )
  const rules = identityRules({ ...context, repositoryRoot: '.' })

  if (identifierSource(file)) {
    assert.deepEqual(rules.identifiers(file, source), [])
  }

  if (displaySource(file)) {
    assert.deepEqual(separatorLines(source), [], file)
  }

  checkCopy(file, source, rules)
}
