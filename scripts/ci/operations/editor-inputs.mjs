// The packager reads its own manifest. The editor type generator only
// opens registry sources already bound to the selected App below.
export function editorRead(file, expression, dir) {
  if (
    file === 'scripts/sdk-editor-package.mjs' &&
    expression === "path.join(root, 'package.json')"
  ) {
    return [dir + '/package.json']
  }

  if (
    file === dir + '/build-inputs/sdk-types.mjs' &&
    expression === "path.join(app, 'src', folder, registry + '.ts')"
  ) {
    return []
  }
}

// Follow the App selected by the SDK workspace dependency. Bind generated
// declarations and runtime exports independently of the compiler report.
export function editorInputs({
  ws,
  byName,
  inputs,
  include,
  external,
  read,
  parse
}) {
  const { dir } = ws
  const owners = ws.dependencies.filter(
    (name) => byName.get(name).group === 'apps'
  )

  if (owners.length !== 1) {
    throw new Error('Expected one editor provider - ' + dir)
  }

  const [name] = owners
  const dependency = byName.get(name)

  inputs.add(dependency.dir + '/package.json')
  inputs.add(dependency.dir + '/tsconfig.json')

  const definition = read(dir + '/app.definition.mjs')
  const filename = /filename:\s*['"]([\w-]+\.d\.ts)['"]/.exec(definition)?.[1]
  const entry = /entry:\s*['"]([\w-]+\.ts)['"]/.exec(definition)?.[1]
  const targets = new Set()

  function exportsOf(node) {
    if (typeof node === 'string') {
      if (!node.startsWith('./dist/')) {
        throw new Error('Unknown editor export - ' + node)
      }

      targets.add(node.slice(7))
    } else {
      for (const value of Object.values(node)) {
        exportsOf(value)
      }
    }
  }

  exportsOf(JSON.parse(read(dir + '/package.json')).exports)
  if (!entry || !filename || !targets.size) {
    throw new Error('Unresolved editor outputs - ' + dir)
  }

  const settings = JSON.parse(read(dependency.dir + '/tsconfig.json'))

  for (const name of settings.compilerOptions.types ?? []) {
    if (name !== 'vite/client') {
      external.add('@types/' + name)
    }
  }

  const editor = {
    dir: dependency.dir,
    name,
    filename,
    entry: dir + '/build-inputs/' + entry,
    exports: [...targets].sort(),
    types: []
  }

  for (const match of definition.matchAll(
    /(?:ambientTypes|files):\s*\[([^\]]*)\]/g
  )) {
    for (const [, entry] of match[1].matchAll(/['"]([^'"]+)['"]/g)) {
      if (match[0].startsWith('files:')) {
        editor.types.push(dependency.dir + '/src/' + entry)
      }

      include(
        dependency.dir +
          '/' +
          (entry.startsWith('src/') ? entry : 'src/' + entry),
        dir
      )
    }
  }

  const entries = new Set([
    'generated/api.js',
    'workspace-assets.js',
    'workspace-host.js',
    editor.filename.replace(/\.d\.ts$/, '.js')
  ])
  const helper = dir + '/build-inputs/sdk-types.mjs'
  const source = read(helper)

  for (const filename of parse(helper).declarationWrites) {
    entries.add(filename.replace(/\.d\.ts$/, '.js'))
  }

  for (const [, folder, registry] of source.matchAll(
    /\['([\w-]+)',\s*'([\w-]+-registry)'\]/g
  )) {
    entries.add(registry + '.js')
    include(dependency.dir + '/src/' + folder + '/' + registry + '.ts', dir)
  }

  editor.virtual = [...entries].sort()

  return editor
}
