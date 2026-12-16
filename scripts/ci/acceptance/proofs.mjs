import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { randomUUID } from 'node:crypto'
import { digest } from '../planning/identity.mjs'

// Local integrity and supersession only. A local writer is not an independent
// hosted attestation authority. A pending attempt always blocks older results.
export function proofStore(folder) {
  const location = (name) => path.join(folder, name)

  const current = (name) => {
    assert.ok(['routing', 'delivery'].includes(name))
    const id = fs.readFileSync(location(name), 'utf8')

    assert.match(id, /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/)

    return id
  }

  function read(name, candidate) {
    const id = current(name)
    const { data, hash } = JSON.parse(
      fs.readFileSync(location(id + '.json'), 'utf8')
    )

    assert.equal(
      hash,
      digest({ version: 1, name, id, candidate, data }),
      'Stale or altered ' + name + ' evidence'
    )
    assert.equal(current(name), id)

    return { id, hash, data }
  }

  function begin(name, candidate) {
    assert.ok(['routing', 'delivery'].includes(name))
    fs.mkdirSync(folder, { recursive: true, mode: 0o700 })
    assert.equal(fs.realpathSync(folder), path.resolve(folder))
    const id = randomUUID()
    const options = { flag: 'wx', mode: 0o600 }
    const next = location(id + '.pending')

    fs.writeFileSync(next, id, options)
    fs.renameSync(next, location(name))

    return (data) => {
      assert.equal(current(name), id, 'Superseded ' + name + ' attempt')
      const hash = digest({ version: 1, name, id, candidate, data })

      fs.writeFileSync(
        location(id + '.json'),
        JSON.stringify({ hash, data }),
        options
      )
      assert.equal(current(name), id, 'Superseded ' + name + ' attempt')

      return { id, hash, data }
    }
  }

  return { read, begin }
}
