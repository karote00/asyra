import { it, expect } from 'vitest'
import { mkdir, mkdtemp, rm } from 'node:fs/promises'
import { resolve } from 'node:path'
import { createRoomService } from '../../../server/rooms'
import { createSession } from '../../init/session'
import { documentPublication } from '../../persistence/publication'
import type { SharedPublication } from '@asyra/factory'

it('durably orders concurrent retries, reloads after restart and rejects view mutations and invalid input', async () => {
  const root = resolve('.local/test-rooms')

  await mkdir(root, { recursive: true })
  const directory = await mkdtemp(`${root}/run-`)
  const records: SharedPublication[] = []
  const session = createSession({
    onPublication: (p) => {
      const value = documentPublication(p)

      if (value) {
        records.push(value)
      }
    }
  })

  try {
    await session.start(document.createElement('div'))
    const initial = { version: 1, core: await session.core.save() }
    const first = createRoomService(directory)
    const room = await first.create(initial)
    const id = session.commands.create('rectangle')

    session.commands.update([id], { fill: '#ff0000' })
    const [created, styled] = records

    expect(created).toBeDefined()
    const results = await Promise.all([
      first.publish(room.room, room.edit, 'a', created),
      first.publish(room.room, room.edit, 'a', created),
      first.publish(room.room, room.edit, 'b', styled)
    ])

    expect(results.map((r) => r.sequence)).toEqual([1, 1, 2])
    const restarted = createRoomService(directory)
    const loaded = await restarted.access(room.room, room.view)

    expect(loaded.writable).toBe(false)
    expect(loaded.room.events).toHaveLength(2)
    expect(await restarted.publish(room.room, room.edit, 'a', created)).toEqual(
      { sequence: 1 }
    )
    await expect(
      restarted.publish(room.room, room.view, 'viewer', styled)
    ).rejects.toThrow('read-only')
    await expect(
      restarted.publish(room.room, room.edit, 'a', {})
    ).rejects.toThrow()
    expect(
      (await restarted.access(room.room, room.edit)).room.events
    ).toHaveLength(2)
  } finally {
    await session.dispose()
    await rm(directory, { recursive: true, force: true })
  }
})
