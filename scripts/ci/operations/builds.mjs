import { siteInputs } from './site-inputs.mjs'
import { isDeepStrictEqual } from 'node:util'
import { catalogForFiles } from '../../workspace-catalog.mjs'
import { projectFiles } from './projects.mjs'
import { buildInputs, sourceFile } from './build-inputs.mjs'

const delivery = ['pr', 'local', 'main', 'weekly']

// Parse a deliberately small language. Never hand the workspace script to a shell.
export function buildSteps({ dir, group, buildTask, scripts }) {
  const active = new Set()
  const steps = new Map()

  function visit(task, origin) {
    if (
      active.has(task) ||
      !Object.hasOwn(scripts, task) ||
      ['pre', 'post'].some((p) => Object.hasOwn(scripts, p + task))
    ) {
      throw new Error('Invalid build task - ' + dir + ' - ' + task)
    }

    active.add(task)
    for (const command of scripts[task].split(' && ')) {
      const alias = /^yarn ([a-z][\w:-]*)$/.exec(command)

      if (alias) {
        visit(alias[1], origin)
        continue
      }

      const [tool, ...args] = command.split(' ')

      if (
        !/^tsc(?: -p tsconfig(?:\.[a-z-]+)?\.json)?(?: --noEmit)?$/.test(
          command
        ) &&
        !(
          /^vite build(?: --config vite(?:\.build)?\.config\.ts)?$/.test(
            command
          ) && ['packages', 'apps', 'experiments'].includes(group)
        ) &&
        !(command === 'node build.mjs' && group === 'sdk') &&
        !(command === 'next build' && group === 'apps')
      ) {
        throw new Error('Unsupported build command - ' + dir + ' - ' + command)
      }

      if (origin === 'typecheck' && tool !== 'tsc') {
        throw new Error('Invalid typecheck - ' + dir)
      }

      const project = args[0] === '-p' ? args[1] : 'tsconfig.json'
      const config = tool === 'tsc' ? project : null

      if (config && !args.includes('-p')) {
        args.unshift('-p', config)
      }

      const key = config ?? 'bundle'
      const previous = steps.get(key)

      if (previous) {
        if (
          previous.origin === origin ||
          !config ||
          !previous.args.includes('--noEmit') ||
          !args.includes('--noEmit')
        ) {
          throw new Error('Repeated build step - ' + dir + ' - ' + command)
        }

        continue
      }

      steps.set(key, { tool, args, config, origin })
    }

    active.delete(task)
  }

  if (buildTask) {
    visit(buildTask, 'build')
  }

  if (scripts.typecheck) {
    visit('typecheck', 'typecheck')
  }

  return [...steps.values()]
}

function testProject(ws, project, projects, inputs, tests) {
  const script = ws.scripts['test:types']

  if (!script) {
    return
  }

  const file = /^tsc -p (tsconfig\.[a-z-]+\.json)$/.exec(script)?.[1]

  if (!file) {
    throw new Error('Unrecognized test type project - ' + ws.dir)
  }

  const check = projects(ws.dir + '/' + file)

  if (
    check.emit ||
    !isDeepStrictEqual(project.options, check.options) ||
    check.roots.some((file) => !tests.includes(file))
  ) {
    throw new Error('Distinct test type project - ' + file)
  }

  for (const config of check.configs) {
    inputs.add(config)
  }
}

