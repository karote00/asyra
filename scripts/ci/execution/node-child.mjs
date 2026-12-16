import { prettierWorker } from './prettier-worker.mjs'
import { probesFor, guardProbe } from './node-probes.mjs'
import { run } from 'node:test'
import { fileURLToPath, URL } from 'node:url'
import {
  createRequire,
  registerHooks,
  syncBuiltinESMExports
} from 'node:module'
import { dirname, relative, resolve } from 'node:path'
import fs, { writeSync } from 'node:fs'
import child from 'node:child_process'
import { createHash } from 'node:crypto'
import workers from 'node:worker_threads'

const cwd = process.cwd()
const entry = process.argv[2]
const probe = probesFor(entry)

const local = (file) => {
  const abs = resolve(file)

  if (abs === process.env.TOOL_CASE_PROBE) {
    return 'node_modules/typescript/lib/typescript.js'
  }

  if (
    process.env.TOOL_ROOT &&
    (abs === process.env.TOOL_ROOT ||
      abs.startsWith(process.env.TOOL_ROOT + '/'))
  ) {
    return 'node_modules' + abs.slice(process.env.TOOL_ROOT.length)
  }

  return relative(cwd, abs)
}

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
  process.permission.has('worker') !==
    Boolean(process.env.TOOL_WORKER || probe?.[0].startsWith('deadline-')) ||
  process.permission.has('addon') !== Boolean(process.env.TOOL_ADDONS) ||
  process.permission.has('child') ||
  ['fs.read', 'fs.write'].some((name) => process.permission.has(name))
) {
  throw new Error('Missing restricted Node process')
}

emit('start', {
  pid: process.pid,
  entry,
  tools: process.env.TOOL_KEY,
  restriction: 'node-permission'
})

function track(kind, file) {
  if (typeof file === 'number') {
    return
  }

  const name = local(file instanceof URL ? fileURLToPath(file) : String(file))

  if (
    probe?.includes('node-version') &&
    kind === 'probe' &&
    resolve(String(file)) === process.execPath
  ) {
    return
  }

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

      function fail(error) {
        if (error?.code === 'ERR_ACCESS_DENIED' && !denied.has(error)) {
          denied.add(error)
          emit('denied', {
            permission: error.permission,
            method,
            resource: error.resource,
            trace: error.stack?.split('\n').slice(1, 12)
          })
        }

        throw error
      }

      try {
        const value = Reflect.apply(target, that, args)

        return api === fs.promises && value instanceof Promise
          ? value.catch(fail)
          : value
      } catch (error) {
        return fail(error)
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
  if (!probe) {
    observe(child, name, 'launch')
  }
}

if (probe) {
  guardProbe(emit, probe)
}

if (process.env.TOOL_ADDONS) {
  const addons = JSON.parse(process.env.TOOL_ADDONS)
  const dlopen = process.dlopen

  process.dlopen = function (module, filename, ...args) {
    const file = local(fs.realpathSync(filename))

    emit('addon', { file })
    if (
      !addons.some((prefix) => file.startsWith('node_modules/' + prefix)) ||
      !file.endsWith('.node')
    ) {
      throw new Error('Unregistered addon')
    }

    return dlopen.call(this, module, filename, ...args)
  }
}

if (process.env.TOOL_WORKER) {
  const { tool, count, program: hash } = JSON.parse(process.env.TOOL_WORKER)
  let started = 0

  workers.Worker = new Proxy(workers.Worker, {
    construct(target, args) {
      const [program, options] = args

      const formatter = tool === 'eslint-plugin-prettier'
      const valid = formatter
        ? prettierWorker(args, hash)
        : !(
            options?.eval !== true ||
            !local(options.workerData?.modulePath ?? '').startsWith(
              'node_modules/' + tool + '/'
            ) ||
            typeof program !== 'string' ||
            createHash('sha256').update(program).digest('hex') !== hash ||
            Object.keys(options).some(
              (k) => !['eval', 'transferList', 'workerData'].includes(k)
            )
          )

      if (started >= count || !valid) {
        emit('denied', { method: 'Worker' })
        throw new Error('Unexpected worker')
      }

      started++
      const worker = Reflect.construct(target, args)

      emit('thread', { tool, program: hash, threadId: worker.threadId })

      return worker
    }
  })
}

syncBuiltinESMExports()

// The compiler gets the same sparse snapshot as its caller. Keep automatic
// ancestor walks from borrowing the checkout's parent or a user's packages.
if (process.env.TOOL_COMPILER) {
  const { files, scratch, aliases } = JSON.parse(process.env.TOOL_COMPILER)

  delete process.env.TOOL_COMPILER
  const { sys } = createRequire(resolve(entry))('typescript')
  const leaves = new Set(files)
  const dirs = new Set([''])

  for (const file of files) {
    let parent = dirname(file)

    while (parent !== '.' && !dirs.has(parent)) {
      dirs.add(parent)
      parent = dirname(parent)
    }
  }

  for (const method of ['directoryExists', 'fileExists']) {
    const probe = sys[method]

    sys[method] = (name) => {
      const file = local(name)

      if (
        file === 'node_modules' ||
        file.startsWith('node_modules/') ||
        scratch.some((d) => file === d || file.startsWith(d + '/'))
      ) {
        return probe(name)
      }

      return (method === 'directoryExists' ? dirs : leaves).has(file)
    }
  }

  workers.setEnvironmentData(
    'workspace-exports',
    Object.fromEntries(
      Object.entries(aliases).map(([name, file]) => [name, [resolve(file)]])
    )
  )
  emit('compiler', { aliases })
}

const events = run({
  files: [entry],
  isolation: 'none',
  concurrency: 1,
  timeout: Infinity
})

let succeeded = false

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
    succeeded = data.success
    emit('summary', { success: data.success, counts: data.counts })
  }
}

emit('end', { pid: process.pid })
if (probe?.[0].startsWith('deadline-')) {
  process.send({ action: 'settle', success: succeeded })
}
