export const collaborationBootstrapPhases = [
  'socket-open',
  'bootstrap-received',
  'checkpoint-ready',
  'payload-ready',
  'payload-received',
  'bootstrap-decoded'
] as const

import { DocumentPublicationContract } from './app-protocol-types.js'
import type {
  ProviderAwarenessDisconnect,
  ProviderAwarenessMessage,
  ProviderIdentity,
  SharedPublication,
  SharedPublicationBatch,
  SharedPublicationDelivery,
  SharedPublicationSlice
} from './app-protocol-types.js'
import {
  decodeCompactBinary,
  encodeCompactBinary,
  encodePreparedCompactBinary,
  encodeCompactBinaryIfSmaller,
  prepareCompactBinaryEncoding
} from './compact-binary.js'
import {
  decodeCompactJson,
  encodeCompactJsonIfSmaller
} from './compact-json.js'
import { isNonBlankString, isRecord } from './wire-values.js'

export const CollaborationMessageTypes = {
  HELLO: 'hello',
  SEND_PUBLICATION: 'send-publication',
  SEND_PUBLICATIONS: 'send-publications',
  SEND_AWARENESS: 'send-awareness',
  FRAME_CONSUMED: 'frame-consumed',
  PEER_APPLIED: 'peer-applied',
  BOOTSTRAP_CONSUMED: 'bootstrap-consumed',
  RESET_DOCUMENT: 'reset-document',
  CONFIRM_PERSISTENCE: 'confirm-persistence',
  SOURCE_PUBLICATION_SETTLEMENT: 'source-publication-settlement',
  SOURCE_FRAME_ADMITTED: 'source-frame-admitted',
  SOURCE_PUBLICATION_PROPOSED: 'source-publication-proposed',
  BOOTSTRAP_CHECKPOINT_TRANSFER: 'bootstrap-checkpoint-transfer',
  BOOTSTRAP_PAYLOAD_READY: 'bootstrap-payload-ready',
  BOOTSTRAP_CHECKPOINT_READY: 'bootstrap-checkpoint-ready',
  READY: 'ready',
  RESPONSE: 'response',
  PUBLICATION: 'publication',
  PUBLICATIONS: 'publications',
  AWARENESS: 'awareness',
  AWARENESS_DISCONNECT: 'awareness-disconnect',
  FAILURE: 'failure',
  CONNECTION_ERROR: 'connection-error'
} as const

export interface CollaborationHelloMessage {
  readonly type: typeof CollaborationMessageTypes.HELLO
  readonly identity: ProviderIdentity
}

export interface SendPublicationRequest {
  readonly type: typeof CollaborationMessageTypes.SEND_PUBLICATION
  readonly requestId: string
  readonly publication: SharedPublication
}

export interface SendPublicationsRequest {
  readonly type: typeof CollaborationMessageTypes.SEND_PUBLICATIONS
  readonly requestId: string
  readonly publications: readonly SharedPublication[]
}

export interface SendAwarenessRequest {
  readonly type: typeof CollaborationMessageTypes.SEND_AWARENESS
  readonly requestId: string
  readonly message: ProviderAwarenessMessage
}

export interface FrameConsumedRequest {
  readonly type: typeof CollaborationMessageTypes.FRAME_CONSUMED
  readonly requestId: string
  readonly frameId: string
  readonly publicationId: string
  readonly frameByteLength: number
}

export interface PeerAppliedRequest {
  readonly type: typeof CollaborationMessageTypes.PEER_APPLIED
  readonly requestId: string
  readonly publicationId: string
  readonly fromActorId: string
}

export interface BootstrapConsumedRequest {
  readonly type: typeof CollaborationMessageTypes.BOOTSTRAP_CONSUMED
  readonly requestId: string
  readonly headSequence: number
}

export interface DocumentPersistenceReceipt {
  readonly documentId: string
  readonly documentGeneration: number
  readonly sequence: number
  readonly durableSequence: number
}

export interface ConfirmPersistenceRequest {
  readonly type: typeof CollaborationMessageTypes.CONFIRM_PERSISTENCE
  readonly requestId: string
  readonly sequence: number
  readonly documentGeneration: number
}

export interface ResetDocumentRequest {
  readonly type: typeof CollaborationMessageTypes.RESET_DOCUMENT
  readonly requestId: string
}

export interface SourcePublicationSettlementMessage {
  readonly type: typeof CollaborationMessageTypes.SOURCE_PUBLICATION_SETTLEMENT
  readonly requestId: string
  readonly ok: boolean
}

export type CollaborationRequestMessage =
  | SendPublicationRequest
  | SendPublicationsRequest
  | SendAwarenessRequest
  | FrameConsumedRequest
  | PeerAppliedRequest
  | BootstrapConsumedRequest
  | ResetDocumentRequest
  | ConfirmPersistenceRequest

export type CollaborationClientMessage =
  | CollaborationHelloMessage
  | CollaborationRequestMessage
  | SourcePublicationSettlementMessage

type WithoutRequestId<T> = T extends CollaborationRequestMessage
  ? Omit<T, 'requestId'>
  : never

export type CollaborationRequestInput =
  WithoutRequestId<CollaborationRequestMessage>

export interface CollaborationFailurePayload {
  readonly code: string
  readonly message: string
}

export interface BootstrapCheckpointReadyMessage {
  readonly type: typeof CollaborationMessageTypes.BOOTSTRAP_CHECKPOINT_READY
}

export interface ReadyMessage {
  readonly type: typeof CollaborationMessageTypes.READY
  readonly bootstrap: DocumentSessionBootstrap
}

export interface DocumentSessionBootstrapPublication {
  readonly sequence: number
  readonly publicationId: string
  readonly encodedPublicationFrames: readonly string[]
  readonly fromActorId: string
}

export interface DocumentSessionBootstrap {
  readonly checkpoint: unknown
  /** Backend-owned destructive Reset generation. */
  readonly documentGeneration: number
  readonly durableSequence: number
  readonly headSequence: number
  readonly pendingTail: readonly DocumentSessionBootstrapPublication[]
}

export interface SuccessfulResponseMessage {
  readonly type: typeof CollaborationMessageTypes.RESPONSE
  readonly requestId: string
  readonly ok: true
  readonly acceptedSequences?: readonly number[]
  readonly persistence?: DocumentPersistenceReceipt
}

export interface FailedResponseMessage {
  readonly type: typeof CollaborationMessageTypes.RESPONSE
  readonly requestId: string
  readonly ok: false
  readonly error: CollaborationFailurePayload
}

export interface SourceFrameAdmittedMessage {
  readonly type: typeof CollaborationMessageTypes.SOURCE_FRAME_ADMITTED
  readonly requestId: string
  readonly frameId: string
  readonly publicationId: string
  readonly frameByteLength: number
}

export interface SourcePublicationProposedMessage {
  readonly type: typeof CollaborationMessageTypes.SOURCE_PUBLICATION_PROPOSED
  readonly requestId: string
  readonly publicationIds: readonly string[]
  readonly sequences: readonly number[]
}

export interface PublicationMessage {
  readonly type: typeof CollaborationMessageTypes.PUBLICATION
  readonly publication: SharedPublication
  readonly fromActorId: string
  readonly sequence: number
}

export interface PublicationsMessage {
  readonly type: typeof CollaborationMessageTypes.PUBLICATIONS
  readonly publications: readonly SharedPublication[]
  readonly fromActorId: string
  readonly sequences: readonly number[]
}

export type AwarenessMessage = Readonly<
  {
    type: typeof CollaborationMessageTypes.AWARENESS
  } & ProviderAwarenessMessage
>

export type AwarenessDisconnectMessage = Readonly<
  {
    type: typeof CollaborationMessageTypes.AWARENESS_DISCONNECT
  } & ProviderAwarenessDisconnect
>

interface ProviderFailureMessage {
  readonly code: string
  readonly message: string
  readonly publicationId?: string
}

export interface FailureMessage extends ProviderFailureMessage {
  readonly type: typeof CollaborationMessageTypes.FAILURE
}

export interface ConnectionErrorMessage extends ProviderFailureMessage {
  readonly type: typeof CollaborationMessageTypes.CONNECTION_ERROR
}

export type CollaborationServerMessage =
  | {
      readonly type: typeof CollaborationMessageTypes.BOOTSTRAP_CHECKPOINT_TRANSFER
    }
  | { readonly type: typeof CollaborationMessageTypes.BOOTSTRAP_PAYLOAD_READY }
  | BootstrapCheckpointReadyMessage
  | ReadyMessage
  | SuccessfulResponseMessage
  | FailedResponseMessage
  | SourceFrameAdmittedMessage
  | SourcePublicationProposedMessage
  | PublicationMessage
  | PublicationsMessage
  | AwarenessMessage
  | AwarenessDisconnectMessage
  | FailureMessage
  | ConnectionErrorMessage

const sharedPublicationOrigins = new Set<SharedPublication['origin']>([
  'action',
  'automation',
  'undo',
  'redo',
  'load-migration',
  'rollback-compensation'
])

const isPositiveInteger = (value: unknown): value is number =>
  typeof value === 'number' && Number.isInteger(value) && value > 0

const isNonNegativeSafeInteger = (value: unknown): value is number =>
  Number.isSafeInteger(value) && Number(value) >= 0

