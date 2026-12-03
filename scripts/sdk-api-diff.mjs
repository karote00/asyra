import { readFileSync } from 'node:fs'
import path from 'node:path'
import process from 'node:process'
import { pathToFileURL } from 'node:url'
import ts from 'typescript'

// Compare declarations reached through package exports. Include transitive
// changes separately so a stable type alias cannot conceal a changed model.
export function publicSurface(directory) {
  const root = path.resolve(directory)
  const manifest = JSON.parse(
    readFileSync(path.join(root, 'package.json'), 'utf8')
  )
  const entries = Object.entries(manifest.exports).filter(
    ([, target]) => target.types
  )

  if (!entries.length) {
    throw Error('No typed SDK exports in ' + root)
  }

  const files = entries.map(([, target]) => path.resolve(root, target.types))
  const program = ts.createProgram(files, {
    module: ts.ModuleKind.ESNext,
    moduleResolution: ts.ModuleResolutionKind.Bundler,
    types: [],
    skipLibCheck: true
  })
  const checker = program.getTypeChecker()
  const printer = ts.createPrinter({ removeComments: true })
  const surface = new Map()

  entries.forEach(([name, target], index) => {
    const file = program.getSourceFile(files[index])
    const module = file && checker.getSymbolAtLocation(file)

    if (!module) {
      throw Error('Missing declaration ' + files[index])
    }

    surface.set(name, JSON.stringify(target))
    for (const symbol of checker.getExportsOfModule(module)) {
      const resolved =
        symbol.flags & ts.SymbolFlags.Alias
          ? checker.getAliasedSymbol(symbol)
          : symbol
      const declarations = resolved.getDeclarations()

      if (!declarations?.length) {
        throw Error('Unresolved export ' + name + ' ' + symbol.name)
      }

      surface.set(
        name + ' ' + symbol.name,
        declarations
          .map((node) =>
            printer.printNode(
              ts.EmitHint.Unspecified,
              node,
              node.getSourceFile()
            )
          )
          .join('\n')
      )
    }
  })
  for (const file of program.getSourceFiles()) {
    const relative = path.relative(root, file.fileName)

    if (relative.startsWith('dist' + path.sep)) {
      surface.set(relative, printer.printFile(file))
    }
  }

  return surface
}

export function compareSurface(before, after) {
  const keys = [...new Set([...before.keys(), ...after.keys()])].sort()

  return keys
    .filter((key) => before.get(key) !== after.get(key))
    .map((key) => {
      if (!before.has(key)) {
        return { key, change: 'added' }
      }

      return { key, change: after.has(key) ? 'changed' : 'removed' }
    })
}

if (
  process.argv[1] &&
  pathToFileURL(process.argv[1]).href === import.meta.url
) {
  const [, , baseline, candidate] = process.argv

  if (!baseline || !candidate) {
    throw Error('Pass two built SDK directories')
  }

  const changes = compareSurface(
    publicSurface(baseline),
    publicSurface(candidate)
  )

  process.stdout.write(JSON.stringify(changes, null, 2) + '\n')
  if (changes.length) {
    process.exitCode = 1
  }
}
