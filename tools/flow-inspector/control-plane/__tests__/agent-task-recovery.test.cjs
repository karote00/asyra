/* eslint-disable @typescript-eslint/no-require-imports */
const {
  test,
  assert,
  fs,
  path,
  randomUUID,
  createTaskOwner,
  fixture,
  root,
  sourceFile
} = require('./agent-task-fixtures.cjs')

test(
  'retained derived task rejects substituted locations descriptors and actual source bytes',
  { skip: process.platform !== 'darwin' },
  async () => {
    const { owner, request, directory, contract } = fixture()
    const result = await owner.wait(owner.start(request, 'human'))

    assert.equal(result.verificationStatus, 'passed', result.error)
    await owner.close()
    const recordPath = path.join(directory, result.id, 'task.json')
    const original = fs.readFileSync(recordPath, 'utf8')

    const open = () =>
      createTaskOwner(root, {
        directory,

        getBaseline: () => ({ contract, revision: 1 }),

        available: () => true
      })

    for (const mutate of [
      (record) => {
        delete record.attempts.at(-1).verdict.runtimeAuthority
      },
      (record) => {
        record.attempts.at(-1).verdict.runtimeAuthority.digest = '0'.repeat(64)
      },
      (record) => {
        delete record.attempts.at(-1).verdict.executionSource
      },
      (record) => {
        record.attempts.at(-1).verdict.runtimeSource = null
      },
      (record) => {
        record.attempts.at(-1).verdict.verificationSource.digest = '0'.repeat(
          64
        )
      },
      (record) => {
        record.attempts.at(-1).verdict.configurationDigest = '0'.repeat(64)
      },
      (record) => {
        record.attempts.at(-1).verdict.baselineDigest = '0'.repeat(64)
      },
      (record) => {
        record.attempts.at(-1).id = randomUUID()
      },
      (record) => {
        record.attempts.at(-1).verdict.runner.reportPath = path.join(
          directory,
          result.id,
          'other/vitest.json'
        )
      },
      (record) => {
        record.attempts.at(-1).verdict.artifactDirectory += '/other'
      },
      (record) => {
        record.snapshot.sourceRoot = root
      },
      (record) => {
        record.snapshot.sourceRoot = path.join(
          directory,
          randomUUID(),
          'input-' + randomUUID(),
          'source'
        )
      }
    ]) {
      const changed = JSON.parse(original)

      mutate(changed)
      fs.writeFileSync(recordPath, JSON.stringify(changed))
      assert.throws(open, /candidate|source|path|identity|descriptor|baseline/i)
      fs.writeFileSync(recordPath, original)
    }

    const verdict = result.attempts.at(-1).verdict

    for (const entry of [
      verdict.runtimeSource.files[0],
      verdict.executionSource.files[0]
    ]) {
      const file = path.join(
        root,
        verdict.artifactDirectory,
        'source',
        entry.path
      )
      const bytes = fs.readFileSync(file)

      fs.chmodSync(file, 0o600)
      fs.writeFileSync(file, Buffer.concat([bytes, Buffer.from('tampered')]))
      assert.throws(open, /fingerprint/)
      fs.writeFileSync(file, bytes)
      fs.chmodSync(file, 0o444)
    }

    const restored = open()

    assert.equal(restored.get(result.id).verificationStatus, 'passed')
    await restored.close()
  }
)

test(
  'retained candidate cannot discard every source descriptor and bypass byte admission when runtime returns to baseline',
  { skip: process.platform !== 'darwin' },
  async () => {
    const { owner, request, directory, contract } = fixture({
      adapterFactory: () => {
        let turn = 0

        return {
          async next(observation) {
            turn++
            if (turn === 1 || turn === 3) {
              return { tool: 'read', path: sourceFile }
            }

            if (turn === 2) {
              return {
                tool: 'replace',
                path: sourceFile,
                digest: observation.digest,
                before: observation.content,
                after: '// formal reversible change\n' + observation.content
              }
            }

            if (turn === 4) {
              return {
                tool: 'replace',
                path: sourceFile,
                digest: observation.digest,
                before: '// formal reversible change\n',
                after: ''
              }
            }

            return { tool: 'finish' }
          }
        }
      }
    })
    const result = await owner.wait(owner.start(request, 'human'))

    assert.equal(result.verificationStatus, 'passed', result.error)
    const verdict = result.attempts.at(-1).verdict

    assert.equal(
      verdict.runtimeSource.digest,
      result.snapshot.runtimeSource.digest
    )
    assert.deepEqual(verdict.runtimeAuthority, result.snapshot.runtimeAuthority)
    assert.equal(verdict.evidence.passedCount, contract.cases.length)
    assert.equal(
      verdict.runner.identity.configurationDigest,
      verdict.executionSource.digest
    )
    await owner.close()
    const recordPath = path.join(directory, result.id, 'task.json')
    const record = JSON.parse(fs.readFileSync(recordPath, 'utf8'))

    for (const key of [
      'runtimeSource',
      'runtimeAuthority',
      'verificationSource',
      'executionSource'
    ]) {
      Reflect.deleteProperty(record.attempts.at(-1).verdict, key)
    }

    fs.writeFileSync(recordPath, JSON.stringify(record))
    const bootstrap = path.join(
      root,
      verdict.artifactDirectory,
      'source',
      verdict.executionSource.roles.bootstrap
    )

    fs.chmodSync(bootstrap, 0o600)
    fs.appendFileSync(bootstrap, '\n// formal post-proof tamper\n')
    assert.throws(
      () =>
        createTaskOwner(root, {
          directory,

          getBaseline: () => ({ contract, revision: 1 }),

          available: () => true
        }),
      /candidate|source|fingerprint|descriptor/i
    )
  }
)

test(
  'task format requires supported versions and upgrades legacy only after a new completed proof',
  { skip: process.platform !== 'darwin' },
  async () => {
    const { owner, request, directory, contract } = fixture()

    request.scenario = 'regression'
    const failed = await owner.wait(owner.start(request, 'human'))

    assert.equal(failed.verificationStatus, 'failed')
    assert.equal(failed.format, 2)
    await owner.close()
    const recordPath = path.join(directory, failed.id, 'task.json')
    const retained = JSON.parse(fs.readFileSync(recordPath, 'utf8'))

    const open = () =>
      createTaskOwner(root, {
        directory,

        getBaseline: () => ({ contract, revision: 1 }),

        available: () => true
      })

    for (const format of [undefined, null, 0, 3, '2']) {
      const changed = structuredClone(retained)

      if (format === undefined) {
        delete changed.format
      } else {
        changed.format = format
      }

      fs.writeFileSync(recordPath, JSON.stringify(changed))
      assert.throws(open, /persisted task/)
    }

    const legacy = { ...retained, format: 1 }

    fs.writeFileSync(recordPath, JSON.stringify(legacy))
    const reopened = open()

    assert.equal(reopened.get(failed.id).format, 1)
    assert.deepEqual(JSON.parse(fs.readFileSync(recordPath, 'utf8')), legacy)
    const passed = await reopened.wait(
      reopened.resume(failed.id, 'repair', 'human')
    )

    assert.equal(passed.verificationStatus, 'passed', passed.error)
    assert.equal(passed.format, 2)
    assert.deepEqual(passed.attempts[0], legacy.attempts[0])
    await reopened.close()
    const admitted = open()

    assert.equal(admitted.get(failed.id).format, 2)
    await admitted.close()
  }
)
