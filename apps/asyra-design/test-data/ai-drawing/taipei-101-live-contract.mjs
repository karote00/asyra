import { AI_BATCH_RECEIPT_HEADER } from '../../src/ai/action-batch-endpoint.ts'
import { URL } from 'node:url'
import { readFileSync } from 'node:fs'
import { createHash } from 'node:crypto'

export const TAIPEI_101_PROMPT_SHA256 =
  '25b9ad1aeb523fdb590a39d090a37fdc65ed62ff081a27acfa92d946f9b2ff51'
export const TAIPEI_101_DEADLINE_MS = 15 * 60 * 1000

/** A retained service must never receive another recording's document writes. */
export const assertLiveCollaborationEndpoint = (environment, configured) => {
  const expected = new URL(configured.collaborationHealthURL)

  expected.protocol = 'ws:'
  expected.pathname = '/collaboration'
  if (environment.VITE_COLLABORATION_WS_URL?.trim() !== expected.href) {
    throw new Error(
      `The browser collaboration endpoint must match the owned service: ${expected.href}`
    )
  }
}

/** Explicit per-run override; the default drawing budget remains fifteen minutes. */
export const readTaipei101Deadline = (args = []) => {
  if (!args.length) {
    return TAIPEI_101_DEADLINE_MS
  }

  const match = args.length === 1 && /^--minutes=([1-9]\d*)$/.exec(args[0])
  const duration = match ? Number(match[1]) * 60000 : NaN

  if (!Number.isSafeInteger(duration) || duration > 30 * 60 * 1000) {
    throw new Error(
      'Invalid test duration; use --minutes=1 through --minutes=30.'
    )
  }

  return duration
}

export const readTaipei101Prompt = () => {
  const bytes = readFileSync(
    new URL('./taipei-101-full-building-prompt.txt', import.meta.url)
  )
  const sha256 = createHash('sha256').update(bytes).digest('hex')

  if (sha256 !== TAIPEI_101_PROMPT_SHA256) {
    throw new Error('The user-approved fixed prompt has changed.')
  }

  const text = bytes.toString('utf8')

  return {
    prompt: text.endsWith('\n') ? text.slice(0, -1) : text,
    sha256
  }
}

export const assertTaipei101Submission = (request, prompt, headers = {}) => {
  if (Object.hasOwn(headers, AI_BATCH_RECEIPT_HEADER)) {
    return false
  }

  if (
    request.intent !== prompt ||
    request.metadata?.imageAttachments?.length ||
    request.metadata?.conversationContext?.turns?.length
  ) {
    throw new Error(
      'The fixed benchmark requires the exact prompt in a fresh conversation without attachments.'
    )
  }

  return true
}

/** A connected transport alone does not prove bootstrap application. */
export const recordedDocumentReady = (state, expectedCount) =>
  state.connected && !!state.workspaceId && state.elementCount === expectedCount

/** Missing bounds remain an error unless the captured document is proven empty. */
export const shouldCaptureDrawingDetails = (counts) =>
  !(counts && Object.keys(counts).length === 1 && counts.workspace >= 1)

/** Preserve the original failure while closing independent evidence stages. */
export const taipei101EvidenceFailure = (meta) => {
  if (meta.failure) {
    return meta.failure
  }

  if (meta.errors.length) {
    return 'Benchmark environment or submission invalid; see errors'
  }

  if (meta.evidenceErrors.length) {
    return 'Evidence collection incomplete; see evidenceErrors'
  }

  return undefined
}
