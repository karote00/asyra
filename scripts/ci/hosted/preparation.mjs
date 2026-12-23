import assert from 'node:assert/strict'

// Only independent, finite reads. Settle outstanding work before returning
// an error so no producer can keep writing after the caller cleans up.
export async function prepareBatch(keys, load, limit = 4) {
  assert.ok(Number.isSafeInteger(limit) && limit >= 1 && limit <= 4)
  const items = [...new Set(keys)]
  const results = new Map()
  let next = 0

  async function lane() {
    while (next < items.length) {
      const key = items[next++]

      try {
        const value = await load(key)

        results.set(key, () => value)
      } catch (error) {
        results.set(key, () => {
          throw error
        })
      }
    }
  }

  await Promise.all(Array.from({ length: Math.min(items.length, limit) }, lane))

  return results
}

export function producerRoutes(ids) {
  return [...new Set(ids)].flatMap((id) => {
    assert.ok(Number.isSafeInteger(id) && id > 0)
    const route = 'actions/runs/' + id

    return [route, route + '/artifacts?per_page=100&page=1']
  })
}

export function checkpointRoutes(run) {
  assert.ok(
    [run.id, run.run_attempt].every(
      (value) => Number.isSafeInteger(value) && value > 0
    )
  )
  const root = 'actions/runs/' + run.id

  return [
    root + '/attempts/' + run.run_attempt + '/jobs?per_page=100&page=1',
    root + '/artifacts?per_page=100&page=1'
  ]
}

// A prepared response is consumed once by the ordinary paginated reader.
// Current PR, branch, attempt and receipt finalization always bypass this.
export function readAhead(live, read) {
  const ready = new Map()

  return {
    async prime(routes) {
      const batch = await prepareBatch(
        routes.filter((route) => !ready.has(route)),
        live
      )

      for (const [route, value] of batch) {
        ready.set(route, value)
      }
    },

    api(route) {
      const value = ready.get(route)

      if (!value) {
        return read(route)
      }

      ready.delete(route)

      return value()
    }
  }
}
