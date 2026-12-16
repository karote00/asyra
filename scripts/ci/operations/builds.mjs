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
          /^vite build(?: --config vite.config.ts)?$/.test(command) &&
          ['packages', 'apps'].includes(group)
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

export function buildDeclarations({
  files,
  read,
  workspaces = catalogForFiles(files, read),
  forbidden,
  links
}) {
  const projects = projectFiles(files, read, forbidden)
  const select = buildInputs(files, read, workspaces, forbidden, links)
  const result = []

  for (const ws of workspaces) {
    if (!ws.buildTask) {
      continue
    }

    const { dir } = ws
    const steps = buildSteps(ws)
    let producers = 0

    for (const { tool, args, config } of steps) {
      const file = config ? dir + '/' + config : null
      const project = file ? projects(file) : undefined
      const emits = !project || (project.emit && !args.includes('--noEmit'))

      if (emits) {
        producers++
      }

      const id = emits ? 'build:' + dir : 'typecheck:' + file
      const local = project
        ? project.roots.filter((f) => !emits || sourceFile(f))
        : undefined
      const { inputs, needs, external } = select(ws, tool, local)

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
            ...external
          ])
        ],
        inputs: [...inputs],
        needs: [...needs],
        outputs: emits ? [outDir] : [],
        ...(local ? { project: file, members: local } : {})
      })
      // Declarations never ship tests. Preserve their existing type obligations
      // as a separate project that does not produce downstream build bytes.
      if (emits && project && local.length !== project.roots.length) {
        const check = select(ws, tool, project.roots)

        result.push({
          id: 'typecheck:' + file,
          owner: dir,
          cwd: dir,
          events: delivery,
          runner: 'tsc',
          tool,
          args: [...args, '--noEmit'],
          tools: [...new Set(['typescript', ...check.external])],
          inputs: [...new Set([...check.inputs, ...project.configs])],
          needs: [...check.needs],
          project: file,
          members: project.roots
        })
      }
    }

    if (producers !== 1) {
      throw new Error('Expected one build producer - ' + dir)
    }
  }

  return result
}
