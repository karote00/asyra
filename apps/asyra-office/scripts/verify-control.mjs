import console from 'node:console'
import assert from 'node:assert/strict'
import { resolve } from 'node:path'
import process from 'node:process'
import { setTimeout as delay } from 'node:timers/promises'
import { connect, SourceRejection } from '../server/connection.ts'
import { openLab } from './control-lab.mjs'

// Opt in locally. Only this script's disposable app-server can receive a write.
const lab = await openLab(resolve(process.argv[2]))
let client

try {
  client = await connect(lab.port, () => undefined)
  const { data: ids } = await client.request('thread/loaded/list', {})

  assert.equal(ids.length, 2)

  const read = async (threadId) =>
    (
      await client.request('thread/turns/list', {
        threadId,
        limit: 4,
        sortDirection: 'desc',
        itemsView: 'summary'
      })
    ).data[0]

  const [a, b] = await Promise.all(ids.map(read))

  assert.equal(a.status, 'inProgress')
  assert.equal(b.status, 'inProgress')

  const interrupt = (turnId) =>
    client.request('turn/interrupt', { threadId: ids[0], turnId })

  await assert.rejects(interrupt(b.id), SourceRejection)
  assert.equal((await read(ids[0])).status, 'inProgress')
  await interrupt(a.id)
  client.close()
  client = await connect(lab.port, () => undefined)
  let result = await read(ids[0])
  const until = Date.now() + 8000

  while (result.status === 'inProgress' && Date.now() < until) {
    await delay(50)
    result = await read(ids[0])
  }

  assert.equal(result.id, a.id)
  assert.equal(result.status, 'interrupted')
  const sibling = await read(ids[1])

  assert.equal(sibling.id, b.id)
  assert.equal(sibling.status, 'inProgress')
  assert.equal(lab.requests, 2)
  console.log(
    'Verified refusal, selected interruption, independent readback and sibling isolation.'
  )
} finally {
  client?.close()
  await lab.dispose()
}
