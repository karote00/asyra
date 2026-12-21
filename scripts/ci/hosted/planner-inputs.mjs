import assert from 'node:assert/strict'
import path from 'node:path'
import fs from 'node:fs'
import { digest, scope } from '../planning/identity.mjs'
import { parserProject } from './parser.mjs'

// Syntax is data. Executable packages can come only from an original
// installation in this request's accepted history, never from main's index.
export async function plannerInputs(
  identity,
  prior,
  remote,
  main,
  root,
  measure
) {
  const profile = parserProject(
    JSON.parse(fs.readFileSync('package.json', 'utf8')),
    fs.readFileSync('yarn.lock', 'utf8')
  )
  const eligible =
    identity.fork ||
    identity.attempt !== 1 ||
    !prior.history.complete ||
    prior.history.barrier
      ? []
      : prior.documents.filter(
          ({ doc }) => doc.parser?.key === profile.key && doc.index
        )
  const [builder] = eligible
  const installed = eligible.find(({ doc }) => doc.parser.action === 'install')

  function check({ run, doc }) {
    const record = doc.record

    assert.deepEqual(scope(record.identity), scope(identity))
    assert.equal(record.identity.run, run.id)
    assert.equal(record.identity.attempt, run.run_attempt)
    assert.equal(record.identity.head, run.head_sha)
    assert.equal(record.conclusion, 'success')
  }

  function offer(source, kind) {
    if (!source) {
      return
    }

    check(source)
    const { run } = source
    const name = 'source-' + kind + '-' + run.run_attempt

    try {
      return { name, asset: remote.entry(run, name) }
    } catch {
      return undefined
    }
  }

  const index = offer(builder, 'index')
  const packages = offer(installed, 'parser')
  const assets = [index, packages].filter(Boolean).map((o) => o.asset)

  if (assets.length) {
    await remote.stage(assets)
  }

  if (!index) {
    await main.prepareSyntax(profile.key)
  }

  function syntax() {
    if (!index) {
      return main.syntax(profile.key)
    }

    const value = remote.json(builder.run, index.name, 'syntax.gz')

    assert.equal(value.digest, builder.doc.index)
    assert.equal(digest(value.content), builder.doc.index)

    return {
      ...value,

      authenticate: (content) => content === value.content
    }
  }

  function parser() {
    if (!packages) {
      return
    }

    remote.file(
      installed.run,
      packages.name,
      'parser.zip',
      path.join(root, 'parser.zip')
    )

    return installed.doc.parser
  }

  return {
    profile,
    priorIndex: measure('priorSyntax', syntax),

    parser: () => measure('priorParser', parser)
  }
}