const isContiguousPositiveIntegerArray = (
  value: unknown
): value is readonly number[] =>
  Array.isArray(value) &&
  value.length > 0 &&
  value.every(
    (item, index) =>
      isPositiveInteger(item) && (index === 0 || item === value[index - 1] + 1)
  )

const areJsonTransportValuesEqual = (
  left: unknown,
  right: unknown
): boolean => {
  const pairs: (readonly [unknown, unknown])[] = [[left, right]]

  while (pairs.length > 0) {
    const pair = pairs.pop()

    if (!pair) {
      return false
    }

    const [leftValue, rightValue] = pair

    if (Object.is(leftValue, rightValue)) {
      continue
    }

    if (
      !leftValue ||
      !rightValue ||
      typeof leftValue !== 'object' ||
      typeof rightValue !== 'object' ||
      Array.isArray(leftValue) !== Array.isArray(rightValue)
    ) {
      return false
    }

    if (Array.isArray(leftValue) && Array.isArray(rightValue)) {
      if (leftValue.length !== rightValue.length) {
        return false
      }

      for (let index = leftValue.length - 1; index >= 0; index -= 1) {
        pairs.push([leftValue[index], rightValue[index]])
      }

      continue
    }

    const leftEntries = Object.entries(leftValue)
    const rightEntries = Object.entries(rightValue)

    if (leftEntries.length !== rightEntries.length) {
      return false
    }

    for (let index = leftEntries.length - 1; index >= 0; index -= 1) {
      const leftEntry = leftEntries[index]
      const rightEntry = rightEntries[index]

      if (!leftEntry || !rightEntry || leftEntry[0] !== rightEntry[0]) {
        return false
      }

      pairs.push([leftEntry[1], rightEntry[1]])
    }
  }

  return true
}

const isStringArray = (value: unknown): value is readonly string[] =>
  Array.isArray(value) && value.every((item) => isNonBlankString(item))

const hasExactOwnKeys = (
  value: Record<string, unknown>,
  requiredKeys: readonly string[],
  optionalKeys: readonly string[] = []
): boolean => {
  const allowedKeys = new Set([...requiredKeys, ...optionalKeys])
  const ownKeys = Object.keys(value)

  return (
    requiredKeys.every((key) =>
      Object.prototype.hasOwnProperty.call(value, key)
    ) && ownKeys.every((key) => allowedKeys.has(key))
  )
}

const hasUniqueStrings = (values: readonly string[]): boolean =>
  new Set(values).size === values.length

const isSharedPublicationDelivery = (
  value: unknown
): value is SharedPublicationDelivery => {
  if (
    !isRecord(value) ||
    !hasExactOwnKeys(
      value,
      ['deliveryId', 'eventName', 'orderedIds', 'payload'],
      ['compensatesDeliveryId']
    ) ||
    !isNonBlankString(value.deliveryId) ||
    !isNonBlankString(value.eventName) ||
    !isStringArray(value.orderedIds) ||
    !hasUniqueStrings(value.orderedIds) ||
    !Object.prototype.hasOwnProperty.call(value, 'payload') ||
    (Object.prototype.hasOwnProperty.call(value, 'compensatesDeliveryId') &&
      !isNonBlankString(value.compensatesDeliveryId))
  ) {
    return false
  }

  return true
}

const isSharedPublicationBatch = (
  value: unknown
): value is SharedPublicationBatch => {
  if (
    !isRecord(value) ||
    !hasExactOwnKeys(value, ['batchId', 'channel', 'deliveries']) ||
    !isNonBlankString(value.batchId) ||
    !isNonBlankString(value.channel) ||
    !Array.isArray(value.deliveries) ||
    value.deliveries.length === 0
  ) {
    return false
  }

  return value.deliveries.every(isSharedPublicationDelivery)
}

const hasValidCompensationCorrelation = (
  channel: string,
  origin: SharedPublication['origin'],
  delivery: SharedPublicationDelivery
): boolean => {
  const hasDeliveryTarget = Object.hasOwn(delivery, 'compensatesDeliveryId')

  return channel === DocumentPublicationContract.channel
    ? !hasDeliveryTarget
    : (origin === 'rollback-compensation') === hasDeliveryTarget
}

export const isSharedPublication = (
  value: unknown
): value is SharedPublication => {
  if (
    !isRecord(value) ||
    !hasExactOwnKeys(
      value,
      [
        'publicationId',
        'artifactId',
        'transactionId',
        'origin',
        'mode',
        'slices'
      ],
      ['compensatesPublicationId']
    ) ||
    !isNonBlankString(value.publicationId) ||
    !isNonBlankString(value.artifactId) ||
    !isPositiveInteger(value.transactionId) ||
    !sharedPublicationOrigins.has(
      value.origin as SharedPublication['origin']
    ) ||
    (value.mode !== 'atomic' && value.mode !== 'progressive') ||
    !Array.isArray(value.slices) ||
    value.slices.length === 0 ||
    (value.mode === 'atomic' && value.slices.length !== 1) ||
    (Object.prototype.hasOwnProperty.call(value, 'compensatesPublicationId') &&
      !isNonBlankString(value.compensatesPublicationId))
  ) {
    return false
  }

  const isCompensation = value.origin === 'rollback-compensation'

  if (
    isCompensation !==
    Object.prototype.hasOwnProperty.call(value, 'compensatesPublicationId')
  ) {
    return false
  }

  const sliceIds = new Set<string>()
  const batchIds = new Set<string>()
  const deliveryIds = new Set<string>()

  for (const slice of value.slices) {
    if (
      !isRecord(slice) ||
      !hasExactOwnKeys(slice, ['sliceId', 'orderedIds', 'batches']) ||
      !isNonBlankString(slice.sliceId) ||
      sliceIds.has(slice.sliceId) ||
      !isStringArray(slice.orderedIds) ||
      !hasUniqueStrings(slice.orderedIds) ||
      !Array.isArray(slice.batches) ||
      slice.batches.length === 0
    ) {
      return false
    }

    sliceIds.add(slice.sliceId)
    const sliceDeliveryIds: string[] = []
    const sliceOrderedIds: string[] = []
    const seenSliceOrderedIds = new Set<string>()

    for (const batch of slice.batches) {
      if (!isSharedPublicationBatch(batch) || batchIds.has(batch.batchId)) {
        return false
      }

      batchIds.add(batch.batchId)
      for (const delivery of batch.deliveries) {
        if (
          deliveryIds.has(delivery.deliveryId) ||
          !hasValidCompensationCorrelation(
            batch.channel,
            value.origin as SharedPublication['origin'],
            delivery
          )
        ) {
          return false
        }

        deliveryIds.add(delivery.deliveryId)
        sliceDeliveryIds.push(delivery.deliveryId)
        delivery.orderedIds.forEach((orderedId) => {
          if (seenSliceOrderedIds.has(orderedId)) {
            return
          }

          seenSliceOrderedIds.add(orderedId)
          sliceOrderedIds.push(orderedId)
        })
      }
    }

    if (
      !areJsonTransportValuesEqual(slice.orderedIds, sliceDeliveryIds) &&
      !areJsonTransportValuesEqual(slice.orderedIds, sliceOrderedIds)
    ) {
      return false
    }
  }

  return deliveryIds.size > 0
}

interface JsonTransportTraversalFrame {
  readonly value: object
  readonly keys: (string | symbol)[]
  readonly arrayLength: number | undefined
  next: number
}

interface JsonTransportAnalysis {
  readonly maximumDepth: number
}

const MAX_RECURSIVE_JSON_TRANSPORT_DEPTH = 256

const analyzeFiniteTransportValue = (
  value: unknown,
  rejectNegativeZero = true
): JsonTransportAnalysis | null => {
  const ancestors = new Set<object>()
  // Retain one cursor per active container. A wide record must not queue a
  // second object graph of pending values before validation even starts.
  const frames: JsonTransportTraversalFrame[] = []
  let maximumDepth = 0
  let child = value

  for (;;) {
    maximumDepth = Math.max(maximumDepth, frames.length)
    if (typeof child === 'number') {
      if (
        !Number.isFinite(child) ||
        (rejectNegativeZero && Object.is(child, -0))
      ) {
        return null
      }
    } else if (child !== null && typeof child === 'object') {
      if (ancestors.has(child)) {
        return null
      }

      const arrayLength = Array.isArray(child) ? child.length : undefined

      if (arrayLength === undefined) {
        const prototype = Object.getPrototypeOf(child)

        if (prototype !== Object.prototype && prototype !== null) {
          return null
        }
      }

      const keys = Reflect.ownKeys(child)

      if (arrayLength !== undefined && keys.length !== arrayLength + 1) {
        return null
      }

      ancestors.add(child)
      frames.push({ value: child, keys, arrayLength, next: 0 })
    } else if (
      child !== null &&
      typeof child !== 'string' &&
      typeof child !== 'boolean'
    ) {
      return null
    }

    let frame = frames[frames.length - 1]

    while (frame) {
      if (frame.next === frame.keys.length) {
        ancestors.delete(frame.value)
        frames.pop()
        frame = frames[frames.length - 1]
        continue
      }

      const key = frame.keys[frame.next++]

      if (typeof key !== 'string') {
        return null
      }

      if (frame.arrayLength !== undefined) {
        if (key === 'length') {
          continue
        }

        const index = Number(key)

        if (
          !Number.isInteger(index) ||
          index < 0 ||
          index >= frame.arrayLength ||
          String(index) !== key
        ) {
          return null
        }
      }

      const descriptor = Object.getOwnPropertyDescriptor(frame.value, key)

      if (!descriptor?.enumerable || !('value' in descriptor)) {
        return null
      }

      child = descriptor.value
      break
    }

    if (!frame) {
      break
    }
  }

  return { maximumDepth }
}