export function buildDeclarations({
  files,
  read,
  workspaces = catalogForFiles(files, read),
  forbidden,
  links,
  bindings,
  providers,
  prefetch
}) {
  const projects = projectFiles(files, read, forbidden)
  const select = buildInputs(files, read, workspaces, forbidden, links, {
    bindings,
    providers,
    prefetch
  })
  const result = []
  const file = 'scripts/ci/test-cadence.json'
  const servers = files.includes(file)
    ? (JSON.parse(read(file)).serverBundles ?? {})
    : {}

  if (typeof servers !== 'object' || Array.isArray(servers)) {
    throw Error('Invalid server bundle owner registry')
  }

  for (const [owner, names] of Object.entries(servers)) {
    if (
      !workspaces.some((ws) => ws.dir === owner && ws.buildTask) ||
      !Array.isArray(names) ||
      !names.length ||
      names.length !== new Set(names).size ||
      names.some((name) => typeof name !== 'string')
    ) {
      throw Error('Invalid server bundle owner - ' + owner)
    }
  }

  for (const ws of workspaces) {
    if (!ws.buildTask) {
      continue
    }

    const { dir } = ws
    const steps = buildSteps(ws)

    for (const server of servers[dir] ?? []) {
      const task = 'build:' + server
      const config = 'tsconfig.' + server + '.json'
      const bundle = 'vite.' + server + '.config.ts'
      const expected = 'tsc -p ' + config + ' && vite build --config ' + bundle

      if (
        !/^[a-z][a-z0-9-]+$/.test(server) ||
        ws.scripts[task] !== expected ||
        ['pre', 'post'].some((p) => Object.hasOwn(ws.scripts, p + task))
      ) {
        throw Error('Unexpected server command - ' + task)
      }

      steps.push({ tool: 'tsc', args: ['-p', config], config })
      const output = dir + '/dist/' + server
      const args = ['build', '--config', bundle]
      const sources = [dir + '/' + server + '.ts', dir + '/' + bundle]
      const scope = select(ws, 'vite', sources, undefined, args)

      result.push({
        id: 'build:' + output,
        owner: dir,
        cwd: dir,
        events: delivery,
        runner: 'build',
        tool: 'vite',
        args,
        server,
        inputs: [...scope.inputs],
        ...(scope.importedManifests.length
          ? { importedManifests: scope.importedManifests }
          : {}),
        needs: [...scope.needs],
        tools: [...new Set(['vite', ...scope.external])],
        outputs: [output + '/' + server + '.js']
      })
    }

    let producers = 0
    let libraryProject
    let site

    for (const { tool, args, config } of steps) {
      const file = config ? dir + '/' + config : null
      const project = file ? projects(file) : undefined
      const emits = !project || (project.emit && !args.includes('--noEmit'))

      if (emits) {
        producers++
      }

      const id = emits ? 'build:' + dir : 'typecheck:' + file
      const additional = site && file === dir + '/tsconfig.json'
      let local

      if (project) {
        local = additional
          ? project.roots.filter((f) => !site.roots.includes(f))
          : project.roots.filter((f) => !emits || sourceFile(f))
      }

      const { inputs, needs, external, editor, importedManifests } = select(
        ws,
        tool,
        local,
        project,
        args
      )

      if (tool === 'next') {
        site = siteInputs({
          dir,
          inputs,
          external,
          read,
          project: projects(dir + '/tsconfig.json')
        })
      }

      let declarations

      if (tool === 'vite' && external.has('vite-plugin-dts')) {
        external.add('typescript')
        const library = projects(dir + '/tsconfig.json')

        libraryProject = library
        if (
          !library.options.declaration ||
          library.outDir !== dir + '/dist' ||
          library.roots.some((member) => !inputs.has(member))
        ) {
          throw new Error('Unresolved library declaration roots - ' + dir)
        }

        for (const setting of library.configs) {
          inputs.add(setting)
        }

        declarations = library
          .outputs(library.roots)
          .filter((file) => file.endsWith('.d.ts'))
          .map((file) => file.slice(library.outDir.length + 1))
        if (!declarations.length) {
          throw new Error('Empty library declarations - ' + dir)
        }
      }

      for (const config of project?.configs ?? []) {
        inputs.add(config)
      }

      const outDir = project?.outDir ?? dir + '/dist'

      if (emits && outDir !== dir + '/dist') {
        throw new Error('Unregistered build output - ' + id + ' - ' + outDir)
      }

      result.push({
        id,
        owner: dir,
        cwd: dir,
        events: delivery,
        runner: emits ? 'build' : 'tsc',
        tool,
        args,
        tools: [
          ...new Set([
            { tsc: 'typescript', node: 'vite' }[tool] ?? tool,
            ...external,
            ...(project?.typeProviders ?? [])
          ])
        ],
        inputs: [...inputs],
        needs: [...needs],
        outputs: emits ? [outDir] : [],
        ...(importedManifests.length ? { importedManifests } : {}),
        ...(additional ? { testRoots: true } : {}),
        ...(tool === 'next' ? { site } : {}),
        ...(editor ? { editor } : {}),
        ...(declarations ? { declarations } : {}),
        ...(emits && project
          ? {
              writes: project.outputs(local).map((name) => {
                if (!name.startsWith(outDir + '/')) {
                  throw new Error('Invalid declaration output - ' + name)
                }

                return name.slice(outDir.length + 1)
              })
            }
          : {}),
        ...(libraryProject &&
        !emits &&
        isDeepStrictEqual(libraryProject.options, project.options) &&
        local.every(
          (root) =>
            root.endsWith('.d.ts') || !libraryProject.roots.includes(root)
        )
          ? { testRoots: true }
          : {}),
        ...(local ? { project: file, members: local } : {})
      })
      // Declarations never ship tests. Preserve their existing type obligations
      // as a separate project that does not produce downstream build bytes.
      if (emits && project && local.length !== project.roots.length) {
        const tests = project.roots.filter((file) => !sourceFile(file))
        const ambient = local.filter((f) => f.endsWith('.d.ts'))
        const check = select(ws, tool, [...tests, ...ambient], project)

        testProject(ws, project, projects, check.inputs, tests)

        result.push({
          id: 'typecheck:' + file,
          owner: dir,
          cwd: dir,
          events: delivery,
          runner: 'tsc',
          tool,
          args: [...args, '--noEmit'],
          tools: [
            ...new Set([
              'typescript',
              ...check.external,
              ...project.typeProviders
            ])
          ],
          inputs: [...new Set([...check.inputs, ...project.configs])],
          needs: [...check.needs],
          project: file,
          members: tests,
          testRoots: true
        })
      }
    }

    if (ws.sourceExports?.length) {
      const verified = new Set(
        result
          .filter((row) => row.owner === dir)
          .flatMap((row) => row.members ?? [])
      )

      if (
        producers ||
        ws.sourceExports.some((entry) => !verified.has(dir + '/' + entry))
      ) {
        throw new Error('Unchecked source export - ' + dir)
      }
    } else if (producers !== 1) {
      throw new Error('Expected one build producer - ' + dir)
    }
  }

  return result
}
