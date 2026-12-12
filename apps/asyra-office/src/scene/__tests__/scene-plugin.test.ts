// @vitest-environment node
import { expect, it, vi } from 'vitest'
import { scenePlugin } from '../../../server/scene-plugin'

const { compile, close } = vi.hoisted(() => ({
  compile: vi.fn(),
  close: vi.fn()
}))

vi.mock('vite', () => ({
  createServer: async () => ({
    ssrLoadModule: async () => ({ prepareScene: compile }),

    environments: {
      ssr: { moduleGraph: { fileToModulesMap: new Map([['/scene.ts', {}]]) } }
    },
    close
  })
}))

it('invalidates synchronously on source edits and rebuilds once for concurrent pages', async () => {
  compile.mockImplementation(() => ({
    bytes: new Uint8Array([compile.mock.calls.length]),
    labels: [{ text: '</script>' }]
  }))
  const plugin = scenePlugin()
  const publish = vi.fn()
  const add = vi.fn()
  const server = {
    ws: { send: publish },
    watcher: { add },
    middlewares: { use: vi.fn() }
  }
  const context = { addWatchFile: add }

  const hook = (key: keyof typeof plugin, ...args: unknown[]) => {
    const fn = plugin[key]

    if (typeof fn !== 'function') {
      throw new Error('Missing hook ' + key)
    }

    return Reflect.apply(fn, context, args)
  }

  hook('configResolved', { root: '/office', command: 'serve' })
  hook('configureServer', server)
  await hook('buildStart')
  const first = await hook('transformIndexHtml', '', { path: '/' })

  expect(JSON.stringify(first)).not.toContain('</script>')
  expect(await hook('transformIndexHtml', '', { path: '/' })).toEqual(first)
  expect(compile).toHaveBeenCalledOnce()
  await hook('handleHotUpdate', { file: '/unrelated.ts', server })
  expect(publish).not.toHaveBeenCalled()

  // An async Vite HMR hook can outlive the server that is being restarted.
  expect(hook('handleHotUpdate', { file: '/scene.ts', server })).toEqual([])
  expect(hook('handleHotUpdate', { file: '/scene.ts', server })).toEqual([])
  expect(compile).toHaveBeenCalledOnce()
  const [a, b] = await Promise.all([
    hook('transformIndexHtml'),
    hook('transformIndexHtml')
  ])

  expect(a).toEqual(b)
  expect(a).not.toEqual(first)
  expect(compile).toHaveBeenCalledTimes(2)
  expect(close).toHaveBeenCalledTimes(2)
})