export const isJsonTransportValue = (value: unknown): boolean =>
  analyzeFiniteTransportValue(value) !== null

export const isFiniteTransportValue = (value: unknown): boolean =>
  analyzeFiniteTransportValue(value, false) !== null

const PUBLICATION_FRAME_MAGIC = new Uint8Array([
  0x41, 0x53, 0x59, 0x52, 0x41, 0x50
])
const PUBLICATION_FRAME_FIXED_HEADER_BYTES = 52
const PUBLICATION_FRAME_DEFAULT_SOFT_TARGET_BYTES = 1024 * 1024
export const PUBLICATION_FRAME_INBOUND_WINDOW_BYTES = 2 * 1024 * 1024
export const PUBLICATION_FRAME_VERSION_OFFSET =
  PUBLICATION_FRAME_MAGIC.byteLength
export const PUBLICATION_FRAME_VERSION = 2

const publicationFrameKinds = {
  [CollaborationMessageTypes.SEND_PUBLICATION]: 1,
  [CollaborationMessageTypes.SEND_PUBLICATIONS]: 2,
  [CollaborationMessageTypes.PUBLICATION]: 3,
  [CollaborationMessageTypes.PUBLICATIONS]: 4
} as const

type PublicationFrameMessageType = keyof typeof publicationFrameKinds

export type PublicationFrameMessage =
  | SendPublicationRequest
  | SendPublicationsRequest
  | PublicationMessage
  | PublicationsMessage

export interface PublicationFrameHeader {
  readonly version: number
  readonly messageType: PublicationFrameMessageType
  readonly requestId?: string
  readonly fromActorId?: string
  readonly publicationId: string
  readonly publicationIndex: number
  readonly publicationCount: number
  readonly chunkIndex: number
  readonly chunkCount: number
  readonly sequence: number
  readonly payloadByteLength: number
  readonly frameByteLength: number
  readonly frameId: string
}

export interface EncodePublicationMessageFramesOptions {
  readonly softTargetBytes?: number
}

interface PublicationWireBatchMetadata {
  readonly batchId: string
  readonly sliceId: string
  readonly orderedIds: readonly string[]
  readonly channel: string
}

interface PublicationWireUnit {
  readonly batch: PublicationWireBatchMetadata
  readonly delivery: SharedPublicationDelivery
}

interface PublicationWireMetadata {
  readonly artifactId: string
  readonly transactionId: number
  readonly origin: SharedPublication['origin']
  readonly mode: SharedPublication['mode']
  readonly compensatesPublicationId?: string
}

interface PublicationWireChunk extends PublicationWireMetadata {
  readonly units: readonly PublicationWireUnit[]
}

const PUBLICATION_PAYLOAD_MAGIC = new Uint8Array([0x41, 0x53, 0x59, 0x55])
const PUBLICATION_PAYLOAD_VERSION = 2
const PUBLICATION_PAYLOAD_FIXED_BYTES = 16
const PUBLICATION_PAYLOAD_UNIT_LENGTH_BYTES = 4
const PUBLICATION_FRAME_STRING_UTF8 = 0
const PUBLICATION_FRAME_STRING_UTF16 = 1
const publicationFrameTextEncoder = new TextEncoder()
const publicationFrameTextDecoder = new TextDecoder('utf-8', {
  fatal: true,
  ignoreBOM: true
})

const asPublicationFrameBytes = (
  input: ArrayBuffer | ArrayBufferView
): Uint8Array =>
  ArrayBuffer.isView(input)
    ? new Uint8Array(input.buffer, input.byteOffset, input.byteLength)
    : new Uint8Array(input)

const publicationFrameMessageTypeFromCode = (
  value: number
): PublicationFrameMessageType | undefined =>
  (
    Object.entries(publicationFrameKinds) as (readonly [
      PublicationFrameMessageType,
      number
    ])[]
  ).find(([, code]) => code === value)?.[0]

const isWellFormedPublicationFrameString = (value: string): boolean => {
  for (let index = 0; index < value.length; index += 1) {
    const code = value.charCodeAt(index)

    if (code >= 0xd800 && code <= 0xdbff) {
      const next = value.charCodeAt(index + 1)

      if (next < 0xdc00 || next > 0xdfff) {
        return false
      }

      index += 1
      continue
    }

    if (code >= 0xdc00 && code <= 0xdfff) {
      return false
    }
  }

  return true
}

const publicationFrameStringBytes = (value: string | undefined): Uint8Array => {
  if (!value) {
    return new Uint8Array()
  }

  if (isWellFormedPublicationFrameString(value)) {
    const utf8 = publicationFrameTextEncoder.encode(value)
    const encoded = new Uint8Array(1 + utf8.byteLength)

    encoded[0] = PUBLICATION_FRAME_STRING_UTF8
    encoded.set(utf8, 1)

    return encoded
  }

  const encoded = new Uint8Array(1 + value.length * 2)

  encoded[0] = PUBLICATION_FRAME_STRING_UTF16
  for (let index = 0; index < value.length; index += 1) {
    const code = value.charCodeAt(index)

    encoded[1 + index * 2] = code & 0xff
    encoded[2 + index * 2] = code >>> 8
  }

  return encoded
}

const decodePublicationFrameString = (bytes: Uint8Array): string => {
  if (bytes.byteLength === 0) {
    return ''
  }

  const encoding = bytes[0]
  const valueBytes = bytes.subarray(1)

  if (encoding === PUBLICATION_FRAME_STRING_UTF8) {
    return publicationFrameTextDecoder.decode(valueBytes)
  }

  if (
    encoding !== PUBLICATION_FRAME_STRING_UTF16 ||
    valueBytes.byteLength % 2 !== 0
  ) {
    throw new TypeError(
      '[collaboration] invalid publication frame string encoding'
    )
  }

  let value = ''
  const codeUnits = new Uint16Array(Math.min(valueBytes.byteLength / 2, 8_192))

  for (
    let byteOffset = 0;
    byteOffset < valueBytes.byteLength;
    byteOffset += codeUnits.length * 2
  ) {
    const chunkLength = Math.min(
      codeUnits.length,
      (valueBytes.byteLength - byteOffset) / 2
    )

    for (let index = 0; index < chunkLength; index += 1) {
      const sourceOffset = byteOffset + index * 2

      codeUnits[index] =
        (valueBytes[sourceOffset] ?? 0) |
        ((valueBytes[sourceOffset + 1] ?? 0) << 8)
    }

    value += String.fromCharCode(...codeUnits.subarray(0, chunkLength))
  }

  if (isWellFormedPublicationFrameString(value)) {
    throw new TypeError(
      '[collaboration] non-canonical publication frame string encoding'
    )
  }

  return value
}

const publicationFrameId = (
  messageType: PublicationFrameMessageType,
  requestId: string | undefined,
  fromActorId: string | undefined,
  publicationId: string,
  publicationIndex: number,
  chunkIndex: number,
  sequence: number
): string => {
  let identityKind = 'anonymous'

  if (requestId !== undefined) {
    identityKind = 'request'
  } else if (fromActorId !== undefined) {
    identityKind = 'actor'
  }

  const identity = requestId ?? fromActorId ?? ''

  const lengthPrefixed = (value: string): string =>
    `${String(value.length)}:${value}`

  return [
    messageType,
    identityKind,
    lengthPrefixed(identity),
    lengthPrefixed(publicationId),
    publicationIndex,
    chunkIndex,
    sequence
  ].join('|')
}

const buildPublicationFrame = (
  header: Omit<
    PublicationFrameHeader,
    'frameByteLength' | 'frameId' | 'payloadByteLength' | 'version'
  >,
  payload: PublicationPayloadChunk
): ArrayBuffer => {
  const requestIdBytes = publicationFrameStringBytes(header.requestId)
  const publicationIdBytes = publicationFrameStringBytes(header.publicationId)
  const fromActorIdBytes = publicationFrameStringBytes(header.fromActorId)
  const headerByteLength =
    PUBLICATION_FRAME_FIXED_HEADER_BYTES +
    requestIdBytes.byteLength +
    publicationIdBytes.byteLength +
    fromActorIdBytes.byteLength
  const bytes = new Uint8Array(headerByteLength + payload.byteLength)

  bytes.set(PUBLICATION_FRAME_MAGIC, 0)
  bytes[PUBLICATION_FRAME_VERSION_OFFSET] = PUBLICATION_FRAME_VERSION
  bytes[PUBLICATION_FRAME_VERSION_OFFSET + 1] =
    publicationFrameKinds[header.messageType]
  const view = new DataView(bytes.buffer)

  view.setUint32(8, headerByteLength, true)
  view.setUint32(12, payload.byteLength, true)
  view.setUint32(16, header.publicationIndex, true)
  view.setUint32(20, header.publicationCount, true)
  view.setUint32(24, header.chunkIndex, true)
  view.setUint32(28, header.chunkCount, true)
  view.setUint32(32, requestIdBytes.byteLength, true)
  view.setUint32(36, publicationIdBytes.byteLength, true)
  view.setUint32(40, fromActorIdBytes.byteLength, true)
  view.setBigUint64(44, BigInt(header.sequence), true)
  let offset = PUBLICATION_FRAME_FIXED_HEADER_BYTES

  bytes.set(requestIdBytes, offset)
  offset += requestIdBytes.byteLength
  bytes.set(publicationIdBytes, offset)
  offset += publicationIdBytes.byteLength
  bytes.set(fromActorIdBytes, offset)
  offset = headerByteLength
  payload.segments.forEach((segment) => {
    bytes.set(segment, offset)
    offset += segment.byteLength
  })
  if (offset !== bytes.byteLength) {
    throw new TypeError('[collaboration] publication frame length mismatch')
  }

  return bytes.buffer
}

