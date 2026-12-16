import { run } from 'node:test'
import { fileURLToPath, URL } from 'node:url'
import { registerHooks, syncBuiltinESMExports } from 'node:module'
import { relative, resolve } from 'node:path'
import fs, { writeSync } from 'node:fs'
import child from 'node:child_process'

const entry = process.argv[2]

const local = (file) => relative(process.cwd(), resolve(file))

const output = writeSync
const seen = new Set()
const denied = new WeakSet()

function emit(type, data) {
  const line = JSON.stringify({ type, ...data }) + '\n'
  const bytes = Buffer.from(line)
  let offset = 0

  while (offset < bytes.length) {
    offset += output(3, bytes, offset, bytes.length - offset)
  }
}

if (
  !process.permission ||
  ['child', 'worker', 'fs.read', 'fs.write', 'addons'].some((name) =>
    process.permission.has(name)
  )
) {
  throw new Error('Missing restricted Node process')
}

emit('start', { pid: process.pid, entry, restriction: 'node-permission' })

function track(kind, file) {
  if (typeof file === 'number') {
    return
  }

  const name = local(file instanceof URL ? fileURLToPath(file) : String(file))
  const token = kind + ' ' + name

  if (!seen.has(token)) {
    seen.add(token)
    emit('access', { kind, file: name })
  }
}

registerHooks({
  load(url, context, next) {
    if (url.startsWith('file:')) {
      track('module', fileURLToPath(url))
    } else if (!url.startsWith('node:')) {
      emit('virtual', { protocol: url.split(':', 1)[0] })
    }

    return next(url, context)
  }
})

function observe(api, method, kind) {
  const original = api[method]

  if (!original) {
    return
  }

  api[method] = new Proxy(original, {
    apply(target, that, args) {
      if (kind === 'launch') {
        emit('launch', { method })
      } else {
        track(kind, args[0])
      }

      try {
        return Reflect.apply(target, that, args)
      } catch (error) {
        if (error.code === 'ERR_ACCESS_DENIED' && !denied.has(error)) {
          denied.add(error)
          emit('denied', { permission: error.permission, method })
        }

        throw error
      }
    }
  })
}

for (const [kind, methods] of Object.entries({
  read: ['open', 'readFile', 'createReadStream', 'readlink', 'copyFile'],
  listing: ['readdir', 'opendir'],
  probe: ['access', 'stat', 'lstat', 'cp', 'exists', 'realpath'],
  write: [
    'writeFile',
    'appendFile',
    'mkdir',
    'rename',
    'unlink',
    'rm',
    'symlink',
    'link',
    'chmod',
    'createWriteStream'
  ]
})) {
  for (const name of methods) {
    observe(fs, name, kind)
    observe(fs, name + 'Sync', kind)
    observe(fs.promises, name, kind)
  }
}

for (const name of [
  'exec',
  'execSync',
  'execFile',
  'execFileSync',
  'spawn',
  'spawnSync',
  'fork'
]) {
  observe(child, name, 'launch')
}

syncBuiltinESMExports()
const events = run({
  files: [entry],
  isolation: 'none',
  concurrency: 1,
  timeout: Infinity
})

for await (const { type, data } of events) {
  if (['test:enqueue', 'test:pass', 'test:fail'].includes(type)) {
    const { name, testId, line, column, skip, todo } = data
    const category = data.details?.type ?? data.type

    emit(type, {
      file: data.file && local(data.file),
      name,
      testId,
      line,
      column,
      category,
      skip: Boolean(skip),
      todo: Boolean(todo)
    })
    if (data.details?.error) {
      console.error(data.details.error)
    }
  } else if (type === 'test:summary') {
    emit('summary', { success: data.success, counts: data.counts })
  }
}

emit('end', { pid: process.pid })
