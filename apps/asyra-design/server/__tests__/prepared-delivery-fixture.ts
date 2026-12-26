import { readFileSync } from 'node:fs'
import { gunzipSync } from 'node:zlib'
import { AiActionNames } from '../../src/constants/ai-actions'

export function readPreparedFixture() {
  return JSON.parse(
    gunzipSync(
      readFileSync(
        new URL(
          './fixtures/recorded-101/prepared-delivery-20261023.json.gz',
          import.meta.url
        )
      )
    ).toString()
  )
}

export const actions = [
  {
    name: AiActionNames.APPLY_PREPARED_DESIGN,
    description: 'Apply prepared artifact',
    inputSchema: { type: 'object', properties: { design: {} } }
  }
]