const inspectPublicationFrame = (
  input: ArrayBuffer | ArrayBufferView
): PublicationFrameHeader & { readonly payloadOffset: number } => {
  const bytes = asPublicationFrameBytes(input)

  if (bytes.byteLength < PUBLICATION_FRAME_FIXED_HEADER_BYTES) {
    throw new TypeError('[collaboration] truncated publication frame header')
  }

  if (PUBLICATION_FRAME_MAGIC.some((byte, index) => bytes[index] !== byte)) {
    throw new TypeError('[collaboration] invalid publication frame marker')
  }

  const version = bytes[PUBLICATION_FRAME_VERSION_OFFSET]

  if (version !== PUBLICATION_FRAME_VERSION) {
    throw new TypeError(
      `[collaboration] unsupported publication frame version: ${String(version)}`
    )
  }

  const messageType = publicationFrameMessageTypeFromCode(
    bytes[PUBLICATION_FRAME_VERSION_OFFSET + 1] ?? -1
  )

  if (!messageType) {
    throw new TypeError('[collaboration] invalid publication frame kind')
  }

  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
  const headerByteLength = view.getUint32(8, true)
  const payloadByteLength = view.getUint32(12, true)
  const publicationIndex = view.getUint32(16, true)
  const publicationCount = view.getUint32(20, true)
  const chunkIndex = view.getUint32(24, true)
  const chunkCount = view.getUint32(28, true)
  const requestIdByteLength = view.getUint32(32, true)
  const publicationIdByteLength = view.getUint32(36, true)
  const fromActorIdByteLength = view.getUint32(40, true)
  const sequenceBigInt = view.getBigUint64(44, true)

  if (sequenceBigInt > BigInt(Number.MAX_SAFE_INTEGER)) {
    throw new TypeError('[collaboration] invalid publication sequence')
  }

  const sequence = Number(sequenceBigInt)
  const expectedHeaderByteLength =
    PUBLICATION_FRAME_FIXED_HEADER_BYTES +
    requestIdByteLength +
    publicationIdByteLength +
    fromActorIdByteLength

  if (
    headerByteLength !== expectedHeaderByteLength ||
    headerByteLength > bytes.byteLength
  ) {
    throw new TypeError('[collaboration] truncated publication frame header')
  }

  const expectedFrameByteLength = headerByteLength + payloadByteLength

  if (expectedFrameByteLength > bytes.byteLength) {
    throw new TypeError('[collaboration] truncated publication frame payload')
  }

  if (expectedFrameByteLength < bytes.byteLength) {
    throw new TypeError('[collaboration] trailing publication frame data')
  }

  if (
    publicationCount === 0 ||
    publicationIndex >= publicationCount ||
    chunkCount === 0 ||
    chunkIndex >= chunkCount ||
    payloadByteLength === 0
  ) {
    throw new TypeError('[collaboration] invalid publication frame metadata')
  }

  let offset = PUBLICATION_FRAME_FIXED_HEADER_BYTES

  const decodeHeaderString = (byteLength: number): string => {
    const decoded = decodePublicationFrameString(
      bytes.subarray(offset, offset + byteLength)
    )

    offset += byteLength

    return decoded
  }

  const requestId = decodeHeaderString(requestIdByteLength)
  const publicationId = decodeHeaderString(publicationIdByteLength)
  const fromActorId = decodeHeaderString(fromActorIdByteLength)
  const clientFrame =
    messageType === CollaborationMessageTypes.SEND_PUBLICATION ||
    messageType === CollaborationMessageTypes.SEND_PUBLICATIONS

  const hasPublicationIdentity = isNonBlankString(publicationId)
  const hasInvalidRequestIdentity =
    hasPublicationIdentity &&
    ((clientFrame && !isNonBlankString(requestId)) ||
      (!clientFrame && requestId.length > 0))
  const hasInvalidSenderIdentity =
    hasPublicationIdentity &&
    !hasInvalidRequestIdentity &&
    (clientFrame
      ? fromActorId.length !== 0 || sequence !== 0
      : !isNonBlankString(fromActorId) || !isPositiveInteger(sequence))

  if (
    !hasPublicationIdentity ||
    hasInvalidRequestIdentity ||
    hasInvalidSenderIdentity
  ) {
    throw new TypeError('[collaboration] invalid publication frame identity')
  }

  return {
    version,
    messageType,
    ...(requestId ? { requestId } : {}),
    ...(fromActorId ? { fromActorId } : {}),
    publicationId,
    publicationIndex,
    publicationCount,
    chunkIndex,
    chunkCount,
    sequence,
    payloadByteLength,
    frameByteLength: bytes.byteLength,
    frameId: publicationFrameId(
      messageType,
      requestId || undefined,
      fromActorId || undefined,
      publicationId,
      publicationIndex,
      chunkIndex,
      sequence
    ),
    payloadOffset: headerByteLength
  }
}

export const inspectPublicationFrameHeader = (
  input: ArrayBuffer | ArrayBufferView
): PublicationFrameHeader => {
  const { payloadOffset: _payloadOffset, ...header } =
    inspectPublicationFrame(input)

  return header
}

export const isPublicationFrame = (
  input: ArrayBuffer | ArrayBufferView
): boolean => {
  const bytes = asPublicationFrameBytes(input)

  return (
    bytes.byteLength >= PUBLICATION_FRAME_MAGIC.byteLength &&
    PUBLICATION_FRAME_MAGIC.every((byte, index) => bytes[index] === byte)
  )
}

const publicationMessageParts = (
  message: PublicationFrameMessage
): {
  readonly messageType: PublicationFrameMessageType
  readonly requestId?: string
  readonly fromActorId?: string
  readonly publications: readonly SharedPublication[]
  readonly sequences: readonly number[]
} => {
  switch (message.type) {
    case CollaborationMessageTypes.SEND_PUBLICATION:
      return {
        messageType: message.type,
        requestId: message.requestId,
        publications: [message.publication],
        sequences: [0]
      }
    case CollaborationMessageTypes.SEND_PUBLICATIONS:
      return {
        messageType: message.type,
        requestId: message.requestId,
        publications: message.publications,
        sequences: message.publications.map(() => 0)
      }
    case CollaborationMessageTypes.PUBLICATION:
      return {
        messageType: message.type,
        fromActorId: message.fromActorId,
        publications: [message.publication],
        sequences: [message.sequence]
      }
    case CollaborationMessageTypes.PUBLICATIONS:
      return {
        messageType: message.type,
        fromActorId: message.fromActorId,
        publications: message.publications,
        sequences: message.sequences
      }
  }
}

const publicationWireMetadata = (
  publication: SharedPublication
): PublicationWireMetadata => ({
  artifactId: publication.artifactId,
  transactionId: publication.transactionId,
  origin: publication.origin,
  mode: publication.mode,
  ...(publication.compensatesPublicationId
    ? { compensatesPublicationId: publication.compensatesPublicationId }
    : {})
})

const publicationFrameHeaderByteLength = (
  requestId: string | undefined,
  publicationId: string,
  fromActorId: string | undefined
): number =>
  PUBLICATION_FRAME_FIXED_HEADER_BYTES +
  publicationFrameStringBytes(requestId).byteLength +
  publicationFrameStringBytes(publicationId).byteLength +
  publicationFrameStringBytes(fromActorId).byteLength

interface PublicationPayloadChunk {
  readonly byteLength: number
  readonly segments: readonly Uint8Array[]
}

