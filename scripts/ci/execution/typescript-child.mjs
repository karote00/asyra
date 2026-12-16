import fs from 'node:fs'
import path from 'node:path'
import assert from 'node:assert/strict'
import { createRequire } from 'node:module'

assert.ok(
  process.permission &&
    !['fs.read', 'fs.write', 'worker', 'child', 'addon'].some((n) =>
      process.permission.has(n)
    )
)
const op = JSON.parse(fs.readFileSync(0, 'utf8'))
const ts = createRequire(path.resolve('package.json'))('typescript')
const root = process.cwd()

const relative = (file) => path.relative(root, file)

const local = (file) => {
  const rel = relative(file)

  return (
    (rel !== '..' && !rel.startsWith('../')) ||
    file === process.env.TOOL_ROOT ||
    file.startsWith(process.env.TOOL_ROOT + '/')
  )
}

const emit = op.runner === 'build'

function diagnostics(errors) {
  if (errors.length) {
    throw new Error(
      ts.formatDiagnostics(errors.slice(0, 10), {
        getCurrentDirectory: () => root,

        getCanonicalFileName: (f) => f,

        getNewLine: () => '\n'
      })
    )
  }
}

const sys = {
  ...ts.sys,
  useCaseSensitiveFileNames: true,

  onUnRecoverableConfigFileDiagnostic: (e) => diagnostics([e])
}

for (const key of [
  'directoryExists',
  'fileExists',
  'readFile',
  'getDirectories',
  'readDirectory'
]) {
  let ignore = key.endsWith('Exists') ? false : []

  if (key === 'readFile') {
    ignore = undefined
  }

  sys[key] = (file, ...args) =>
    local(file) ? ts.sys[key](file, ...args) : ignore
}

let options, roots

if (op.project) {
  const result = ts.getParsedCommandLineOfConfigFile(
    path.resolve(op.project),
    {},
    sys
  )

  diagnostics(result.errors)
  options = result.options
  roots = op.members
  const detected = new Set(result.fileNames.map(relative))

  for (const file of roots) {
    assert.ok(detected.has(file), 'Excluded TypeScript root - ' + file)
  }

  if (!op.testRoots) {
    assert.deepEqual(detected, new Set(roots))
  }
} else {
  const parsed = ts.parseCommandLine(op.args)

  diagnostics(parsed.errors)
  options = parsed.options
  roots = parsed.fileNames.map((f) => path.join(op.owner, f))
  assert.deepEqual(roots, op.roots)
}

assert.ok(roots.length)
if (emit) {
  assert.ok(!options.noEmit && relative(options.outDir) === op.outputs[0])
} else {
  options.noEmit = true
}

const host = ts.createCompilerHost(options, true)

for (const key of [
  'directoryExists',
  'fileExists',
  'readFile',
  'getDirectories',
  'readDirectory'
]) {
  host[key] = sys[key]
}

const files = new Set()
const read = host.getSourceFile

host.getSourceFile = (file, ...args) => {
  if (!local(file)) {
    return
  }

  const source = read(file, ...args)

  if (
    source &&
    !file.startsWith(process.env.TOOL_ROOT + '/') &&
    !relative(file).startsWith('node_modules/')
  ) {
    files.add(relative(file))
  }

  return source
}

const program = ts.createProgram({
  rootNames: roots.map((f) => path.resolve(f)),
  options,
  host
})

diagnostics(program.getOptionsDiagnostics())
diagnostics(program.getGlobalDiagnostics())
diagnostics(program.getSyntacticDiagnostics())
if (op.testRoots) {
  for (const file of roots) {
    diagnostics(
      program.getSemanticDiagnostics(program.getSourceFile(path.resolve(file)))
    )
  }
} else {
  diagnostics(program.getSemanticDiagnostics())
}

const output = new Set()

if (emit) {
  const result = program.emit(undefined, (file, content, bom) => {
    const name = path.relative(options.outDir, file)

    assert.ok(
      name &&
        !name.startsWith('..') &&
        !output.has(name) &&
        !name.includes('/__tests__/')
    )
    const target = path.join(process.env.OUTPUT, name)

    fs.mkdirSync(path.dirname(target), { recursive: true })
    fs.writeFileSync(target, (bom ? '\ufeff' : '') + content, {
      flag: 'wx',
      mode: 0o444
    })
    output.add(name)
  })

  diagnostics(result.diagnostics)
  assert.ok(!result.emitSkipped && output.size)
}

fs.writeFileSync(
  3,
  JSON.stringify({
    pid: process.pid,
    roots: [...roots].sort(),
    files: [...files].sort(),
    tools: [process.env.TOOL_KEY],
    programs: 1,
    errors: 0,
    writes: [...output].sort()
  })
)
