import { Buffer } from 'node:buffer'
import { createHash } from 'node:crypto'
import { createServer } from 'node:http'

export async function openReleaseRegistry() {
  const packages = new Map()
  const writes = []
  const downloads = []
  const server = createServer(async (request, response) => {
    const [name, tarball] = decodeURIComponent(request.url.slice(1)).split(
      '/-/'
    )

    const reply = (status, body) => {
      response.writeHead(status, { 'content-type': 'application/json' })
      response.end(JSON.stringify(body))
    }

    if (request.method === 'PUT') {
      writes.push(name)
      if (
        name === '@asyra/design' &&
        !packages.has(name) &&
        writes.filter((entry) => entry === name).length === 1
      ) {
        reply(403, { error: 'Injected first Design publish failure' })

        return
      }

      const chunks = []

      for await (const chunk of request) {
        chunks.push(chunk)
      }

      const document = JSON.parse(Buffer.concat(chunks).toString())
      const attachment = Object.values(document._attachments)[0]
      const archive = Buffer.from(attachment.data, 'base64')
      const version = document['dist-tags'].latest
      const manifest = document.versions[version]

      if (packages.has(name)) {
        reply(409, { error: 'Already published' })

        return
      }

      manifest.dist.integrity =
        'sha512-' + createHash('sha512').update(archive).digest('base64')
      manifest.dist.tarball = url + '/' + name + '/-/package.tgz'
      packages.set(name, { archive, manifest, version })
      reply(201, { ok: true })

      return
    }

    const release = packages.get(name)

    if (!release) {
      reply(404, { error: 'Not found' })
    } else if (tarball) {
      downloads.push(name)
      response.end(release.archive)
    } else {
      reply(200, {
        name,
        'dist-tags': { latest: release.version },
        versions: { [release.version]: release.manifest }
      })
    }
  })

  await new Promise((resolve, reject) => {
    server.once('error', reject)
    server.listen(0, '127.0.0.1', resolve)
  })
  const url = 'http://127.0.0.1:' + server.address().port

  return {
    url,
    packages,
    writes,
    downloads,

    close: () => new Promise((resolve) => server.close(resolve))
  }
}