const encodePublicationPayloadChunks = (
  publication: SharedPublication,
  softTargetBytes: number,
  headerByteLength: number
): readonly PublicationPayloadChunk[] => {
  const units = publication.slices.flatMap((slice) =>
    slice.batches.flatMap((batch) => batch.deliveries)
  )

  if (units.length === 0) {
    throw new TypeError('[collaboration] publication has no wire deliveries')
  }

  const metadataEncoding = prepareCompactBinaryEncoding({
    ...publicationWireMetadata(publication),
    slices: publication.slices.map((slice) => ({
      sliceId: slice.sliceId,
      orderedIds: slice.orderedIds,
      batches: slice.batches.map((batch) => ({
        batchId: batch.batchId,
        channel: batch.channel,
        deliveryCount: batch.deliveries.length
      }))
    }))
  })
  const metadata = encodePreparedCompactBinary(metadataEncoding)
  const encodedUnits = units.map((unit) => {
    const unitEncoding = prepareCompactBinaryEncoding(unit)

    return encodePreparedCompactBinary(unitEncoding)
  })
  const prefixByteLength = PUBLICATION_PAYLOAD_FIXED_BYTES + metadata.byteLength
  const payloadByteLength = encodedUnits.reduce(
    (total, unit) =>
      total + PUBLICATION_PAYLOAD_UNIT_LENGTH_BYTES + unit.byteLength,
    prefixByteLength
  )

  if (
    !Number.isSafeInteger(payloadByteLength) ||
    payloadByteLength > 0xffff_ffff
  ) {
    throw new TypeError(
      '[collaboration] publication payload exceeds wire range'
    )
  }

  const prefix = new Uint8Array(prefixByteLength)

  prefix.set(PUBLICATION_PAYLOAD_MAGIC, 0)
  prefix[4] = PUBLICATION_PAYLOAD_VERSION
  const prefixView = new DataView(prefix.buffer)

  prefixView.setUint32(8, metadata.byteLength, true)
  prefixView.setUint32(12, encodedUnits.length, true)
  prefix.set(metadata, PUBLICATION_PAYLOAD_FIXED_BYTES)
  const items = encodedUnits.map((unit) => {
    const length = new Uint8Array(PUBLICATION_PAYLOAD_UNIT_LENGTH_BYTES)

    new DataView(length.buffer).setUint32(0, unit.byteLength, true)

    return {
      byteLength: length.byteLength + unit.byteLength,
      segments: [length, unit] as const
    }
  })
  const onlyItem = items[0]

  if (onlyItem && items.length === 1) {
    return [
      {
        byteLength: payloadByteLength,
        segments: [prefix, ...onlyItem.segments]
      }
    ]
  }

  const payloadCapacity = Math.max(1, softTargetBytes - headerByteLength)
  const chunks: PublicationPayloadChunk[] = []
  let currentByteLength = 0
  let currentSegments: Uint8Array[] = []

  const flush = (): void => {
    if (currentByteLength === 0) {
      return
    }

    chunks.push({
      byteLength: currentByteLength,
      segments: currentSegments
    })
    currentByteLength = 0
    currentSegments = []
  }

  let prefixOffset = 0

  while (prefixOffset < prefix.byteLength) {
    const consumed = Math.min(
      payloadCapacity - currentByteLength,
      prefix.byteLength - prefixOffset
    )

    currentSegments.push(prefix.subarray(prefixOffset, prefixOffset + consumed))
    prefixOffset += consumed
    currentByteLength += consumed
    if (currentByteLength === payloadCapacity) {
      flush()
    }
  }

  for (const item of items) {
    if (
      currentByteLength > 0 &&
      currentByteLength + item.byteLength > payloadCapacity
    ) {
      flush()
    }

    if (item.byteLength > payloadCapacity) {
      flush()
      chunks.push(item)
      continue
    }

    currentSegments.push(...item.segments)
    currentByteLength += item.byteLength
  }

  flush()
  if (
    chunks.length === 0 ||
    chunks.some(
      ({ byteLength, segments }) =>
        byteLength <= 0 ||
        segments.reduce(
          (segmentBytes, segment) => segmentBytes + segment.byteLength,
          0
        ) !== byteLength
    ) ||
    chunks.reduce((total, chunk) => total + chunk.byteLength, 0) !==
      payloadByteLength
  ) {
    throw new TypeError('[collaboration] invalid publication frame ranges')
  }

  return chunks
}

export const encodePublicationMessageFrames = (
  message: PublicationFrameMessage,
  options: EncodePublicationMessageFramesOptions = {}
): readonly ArrayBuffer[] => {
  const { messageType, requestId, fromActorId, publications, sequences } =
    publicationMessageParts(message)

  if (publications.length === 0) {
    throw new TypeError('[collaboration] invalid shared publication')
  }

  if (
    sequences.length !== publications.length ||
    sequences.some((sequence) =>
      requestId ? sequence !== 0 : !isPositiveInteger(sequence)
    )
  ) {
    throw new TypeError('[collaboration] invalid publication sequence')
  }

  const publicationIds = new Set<string>()

  for (const publication of publications) {
    if (publicationIds.has(publication.publicationId)) {
      throw new TypeError('[collaboration] duplicate publication identity')
    }

    publicationIds.add(publication.publicationId)
  }

  const softTargetBytes =
    options.softTargetBytes ?? PUBLICATION_FRAME_DEFAULT_SOFT_TARGET_BYTES

  if (!Number.isSafeInteger(softTargetBytes) || softTargetBytes <= 0) {
    throw new TypeError('[collaboration] invalid publication frame target')
  }

  return publications.flatMap((publication, publicationIndex) => {
    const headerByteLength = publicationFrameHeaderByteLength(
      requestId,
      publication.publicationId,
      fromActorId
    )
    const payloads = encodePublicationPayloadChunks(
      publication,
      softTargetBytes,
      headerByteLength
    )

    return payloads.map((payload, chunkIndex) =>
      buildPublicationFrame(
        {
          messageType,
          ...(requestId ? { requestId } : {}),
          ...(fromActorId ? { fromActorId } : {}),
          publicationId: publication.publicationId,
          publicationIndex,
          publicationCount: publications.length,
          chunkIndex,
          chunkCount: payloads.length,
          sequence: sequences[publicationIndex] as number
        },
        payload
      )
    )
  })
}

const isPublicationWireBatchMetadata = (
  value: unknown
): value is PublicationWireBatchMetadata =>
  isRecord(value) &&
  hasExactOwnKeys(value, ['batchId', 'sliceId', 'orderedIds', 'channel']) &&
  isNonBlankString(value.batchId) &&
  isNonBlankString(value.sliceId) &&
  isStringArray(value.orderedIds) &&
  hasUniqueStrings(value.orderedIds) &&
  isNonBlankString(value.channel)

const isPublicationWireMetadata = (
  value: unknown
): value is PublicationWireMetadata =>
  isRecord(value) &&
  hasExactOwnKeys(
    value,
    ['artifactId', 'transactionId', 'origin', 'mode'],
    ['compensatesPublicationId']
  ) &&
  isNonBlankString(value.artifactId) &&
  isPositiveInteger(value.transactionId) &&
  sharedPublicationOrigins.has(value.origin as SharedPublication['origin']) &&
  (value.mode === 'atomic' || value.mode === 'progressive') &&
  (Object.prototype.hasOwnProperty.call(value, 'compensatesPublicationId')
    ? value.origin === 'rollback-compensation' &&
      isNonBlankString(value.compensatesPublicationId)
    : value.origin !== 'rollback-compensation')

const isPublicationWireUnit = (
  value: unknown,
  metadata: PublicationWireMetadata
): value is PublicationWireUnit =>
  isRecord(value) &&
  hasExactOwnKeys(value, ['batch', 'delivery']) &&
  isPublicationWireBatchMetadata(value.batch) &&
  isSharedPublicationDelivery(value.delivery) &&
  hasValidCompensationCorrelation(
    value.batch.channel,
    metadata.origin,
    value.delivery
  )

interface MutablePublicationBatch {
  readonly metadata: PublicationWireBatchMetadata
  readonly deliveries: SharedPublicationDelivery[]
}

interface MutablePublicationSlice {
  readonly sliceId: string
  readonly orderedIds: readonly string[]
  readonly batches: MutablePublicationBatch[]
}

const rebuildPublication = (
  publicationId: string,
  chunks: readonly PublicationWireChunk[]
): SharedPublication => {
  const first = chunks[0]

  if (!first) {
    throw new TypeError('[collaboration] missing publication frame chunks')
  }

  if (
    chunks.some(
      (chunk) =>
        chunk.artifactId !== first.artifactId ||
        chunk.transactionId !== first.transactionId ||
        chunk.origin !== first.origin ||
        chunk.mode !== first.mode ||
        chunk.compensatesPublicationId !== first.compensatesPublicationId
    )
  ) {
    throw new TypeError('[collaboration] inconsistent publication frame chunks')
  }

  const slices: MutablePublicationSlice[] = []
  const slicesById = new Map<string, MutablePublicationSlice>()
  const batchesById = new Map<string, MutablePublicationBatch>()

  chunks
    .flatMap(({ units }) => units)
    .forEach(({ batch, delivery }) => {
      const existing = batchesById.get(batch.batchId)

      if (existing) {
        const currentSlice = slices[slices.length - 1]

        if (
          currentSlice?.batches[currentSlice.batches.length - 1] !== existing
        ) {
          throw new TypeError(
            '[collaboration] non-contiguous publication batch chunks'
          )
        }

        if (!areJsonTransportValuesEqual(existing.metadata, batch)) {
          throw new TypeError(
            '[collaboration] inconsistent publication batch chunks'
          )
        }

        existing.deliveries.push(delivery)

        return
      }

      let slice = slicesById.get(batch.sliceId)

      if (slice) {
        if (
          slices[slices.length - 1] !== slice ||
          !areJsonTransportValuesEqual(slice.orderedIds, batch.orderedIds)
        ) {
          throw new TypeError(
            '[collaboration] inconsistent publication slice chunks'
          )
        }
      } else {
        slice = {
          sliceId: batch.sliceId,
          orderedIds: batch.orderedIds,
          batches: []
        }
        slicesById.set(batch.sliceId, slice)
        slices.push(slice)
      }

      const created = { metadata: batch, deliveries: [delivery] }

      batchesById.set(batch.batchId, created)
      slice.batches.push(created)
    })
  const rebuiltSlices: SharedPublicationSlice[] = slices.map((slice) => ({
    sliceId: slice.sliceId,
    orderedIds: slice.orderedIds,
    batches: slice.batches.map(({ metadata, deliveries }) => ({
      batchId: metadata.batchId,
      channel: metadata.channel,
      deliveries
    }))
  }))

  return {
    publicationId,
    artifactId: first.artifactId,
    transactionId: first.transactionId,
    origin: first.origin,
    mode: first.mode,
    slices: rebuiltSlices,
    ...(first.compensatesPublicationId
      ? { compensatesPublicationId: first.compensatesPublicationId }
      : {})
  }
}

