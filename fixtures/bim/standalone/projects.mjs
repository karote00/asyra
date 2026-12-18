import { execFileSync } from 'node:child_process'
import { copyFile, cp, mkdir, writeFile } from 'node:fs/promises'
import { createRequire } from 'node:module'
import path from 'node:path'
import process from 'node:process'

const require = createRequire(import.meta.url)

const versions = (names) =>
  Object.fromEntries(
    names.map((name) => [name, require(name + '/package.json').version])
  )

export async function install(root, archive, kind) {
  const react = kind === 'react'
  const dir = path.join(root, kind)

  await mkdir(dir)
  await cp(path.join(import.meta.dirname, kind), dir, { recursive: true })
  await copyFile(archive, path.join(dir, 'bim.tgz'))
  await writeFile(
    path.join(dir, 'package.json'),
    JSON.stringify(
      {
        name: 'model-' + kind,
        private: true,
        type: 'module',
        scripts: {
          dev: 'vite',
          build: react ? 'tsc --noEmit && vite build' : 'vite build',
          preview: 'vite preview'
        },
        dependencies: {
          '@asyra/bim': 'file:bim.tgz',
          ...versions(react ? ['react', 'react-dom'] : [])
        },
        devDependencies: versions(
          react
            ? ['vite', 'typescript', '@types/react', '@types/react-dom']
            : ['vite']
        )
      },
      null,
      2
    )
  )
  execFileSync(
    'npm',
    [
      'install',
      '--include=dev',
      '--no-fund',
      '--no-audit',
      '--workspaces=false'
    ],
    {
      cwd: dir,
      stdio: 'inherit',
      env: {
        ...process.env,
        npm_config_cache: path.join(root, 'npm-cache'),
        TMPDIR: root
      }
    }
  )

  return dir
}
