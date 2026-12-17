import { readdir, readFile } from 'node:fs/promises'
import path from 'node:path'
const siteRoot = path.resolve(import.meta.dirname, '..')
const appRoot = path.join(siteRoot, 'app')

const readAppFile = (file) => readFile(path.join(appRoot, file), 'utf8')

const listFiles = async (directory) => {
  try {
    return (await readdir(directory, { recursive: true }))
      .filter((entry) => /\.[^.]+$/.test(entry))
      .sort()
  } catch (error) {
    if (error && error.code === 'ENOENT') {
      return []
    }

    throw error
  }
}

export { siteRoot, appRoot, readAppFile, listFiles }