interface DecodedPublicationFramePart {
  readonly header: ReturnType<typeof inspectPublicationFrame>
  readonly payload: Uint8Array
}

const decodePublicationWirePayload = (
  bytes: Uint8Array
): PublicationWireChunk => {
  if (bytes.byteLength < PUBLICATION_PAYLOAD_FIXED_BYTES) {
    throw new TypeError('[collaboration] truncated publication wire payload')
  }

  if (PUBLICATION_PAYLOAD_MAGIC.some((byte, index) => bytes[index] !== byte)) {
    throw new TypeError('[collaboration] invalid publication wire payload')
  }

  const payloadVersion = bytes[4]

  if (payloadVersion !== 1 && payloadVersion !== PUBLICATION_PAYLOAD_VERSION) {
    throw new TypeError(
      `[collaboration] unsupported publication payload version: ${String(bytes[4])}`
    )
  }

  if (bytes[5] !== 0 || bytes[6] !== 0 || bytes[7] !== 0) {
    throw new TypeError('[collaboration] invalid publication wire payload')
  }

  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
  const metadataByteLength = view.getUint32(8, true)
  const unitCount = view.getUint32(12, true)

  if (metadataByteLength === 0 || unitCount === 0) {
    throw new TypeError('[collaboration] invalid publication wire payload')
  }

  let offset = PUBLICATION_PAYLOAD_FIXED_BYTES
  const metadataEnd = offset + metadataByteLength

  if (metadataEnd > bytes.byteLength) {
    throw new TypeError('[collaboration] truncated publication wire metadata')
  }

  // Each unit needs its length prefix and at least one encoded byte. Bound the
  // layout before expanding counts from an untrusted transport envelope.
  if (
    unitCount >
    Math.floor(
      (bytes.byteLength - metadataEnd) /
        (PUBLICATION_PAYLOAD_UNIT_LENGTH_BYTES + 1)
    )
  ) {
    throw new TypeError(
      '[collaboration] invalid publication wire delivery count'
    )
  }

  const decodedMetadata = decodeCompactBinary(
    bytes.subarray(offset, metadataEnd)
  )
  const indexedBatches: PublicationWireBatchMetadata[] = []
  let metadata: unknown = decodedMetadata

  if (payloadVersion === 2) {
    if (!isRecord(decodedMetadata)) {
      throw new TypeError('[collaboration] invalid publication wire metadata')
    }

    const { slices, ...base } = decodedMetadata

    metadata = base
    if (!Array.isArray(slices) || slices.length === 0) {
      throw new TypeError('[collaboration] invalid publication wire layout')
    }

    const sliceIds = new Set<string>()
    const batchIds = new Set<string>()

    for (const slice of slices) {
      if (
        !isRecord(slice) ||
        !hasExactOwnKeys(slice, ['sliceId', 'orderedIds', 'batches']) ||
        !isNonBlankString(slice.sliceId) ||
        sliceIds.has(slice.sliceId) ||
        !isStringArray(slice.orderedIds) ||
        !hasUniqueStrings(slice.orderedIds) ||
        !Array.isArray(slice.batches) ||
        slice.batches.length === 0
      ) {
        throw new TypeError('[collaboration] invalid publication wire layout')
      }

      sliceIds.add(slice.sliceId)
      for (const batch of slice.batches) {
        if (
          !isRecord(batch) ||
          !hasExactOwnKeys(batch, ['batchId', 'channel', 'deliveryCount']) ||
          !isNonBlankString(batch.batchId) ||
          batchIds.has(batch.batchId) ||
          !isNonBlankString(batch.channel) ||
          !isPositiveInteger(batch.deliveryCount) ||
          batch.deliveryCount > unitCount - indexedBatches.length
        ) {
          throw new TypeError('[collaboration] invalid publication wire layout')
        }

        batchIds.add(batch.batchId)
        const batchMetadata = {
          batchId: batch.batchId,
          channel: batch.channel,
          sliceId: slice.sliceId,
          orderedIds: slice.orderedIds
        }

        for (let index = 0; index < batch.deliveryCount; index += 1) {
          indexedBatches.push(batchMetadata)
        }
      }
    }

    if (indexedBatches.length !== unitCount) {
      throw new TypeError(
        '[collaboration] invalid publication wire delivery count'
      )
    }
  }

  if (!isPublicationWireMetadata(metadata)) {
    throw new TypeError('[collaboration] invalid publication wire metadata')
  }

  offset = metadataEnd
  const units: PublicationWireUnit[] = []

  for (let index = 0; index < unitCount; index += 1) {
    if (offset + PUBLICATION_PAYLOAD_UNIT_LENGTH_BYTES > bytes.byteLength) {
      throw new TypeError('[collaboration] truncated publication wire unit')
    }

    const unitByteLength = view.getUint32(offset, true)

    offset += PUBLICATION_PAYLOAD_UNIT_LENGTH_BYTES
    const unitEnd = offset + unitByteLength

    if (unitByteLength === 0 || unitEnd > bytes.byteLength) {
      throw new TypeError('[collaboration] truncated publication wire unit')
    }

    const decodedUnit = decodeCompactBinary(bytes.subarray(offset, unitEnd))
    let unit: PublicationWireUnit

    if (payloadVersion === 1) {
      if (!isPublicationWireUnit(decodedUnit, metadata)) {
        throw new TypeError('[collaboration] invalid publication wire unit')
      }

      unit = decodedUnit
    } else {
      if (
        !isSharedPublicationDelivery(decodedUnit) ||
        !indexedBatches[index] ||
        !hasValidCompensationCorrelation(
          indexedBatches[index].channel,
          metadata.origin,
          decodedUnit
        )
      ) {
        throw new TypeError('[collaboration] invalid publication wire unit')
      }

      unit = { batch: indexedBatches[index], delivery: decodedUnit }
    }

    if (!unit.batch) {
      throw new TypeError('[collaboration] invalid publication wire unit')
    }

    units.push(unit)
    offset = unitEnd
  }

  if (offset !== bytes.byteLength) {
    throw new TypeError('[collaboration] trailing publication wire payload')
  }

  return { ...metadata, units }
}

const decodePublicationFrameParts = (
  inputs: readonly (ArrayBuffer | ArrayBufferView)[]
): readonly DecodedPublicationFramePart[] =>
  inputs.map((input) => {
    const header = inspectPublicationFrame(input)
    const bytes = asPublicationFrameBytes(input)
    const payload = bytes.subarray(
      header.payloadOffset,
      header.payloadOffset + header.payloadByteLength
    )

    return { header, payload }
  })

export interface DecodedPublicationFrame {
  readonly header: PublicationFrameHeader
  readonly publication: SharedPublication
}

const decodePublicationFromParts = (
  decoded: readonly DecodedPublicationFramePart[]
): DecodedPublicationFrame => {
  const first = decoded[0]

  if (
    !first ||
    decoded.length !== first.header.chunkCount ||
    decoded.some(
      ({ header }, chunkIndex) =>
        header.messageType !== first.header.messageType ||
        header.requestId !== first.header.requestId ||
        header.fromActorId !== first.header.fromActorId ||
        header.publicationId !== first.header.publicationId ||
        header.publicationIndex !== first.header.publicationIndex ||
        header.publicationCount !== first.header.publicationCount ||
        header.chunkCount !== first.header.chunkCount ||
        header.sequence !== first.header.sequence ||
        header.chunkIndex !== chunkIndex
    )
  ) {
    throw new TypeError('[collaboration] missing publication frame chunks')
  }

  const payloadByteLength = decoded.reduce(
    (total, { payload }) => total + payload.byteLength,
    0
  )

  if (!Number.isSafeInteger(payloadByteLength) || payloadByteLength === 0) {
    throw new TypeError('[collaboration] invalid publication frame payload')
  }

  const payload = new Uint8Array(payloadByteLength)
  let payloadOffset = 0

  for (const part of decoded) {
    payload.set(part.payload, payloadOffset)
    payloadOffset += part.payload.byteLength
  }

  const chunk = decodePublicationWirePayload(payload)
  const { payloadOffset: _payloadOffset, ...header } = first.header

  return {
    header,
    publication: rebuildPublication(first.header.publicationId, [chunk])
  }
}

