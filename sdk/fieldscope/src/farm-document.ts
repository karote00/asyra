import {
  validateConfiguration,
  type FarmConfiguration
} from './domain/farm-configuration'

// A generator revision covers deterministic seeding, topology and placement.
// In-memory scene revisions and user session data never cross the boundary.
const format = 'greenhouse/1'
const generator = 'cultivation/1'
const frame = 'metres-y-up'

interface FarmSource {
  format: typeof format
  generator: typeof generator
  frame: typeof frame
  configuration: FarmConfiguration
}

export type FarmDocument = Readonly<FarmSource & { digest: string }>

function source(input: FarmConfiguration): FarmSource {
  const {
    length,
    width,
    height,
    eaveHeight,
    strips,
    soilInset,
    startInset,
    endInset,
    topExtension,
    netTop,
    netBottom
  } = input

  return {
    format,
    generator,
    frame,
    configuration: validateConfiguration({
      length,
      width,
      height,
      ...(eaveHeight === undefined ? {} : { eaveHeight }),
      strips: strips.map(({ id, kind, width }) => ({ id, kind, width })),
      soilInset,
      startInset,
      endInset,
      topExtension,
      netTop,
      netBottom
    })
  }
}

export async function writeFarm(
  input: FarmConfiguration
): Promise<FarmDocument> {
  const data = source(input)
  const payload = new TextEncoder().encode(JSON.stringify(data))
  const bytes = new Uint8Array(await crypto.subtle.digest('SHA-256', payload))
  const digest = Array.from(bytes, (value) =>
    value.toString(16).padStart(2, '0')
  ).join('')

  return Object.freeze({ ...data, digest })
}

export async function readFarm(input: unknown): Promise<FarmConfiguration> {
  const doc = input as Partial<FarmDocument> | null

  if (
    doc?.format !== format ||
    doc.generator !== generator ||
    doc.frame !== frame ||
    !doc.configuration
  ) {
    throw new Error('Incompatible greenhouse document')
  }

  const checked = await writeFarm(doc.configuration)

  if (checked.digest !== doc.digest) {
    throw new Error('Greenhouse content changed')
  }

  return checked.configuration
}
