import { assertProducer } from './main-materials.mjs'
import { optionalInput } from './transfers.mjs'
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
  measure,
  origins = {}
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

    return optionalInput(() => ({ name, asset: remote.entry(run, name) }))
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

  function checkpoint() {
    const value = main.syntax(profile.key)

    if (value) {
      assert.ok(value.origin?.checkpoint)
      origins.index = value.origin
    }

    return value
  }

  function syntax() {
    if (!index) {
      return checkpoint()
    }

    const value = optionalInput(() =>
      remote.json(builder.run, index.name, 'syntax.gz')
    )

    if (!value) {
      return checkpoint()
    }

    assert.equal(value.digest, builder.doc.index)
    assert.equal(digest(value.content), builder.doc.index)
    origins.index = {
      ...reference(builder.doc, index.asset),
      index: builder.doc.index
    }

    return {
      ...value,

      authenticate: (content) => content === value.content
    }
  }

  function parser() {
    if (!packages) {
      return
    }

    return optionalInput(() => {
      remote.file(
        installed.run,
        packages.name,
        'parser.zip',
        path.join(root, 'parser.zip')
      )

      origins.parser = reference(installed.doc, packages.asset)

      return installed.doc.parser
    })
  }

  return {
    profile,
    origins,
    priorIndex: measure('priorSyntax', syntax),

    parser: () => measure('priorParser', parser)
  }
}

function reference(doc, asset) {
  const { run, attempt, request, head, tree } = doc.record.identity
  const { id, digest: hash, size_in_bytes: bytes } = asset

  assert.ok(
    Number.isSafeInteger(id) &&
      id > 0 &&
      Number.isSafeInteger(bytes) &&
      bytes > 0
  )
  assert.match(hash, /^sha256:[0-9a-f]{64}$/)

  return { run, attempt, request, head, tree, asset: { id, hash, bytes } }
}

// The validator has its own transport and trusted history. Never accept the
// planner's runtime hash alone as evidence of a still-current producer.
export async function verifyPlannerOrigins(
  identity,
  origins,
  runtime,
  prior,
  remote,
  main
) {
  assert.equal(Boolean(origins.parser), runtime?.action === 'restore')
  const claims = Object.entries(origins)

  if (!claims.length) {
    return
  }

  assert.ok(
    runtime &&
      !identity.fork &&
      identity.attempt === 1 &&
      prior.history.complete &&
      !prior.history.barrier
  )
  const runs = new Map()

  for (const [kind, row] of claims) {
    assert.ok(['parser', 'index'].includes(kind))
    assert.ok(
      Number.isSafeInteger(row.run) &&
        row.run > 0 &&
        row.run < identity.run &&
        row.attempt === 1
    )
    if (!runs.has(row.run)) {
      runs.set(row.run, await remote.reopen(row.run))
    }

    const { run, entry } = runs.get(row.run)

    assertProducer(run, row, identity)
    const asset = entry('source-' + kind + '-' + row.attempt)

    if (row.checkpoint) {
      assert.equal(kind, 'index')
      await main.prepare()
      assert.deepEqual(main.syntaxOrigin(runtime.key, asset), row)
      continue
    }

    const source = prior.documents.find((item) => item.run.id === row.run)

    assert.ok(source, 'Missing planner producer')
    const { doc } = source

    assert.deepEqual(scope(doc.record.identity), scope(identity))
    assert.deepEqual(
      {
        ...reference(doc, asset),
        ...(kind === 'index' ? { index: doc.index } : {})
      },
      row
    )
    assert.equal(doc.parser.key, runtime.key)
    if (kind === 'parser') {
      assert.equal(doc.parser.action, 'install')
      assert.equal(doc.parser.checksum, runtime.checksum)
      assert.deepEqual(doc.parser.tree, runtime.tree)
    }
  }
}