export const decodePublicationFramePublication = (
  inputs: readonly (ArrayBuffer | ArrayBufferView)[]
): DecodedPublicationFrame => {
  if (inputs.length === 0) {
    throw new TypeError('[collaboration] missing publication frame chunks')
  }

  return decodePublicationFromParts(decodePublicationFrameParts(inputs))
}

export const decodePublicationMessageFrames = (
  inputs: readonly (ArrayBuffer | ArrayBufferView)[]
): PublicationFrameMessage => {
  if (inputs.length === 0) {
    throw new TypeError('[collaboration] missing publication frames')
  }

  const decoded = decodePublicationFrameParts(inputs)
  const first = decoded[0]

  if (!first) {
    throw new TypeError('[collaboration] missing publication frames')
  }

  if (
    decoded.some(
      ({ header }) =>
        header.messageType !== first.header.messageType ||
        header.requestId !== first.header.requestId ||
        header.fromActorId !== first.header.fromActorId ||
        header.publicationCount !== first.header.publicationCount
    )
  ) {
    throw new TypeError('[collaboration] inconsistent publication frames')
  }

  const publications: SharedPublication[] = []
  const sequences: number[] = []
  let cursor = 0

  for (
    let publicationIndex = 0;
    publicationIndex < first.header.publicationCount;
    publicationIndex += 1
  ) {
    const publicationFrames = decoded.slice(
      cursor,
      cursor + (decoded[cursor]?.header.chunkCount ?? 0)
    )
    const publicationHeader = publicationFrames[0]?.header

    if (
      !publicationHeader ||
      publicationHeader.publicationIndex !== publicationIndex ||
      publicationFrames.length !== publicationHeader.chunkCount ||
      publicationFrames.some(
        ({ header }, chunkIndex) =>
          header.publicationIndex !== publicationIndex ||
          header.publicationId !== publicationHeader.publicationId ||
          header.chunkCount !== publicationHeader.chunkCount ||
          header.sequence !== publicationHeader.sequence ||
          header.chunkIndex !== chunkIndex
      )
    ) {
      throw new TypeError('[collaboration] missing publication frame chunks')
    }

    publications.push(decodePublicationFromParts(publicationFrames).publication)
    sequences.push(publicationHeader.sequence)
    cursor += publicationFrames.length
  }

  if (cursor !== decoded.length) {
    throw new TypeError('[collaboration] trailing publication frames')
  }

  const publicationIds = new Set<string>()

  for (const publication of publications) {
    if (publicationIds.has(publication.publicationId)) {
      throw new TypeError('[collaboration] duplicate publication identity')
    }

    publicationIds.add(publication.publicationId)
  }

  switch (first.header.messageType) {
    case CollaborationMessageTypes.SEND_PUBLICATION:
      if (publications.length !== 1 || !first.header.requestId) {
        throw new TypeError('[collaboration] invalid publication request frame')
      }

      return {
        type: first.header.messageType,
        requestId: first.header.requestId,
        publication: publications[0] as SharedPublication
      }
    case CollaborationMessageTypes.SEND_PUBLICATIONS:
      if (!first.header.requestId) {
        throw new TypeError('[collaboration] invalid publication request frame')
      }

      return {
        type: first.header.messageType,
        requestId: first.header.requestId,
        publications
      }
    case CollaborationMessageTypes.PUBLICATION:
      if (publications.length !== 1) {
        throw new TypeError('[collaboration] invalid publication relay frame')
      }

      return {
        type: first.header.messageType,
        publication: publications[0] as SharedPublication,
        fromActorId: first.header.fromActorId as string,
        sequence: sequences[0] as number
      }
    case CollaborationMessageTypes.PUBLICATIONS:
      return {
        type: first.header.messageType,
        publications,
        fromActorId: first.header.fromActorId as string,
        sequences
      }
  }
}

export type EncodedCollaborationMessage = string | Uint8Array
export type EncodedCollaborationMessageInput =
  string | ArrayBuffer | ArrayBufferView

const collaborationControlMessageTypes = new Set<string>([
  CollaborationMessageTypes.HELLO,
  CollaborationMessageTypes.SEND_AWARENESS,
  CollaborationMessageTypes.FRAME_CONSUMED,
  CollaborationMessageTypes.PEER_APPLIED,
  CollaborationMessageTypes.BOOTSTRAP_CONSUMED,
  CollaborationMessageTypes.RESET_DOCUMENT,
  CollaborationMessageTypes.CONFIRM_PERSISTENCE,
  CollaborationMessageTypes.SOURCE_PUBLICATION_SETTLEMENT,
  CollaborationMessageTypes.SOURCE_FRAME_ADMITTED,
  CollaborationMessageTypes.SOURCE_PUBLICATION_PROPOSED,
  CollaborationMessageTypes.BOOTSTRAP_CHECKPOINT_TRANSFER,
  CollaborationMessageTypes.BOOTSTRAP_PAYLOAD_READY,
  CollaborationMessageTypes.BOOTSTRAP_CHECKPOINT_READY,
  CollaborationMessageTypes.READY,
  CollaborationMessageTypes.RESPONSE,
  CollaborationMessageTypes.AWARENESS,
  CollaborationMessageTypes.AWARENESS_DISCONNECT,
  CollaborationMessageTypes.FAILURE,
  CollaborationMessageTypes.CONNECTION_ERROR
])

export const encodeCollaborationControlMessage = (value: unknown): string => {
  if (!analyzeFiniteTransportValue(value)) {
    throw new TypeError(
      '[collaboration] control message contains a value that JSON cannot preserve'
    )
  }

  const encoded = JSON.stringify(value)

  if (encoded === undefined) {
    throw new TypeError(
      '[collaboration] control message contains a value that JSON cannot preserve'
    )
  }

  return encoded
}

export const decodeCollaborationControlMessage = (encoded: string): unknown =>
  decodeCompactJson(encoded)

export const encodeCollaborationMessage = (
  value: unknown
): EncodedCollaborationMessage => {
  if (
    isRecord(value) &&
    (value.type === CollaborationMessageTypes.SEND_PUBLICATION ||
      value.type === CollaborationMessageTypes.SEND_PUBLICATIONS ||
      value.type === CollaborationMessageTypes.PUBLICATION ||
      value.type === CollaborationMessageTypes.PUBLICATIONS)
  ) {
    const frames = encodePublicationMessageFrames(
      value as unknown as PublicationFrameMessage
    )
    const frame = frames[0]

    if (!frame || frames.length !== 1) {
      throw new TypeError(
        '[collaboration] publication message requires framed transport'
      )
    }

    return new Uint8Array(frame)
  }

  if (
    isRecord(value) &&
    typeof value.type === 'string' &&
    collaborationControlMessageTypes.has(value.type)
  ) {
    return encodeCollaborationControlMessage(value)
  }

  const analysis = analyzeFiniteTransportValue(value)

  if (!analysis) {
    throw new TypeError(
      '[collaboration] message contains a value that JSON cannot preserve'
    )
  }

  if (analysis.maximumDepth > MAX_RECURSIVE_JSON_TRANSPORT_DEPTH) {
    return encodeCompactBinary(value)
  }

  const plain = JSON.stringify(value)

  if (plain === undefined) {
    throw new TypeError(
      '[collaboration] message contains a value that JSON cannot preserve'
    )
  }

  const compactBinary = encodeCompactBinaryIfSmaller(value, plain)

  return compactBinary instanceof Uint8Array
    ? compactBinary
    : encodeCompactJsonIfSmaller(value, plain)
}

export const decodeCollaborationMessage = (
  encoded: EncodedCollaborationMessageInput
): unknown => {
  if (typeof encoded === 'string') {
    return decodeCollaborationControlMessage(encoded)
  }

  if (!isPublicationFrame(encoded)) {
    throw new TypeError(
      '[collaboration] binary collaboration message must be a publication frame'
    )
  }

  return decodePublicationMessageFrames([encoded])
}

const isProviderIdentity = (value: unknown): value is ProviderIdentity =>
  isRecord(value) &&
  isNonBlankString(value.documentId) &&
  isNonBlankString(value.roomId) &&
  isNonBlankString(value.actorId) &&
  (value.connectionMetadata === undefined || isRecord(value.connectionMetadata))

const isAwarenessMessage = (
  value: unknown
): value is ProviderAwarenessMessage =>
  isRecord(value) &&
  isNonBlankString(value.actorId) &&
  typeof value.clock === 'number' &&
  Number.isFinite(value.clock) &&
  Object.prototype.hasOwnProperty.call(value, 'state')

const isFailurePayload = (
  value: unknown
): value is CollaborationFailurePayload =>
  isRecord(value) &&
  isNonBlankString(value.code) &&
  isNonBlankString(value.message)

const isOptionalNonBlankString = (
  value: unknown
): value is string | undefined => value === undefined || isNonBlankString(value)

const isNonEmptyPublicationArray = (
  value: unknown
): value is readonly SharedPublication[] =>
  Array.isArray(value) &&
  value.length > 0 &&
  value.every((publication) => isSharedPublication(publication))

