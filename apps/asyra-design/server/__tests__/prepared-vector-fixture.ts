import { readFileSync } from 'node:fs'
import { createLocalDesignTools } from '../local-design-tools'
import {
  createDesignPreparationSession,
  prepareDesign,
  prepareDesignAsync
} from '../design-preparation'
import type { PreparedDesign } from '../../src/ai/prepared-design'
import { admitPreparedDesign } from '../../src/ai/prepared-design-admission'
import { actions } from './prepared-delivery-fixture'

export const vectorDeliveryFixture = JSON.parse(
  readFileSync(
    new URL(
      './fixtures/recorded-101/vector-delivery-20261025.json',
      import.meta.url
    ),
    'utf8'
  )
) as {
  cases: {
    name: string
    source: { identity: string; inputBytes: number; canonicalSha256: string }
    input: { draft: unknown }
  }[]
}

// Historical wire baseline exists only in this cost/equality oracle. Production
// accepts the single current version; it never executes this projection.
export const capturedVectorBaseline = (design: PreparedDesign) => {
  const { keyToId: _keyToId, entries, ...rest } = design

  return {
    ...rest,
    version: 2,
    entries: entries.map((entry) => ({
      ...entry,
      descriptor: {
        ...entry.descriptor,
        props: Object.keys(entry.descriptor.props)
      }
    }))
  }
}

export const admitCapturedVectorBaseline = (
  input: ReturnType<typeof capturedVectorBaseline>
) =>
  admitPreparedDesign({
    ...input,
    version: 1,
    keyToId: Object.fromEntries(
      input.entries.map((entry) => [entry.key, entry.descriptor.id])
    ),
    entries: input.entries.map((entry) => ({
      ...entry,
      descriptor: {
        ...entry.descriptor,
        props: Object.fromEntries(
          entry.descriptor.props.map((name) => [
            name,
            `${entry.descriptor.id}-${name}`
          ])
        )
      }
    }))
  })

export async function prepareRecordedVector(
  saved: (typeof vectorDeliveryFixture.cases)[number]
) {
  let compilations = 0

  const compile: typeof prepareDesignAsync = (
    signal,
    input,
    _identity,
    ...rest
  ) => {
    compilations++

    return prepareDesignAsync(signal, input, saved.source.identity, ...rest)
  }

  const session = createDesignPreparationSession(prepareDesign, compile)

  const owner = createLocalDesignTools(actions, session)
  const receipt: { artifactId: string } = JSON.parse(
    await owner.call(
      'prepare_design',
      { draft: saved.input.draft },
      new AbortController().signal
    )
  )
  const source = session.resolve(receipt.artifactId)

  return {
    owner,
    receipt,
    source,

    get compilations() {
      return compilations
    }
  }
}
