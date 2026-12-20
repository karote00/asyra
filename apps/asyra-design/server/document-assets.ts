import { createHash, randomUUID } from 'node:crypto'
import { mkdir, readFile, rename, rm, writeFile } from 'node:fs/promises'
import type { IncomingMessage, ServerResponse } from 'node:http'
import { join } from 'node:path'

// Like the reference socket, this endpoint is public to the configured App.
// A hosted service must enforce the same document access policy on both.
const maxBytes = 8 * 1024 * 1024
const media = new Set(['image/png', 'image/jpeg', 'image/webp'])

const digest = (data: Buffer | string) =>
  createHash('sha256').update(data).digest('hex')

export async function serveDocumentAsset(
  request: IncomingMessage,
  response: ServerResponse,
  origin: string,
  directory: string
) {
  const finish = (status: number) => {
    response.writeHead(status)
    response.end()
  }

  if (request.headers.origin !== origin) {
    return finish(403)
  }

  response.setHeader('Access-Control-Allow-Origin', origin)
  response.setHeader('Vary', 'Origin')
  response.setHeader('Cache-Control', 'no-store')
  response.setHeader('X-Content-Type-Options', 'nosniff')
  if (request.method === 'OPTIONS') {
    response.setHeader('Access-Control-Allow-Methods', 'GET, PUT')
    response.setHeader('Access-Control-Allow-Headers', 'content-type')

    return finish(204)
  }

  const url = new URL(request.url ?? '/', origin)
  const fileId = url.searchParams.get('fileId')
  const hash = url.searchParams.get('sha256')

  if (!fileId || !hash || !/^[a-f0-9]{64}$/.test(hash)) {
    return finish(400)
  }

  const folder = join(directory, 'assets', digest(fileId))
  const path = join(folder, hash)

  if (request.method === 'GET') {
    const value = await readFile(path).catch((error: NodeJS.ErrnoException) => {
      if (error.code !== 'ENOENT') {
        throw error
      }

      return undefined
    })

    if (!value) {
      return finish(404)
    }

    const end = value.indexOf(10)
    const type = value.toString('ascii', 0, end)

    if (end < 0 || !media.has(type)) {
      return finish(500)
    }

    response.writeHead(200, { 'Content-Type': type })
    response.end(value.subarray(end + 1))

    return
  }

  if (request.method !== 'PUT') {
    return finish(405)
  }

  const type = request.headers['content-type']

  if (!type || !media.has(type)) {
    return finish(415)
  }

  const chunks: Buffer[] = []
  let size = 0

  for await (const chunk of request) {
    size += chunk.length
    if (size > maxBytes) {
      return finish(413)
    }

    chunks.push(chunk)
  }

  if (!size || digest(Buffer.concat(chunks)) !== hash) {
    return finish(400)
  }

  await mkdir(folder, { recursive: true })
  const temp = join(folder, randomUUID())

  try {
    await writeFile(
      temp,
      Buffer.concat([Buffer.from(type + '\n'), ...chunks]),
      { flag: 'wx' }
    )
    await rename(temp, path)
  } finally {
    await rm(temp, { force: true })
  }

  finish(204)
}