const parseDocumentSessionBootstrap = (
  value: unknown
): DocumentSessionBootstrap | undefined => {
  if (
    !isRecord(value) ||
    !Object.prototype.hasOwnProperty.call(value, 'checkpoint') ||
    value.checkpoint == null ||
    !isNonNegativeSafeInteger(value.documentGeneration) ||
    !isNonNegativeSafeInteger(value.durableSequence) ||
    !isNonNegativeSafeInteger(value.headSequence) ||
    value.headSequence < value.durableSequence ||
    !Array.isArray(value.pendingTail) ||
    value.pendingTail.length !== value.headSequence - value.durableSequence
  ) {
    return
  }

  const pendingTail: DocumentSessionBootstrapPublication[] = []

  for (let index = 0; index < value.pendingTail.length; index += 1) {
    const item = value.pendingTail[index]

    if (
      !isRecord(item) ||
      item.sequence !== value.durableSequence + index + 1 ||
      !isNonBlankString(item.publicationId) ||
      !Array.isArray(item.encodedPublicationFrames) ||
      item.encodedPublicationFrames.length === 0 ||
      !item.encodedPublicationFrames.every(isNonBlankString) ||
      !isNonBlankString(item.fromActorId)
    ) {
      return
    }

    pendingTail.push({
      sequence: item.sequence,
      publicationId: item.publicationId,
      encodedPublicationFrames: item.encodedPublicationFrames,
      fromActorId: item.fromActorId
    })
  }

  return {
    checkpoint: value.checkpoint,
    documentGeneration: value.documentGeneration,
    durableSequence: value.durableSequence,
    headSequence: value.headSequence,
    pendingTail
  }
}

export const parseCollaborationClientMessage = (
  value: unknown
): CollaborationClientMessage | undefined => {
  if (!isRecord(value) || !isNonBlankString(value.type)) {
    return
  }

  switch (value.type) {
    case CollaborationMessageTypes.HELLO:
      return isProviderIdentity(value.identity)
        ? { type: value.type, identity: value.identity }
        : undefined
    case CollaborationMessageTypes.SEND_PUBLICATION:
      return isNonBlankString(value.requestId) &&
        isSharedPublication(value.publication)
        ? {
            type: value.type,
            requestId: value.requestId,
            publication: value.publication
          }
        : undefined
    case CollaborationMessageTypes.SEND_PUBLICATIONS:
      return isNonBlankString(value.requestId) &&
        isNonEmptyPublicationArray(value.publications)
        ? {
            type: value.type,
            requestId: value.requestId,
            publications: value.publications
          }
        : undefined
    case CollaborationMessageTypes.SEND_AWARENESS:
      return isNonBlankString(value.requestId) &&
        isAwarenessMessage(value.message)
        ? {
            type: value.type,
            requestId: value.requestId,
            message: value.message
          }
        : undefined
    case CollaborationMessageTypes.FRAME_CONSUMED:
      return isNonBlankString(value.requestId) &&
        isNonBlankString(value.frameId) &&
        isNonBlankString(value.publicationId) &&
        isPositiveInteger(value.frameByteLength)
        ? {
            type: value.type,
            requestId: value.requestId,
            frameId: value.frameId,
            publicationId: value.publicationId,
            frameByteLength: value.frameByteLength
          }
        : undefined
    case CollaborationMessageTypes.PEER_APPLIED:
      return isNonBlankString(value.requestId) &&
        isNonBlankString(value.publicationId) &&
        isNonBlankString(value.fromActorId)
        ? {
            type: value.type,
            requestId: value.requestId,
            publicationId: value.publicationId,
            fromActorId: value.fromActorId
          }
        : undefined
    case CollaborationMessageTypes.BOOTSTRAP_CONSUMED:
      return isNonBlankString(value.requestId) &&
        isNonNegativeSafeInteger(value.headSequence)
        ? {
            type: value.type,
            requestId: value.requestId,
            headSequence: value.headSequence
          }
        : undefined
    case CollaborationMessageTypes.CONFIRM_PERSISTENCE:
      return isNonBlankString(value.requestId) &&
        isNonNegativeSafeInteger(value.sequence) &&
        isNonNegativeSafeInteger(value.documentGeneration)
        ? {
            type: value.type,
            requestId: value.requestId,
            sequence: value.sequence,
            documentGeneration: value.documentGeneration
          }
        : undefined
    case CollaborationMessageTypes.RESET_DOCUMENT:
      return isNonBlankString(value.requestId)
        ? {
            type: value.type,
            requestId: value.requestId
          }
        : undefined
    case CollaborationMessageTypes.SOURCE_PUBLICATION_SETTLEMENT:
      return isNonBlankString(value.requestId) && typeof value.ok === 'boolean'
        ? {
            type: value.type,
            requestId: value.requestId,
            ok: value.ok
          }
        : undefined
  }
}

export const parseCollaborationServerMessage = (
  value: unknown
): CollaborationServerMessage | undefined => {
  if (!isRecord(value) || !isNonBlankString(value.type)) {
    return
  }

  switch (value.type) {
    case CollaborationMessageTypes.BOOTSTRAP_CHECKPOINT_TRANSFER:
    case CollaborationMessageTypes.BOOTSTRAP_PAYLOAD_READY:
    case CollaborationMessageTypes.BOOTSTRAP_CHECKPOINT_READY:
      return hasExactOwnKeys(value, ['type']) ? { type: value.type } : undefined
    case CollaborationMessageTypes.READY: {
      const bootstrap = parseDocumentSessionBootstrap(value.bootstrap)

      return bootstrap ? { type: value.type, bootstrap } : undefined
    }

    case CollaborationMessageTypes.RESPONSE:
      if (!isNonBlankString(value.requestId) || typeof value.ok !== 'boolean') {
        return
      }

      if (value.ok) {
        const acceptedSequences = value.acceptedSequences
        const persistence = value.persistence

        if (
          persistence !== undefined &&
          (!isRecord(persistence) ||
            !isNonBlankString(persistence.documentId) ||
            !isNonNegativeSafeInteger(persistence.documentGeneration) ||
            !isNonNegativeSafeInteger(persistence.sequence) ||
            !isNonNegativeSafeInteger(persistence.durableSequence) ||
            persistence.durableSequence < persistence.sequence)
        ) {
          return undefined
        }

        if (
          Object.prototype.hasOwnProperty.call(value, 'acceptedSequences') &&
          !isContiguousPositiveIntegerArray(acceptedSequences)
        ) {
          return
        }

        return {
          type: value.type,
          requestId: value.requestId,
          ok: true,
          ...(persistence
            ? {
                persistence:
                  persistence as unknown as DocumentPersistenceReceipt
              }
            : {}),
          ...(isContiguousPositiveIntegerArray(acceptedSequences)
            ? { acceptedSequences }
            : {})
        }
      }

      if (!isFailurePayload(value.error)) {
        return
      }

      return {
        type: value.type,
        requestId: value.requestId,
        ok: false,
        error: value.error
      }
    case CollaborationMessageTypes.SOURCE_FRAME_ADMITTED:
      return isNonBlankString(value.requestId) &&
        isNonBlankString(value.frameId) &&
        isNonBlankString(value.publicationId) &&
        isPositiveInteger(value.frameByteLength)
        ? {
            type: value.type,
            requestId: value.requestId,
            frameId: value.frameId,
            publicationId: value.publicationId,
            frameByteLength: value.frameByteLength
          }
        : undefined
    case CollaborationMessageTypes.SOURCE_PUBLICATION_PROPOSED:
      return isNonBlankString(value.requestId) &&
        isStringArray(value.publicationIds) &&
        value.publicationIds.length > 0 &&
        hasUniqueStrings(value.publicationIds) &&
        isContiguousPositiveIntegerArray(value.sequences) &&
        value.publicationIds.length === value.sequences.length
        ? {
            type: value.type,
            requestId: value.requestId,
            publicationIds: value.publicationIds,
            sequences: value.sequences
          }
        : undefined
    case CollaborationMessageTypes.PUBLICATION:
      return isSharedPublication(value.publication) &&
        isNonBlankString(value.fromActorId) &&
        isPositiveInteger(value.sequence)
        ? {
            type: value.type,
            publication: value.publication,
            fromActorId: value.fromActorId,
            sequence: value.sequence
          }
        : undefined
    case CollaborationMessageTypes.PUBLICATIONS:
      return isNonEmptyPublicationArray(value.publications) &&
        isNonBlankString(value.fromActorId) &&
        isContiguousPositiveIntegerArray(value.sequences) &&
        value.sequences.length === value.publications.length
        ? {
            type: value.type,
            publications: value.publications,
            fromActorId: value.fromActorId,
            sequences: value.sequences
          }
        : undefined
    case CollaborationMessageTypes.AWARENESS:
      return isAwarenessMessage(value)
        ? {
            type: value.type,
            actorId: value.actorId,
            clock: value.clock,
            state: value.state
          }
        : undefined
    case CollaborationMessageTypes.AWARENESS_DISCONNECT:
      return isNonBlankString(value.actorId) && value.reason === 'disconnect'
        ? { type: value.type, actorId: value.actorId, reason: 'disconnect' }
        : undefined
    case CollaborationMessageTypes.FAILURE:
    case CollaborationMessageTypes.CONNECTION_ERROR:
      return isNonBlankString(value.code) &&
        isNonBlankString(value.message) &&
        isOptionalNonBlankString(value.publicationId)
        ? {
            type: value.type,
            code: value.code,
            message: value.message,
            ...(value.publicationId
              ? { publicationId: value.publicationId }
              : {})
          }
        : undefined
  }
}
