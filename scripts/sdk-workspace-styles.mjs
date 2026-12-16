import path from 'node:path'

// An embedded workspace has a smaller source set than the standalone App.
// Use the entry compiler's actual program, even in a full developer checkout.
export function workspaceStyleSources(root, files) {
  const prefix = path.resolve(root, 'src') + path.sep
  const names = new Set()

  for (const file of files) {
    if (
      !file.startsWith(prefix) ||
      !/\.[jt]sx?$/.test(file) ||
      file.endsWith('.d.ts')
    ) {
      continue
    }

    const local = file.slice(prefix.length).split(path.sep).join('/')

    if (
      !/^[\w./-]+$/.test(local) ||
      path.resolve(file) !== file ||
      /(?:^|\/)(?:__tests__|e2e)\/|\.(?:test|spec)\./.test(local)
    ) {
      throw new Error('Invalid workspace style source - ' + local)
    }

    names.add(file)
  }

  if (!names.size) {
    throw new Error('No editor style sources')
  }

  return {
    name: 'editor-style-sources',
    enforce: 'pre',

    transform(code, id) {
      const css = id.split('?')[0]

      if (!css.startsWith(prefix) || !css.endsWith('.css')) {
        return null
      }

      const directive = /@import\s+(['"])tailwindcss\1\s*;/

      if (!directive.test(code)) {
        return null
      }

      const rules = [...names].sort().map((file) => {
        const target = path
          .relative(path.dirname(css), file)
          .split(path.sep)
          .join('/')

        return (
          '@source ' +
          JSON.stringify(target.startsWith('.') ? target : './' + target) +
          ';'
        )
      })

      return code.replace(
        directive,
        ["@import 'tailwindcss' source(none);", ...rules].join('\n')
      )
    }
  }
}
