import { createHash } from 'node:crypto'

// Keep conditional export order and every public field. CI-only commands
// belong to the validation inventory and do not describe the shipped package.
export function publicSourceDigest(file, bytes) {
  if (file === 'package.json' || file.endsWith('/package.json')) {
    const manifest = JSON.parse(bytes)
    const scripts = manifest.scripts

    if (scripts && typeof scripts === 'object' && !Array.isArray(scripts)) {
      for (const name of ['test:ci', 'test:e2e:ci', 'test:e2e:consumer']) {
        if (
          !Object.entries(scripts).some(
            ([key, command]) => key !== name && String(command).includes(name)
          )
        ) {
          Reflect.deleteProperty(scripts, name)
        }
      }

      if (!Object.keys(scripts).length) {
        delete manifest.scripts
      }
    }

    bytes = JSON.stringify(
      Object.fromEntries(
        Object.keys(manifest)
          .sort()
          .map((key) => [key, manifest[key]])
      )
    )
  }

  return createHash('sha256').update(bytes).digest('hex')
}
