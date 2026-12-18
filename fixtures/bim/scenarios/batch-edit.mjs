import assert from 'node:assert/strict'

export async function batchEdit(page) {
  const result = await page.evaluate(async () => {
    const { a, id } = globalThis
    const top = a
      .componentFields('column')
      .find((field) => field.name === 'top')
    const original = a.getMember(id)
    const [first, second] = a.addMembers([
      { ...original, name: 'West', position: [-2, 1, 0] },
      { ...original, name: 'East', position: [2, 1, 0] }
    ])

    const positions = () =>
      [first, second].map((key) => a.getMember(key).position[0])

    const revision = a.read('revision')

    a.updateMembers([
      { id: first, values: { x: -5 } },
      { id: second, values: { x: 5 } }
    ])
    const updated = positions()
    const commits = a.read('revision') - revision

    await a.undo()
    const undone = positions()

    await a.redo()
    const redone = positions()

    a.select([first])
    const [copy] = a.duplicate()

    a.updateMetadata(copy, { name: 'Extension', lock: true })
    const { name, lock } = a.getElement(copy)

    a.view('top')
    a.fit([first, second])
    a.updateMetadata(copy, { lock: false })
    a.remove([first, second, copy])
    a.fit()
    await a.retrySaving()
    await a.reopen()

    return {
      defaultTop: top.value,
      updated,
      commits,
      undone,
      redone,
      name,
      lock,
      remaining: a.getIds(),
      id
    }
  })
  const { id, remaining, ...operations } = result

  assert.deepEqual(remaining, [id])
  assert.deepEqual(operations, {
    defaultTop: 3,
    updated: [-5, 5],
    commits: 1,
    undone: [-2, 2],
    redone: [-5, 5],
    name: 'Extension',
    lock: true
  })
}
