import assert from 'node:assert/strict'

export async function lifecycle(page) {
  const results = await page.evaluate(async () => {
    const { createBim, target } = globalThis
    const controller = new globalThis.AbortController()
    const pending = createBim(target, { signal: controller.signal })

    controller.abort()

    const rejected = async (task) => {
      try {
        await task

        return false
      } catch {
        return true
      }
    }

    const aborted = await rejected(pending)
    const failed = await rejected(
      createBim(target, { document: 'not a model' })
    )
    const blank = await rejected(createBim(target, { storageKey: ' ' }))
    const editor = await createBim(target, { hideUI: true })
    const saved = globalThis.localStorage.length
    const id = await editor.createComponent('wall')
    const serialized = await editor.save()
    const temporary = globalThis.localStorage.length === saved

    await editor.destroy()
    const stale = await rejected(Promise.resolve().then(() => editor.getTool()))
    const reopened = await createBim(target, { document: serialized })
    const role = reopened.getMember(id)?.role

    await reopened.destroy()

    return { aborted, failed, blank, temporary, stale, role }
  })

  assert.deepEqual(results, {
    aborted: true,
    failed: true,
    blank: true,
    temporary: true,
    stale: true,
    role: 'wall'
  })
}
