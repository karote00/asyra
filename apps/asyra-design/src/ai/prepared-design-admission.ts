import { AiActionExecutionError } from '@asyra/ai-agent-runtime'
import { isDesignGradient } from './design-fill'
import { TEXT_PROPERTY_SCHEMA } from '@asyra/preset'
import {
  DesignPreparationLimits as limits,
  DesignNodeTypes,
  isDesignContainerType,
  PREPARED_DESIGN_VERSION,
  PREPARED_DESIGN_DELIVERY_VERSION,
  PreparedVectorRecordFields,
  PreparedVectorPropertyNames,
  preparedPropertyLayout,
  type PreparedDesign
} from './prepared-design'

const record = (v: unknown): v is Record<string, unknown> =>
  typeof v === 'object' && v !== null && !Array.isArray(v)

function check(value: unknown): asserts value {
  if (!value) {
    throw new AiActionExecutionError('Prepared design is invalid.')
  }
}

const finite = (v: unknown, maximum = limits.dimension * (limits.depth + 2)) =>
  typeof v === 'number' && Number.isFinite(v) && Math.abs(v) <= maximum

const keysOnly = (v: Record<string, unknown>, keys: readonly string[]) =>
  Object.keys(v).every((k) => keys.includes(k))

const textFields = TEXT_PROPERTY_SCHEMA.fields.map((f) => f.key)

function validateVector(
  d: Record<string, unknown>,
  claim: (id: string) => void
): number {
  check(
    d.closed === true &&
      d.pointCoordinateSpace === 'workspace' &&
      d.fillRule === 'nonzero'
  )
  const { points, segments, networks } = d

  check(record(points) && record(segments) && record(networks))
  const pointKeys = Object.keys(points),
    segmentKeys = Object.keys(segments),
    networkKeys = Object.keys(networks)

  check(pointKeys.length > 0 && pointKeys.length <= limits.pathCommands)
  check(
    segmentKeys.length <= pointKeys.length &&
      networkKeys.length > 0 &&
      networkKeys.length <= pointKeys.length
  )
  const usedPoints = new Set<string>(),
    usedSegments = new Set<string>()

  for (const id of pointKeys) {
    claim(id)
    const p = points[id]

    check(
      record(p) &&
        p.id === id &&
        id.startsWith(`${d.id}-p-`) &&
        finite(p.x) &&
        finite(p.y)
    )
    if (p.kind === 'anchor') {
      check(
        keysOnly(p, ['id', 'kind', 'x', 'y', 'anchorType', 'handleMode']) &&
          p.anchorType === 'sharp' &&
          p.handleMode === 'none'
      )
    } else {
      check(
        p.kind === 'control' &&
          keysOnly(p, ['id', 'kind', 'x', 'y', 'controlForId', 'controlRole'])
      )
      check(
        typeof p.controlForId === 'string' &&
          (p.controlRole === 'in' || p.controlRole === 'out')
      )
    }
  }

  segmentKeys.forEach(claim)
  for (const id of networkKeys) {
    claim(id)
    const n = networks[id]

    check(
      record(n) &&
        n.id === id &&
        id.startsWith(`${d.id}-n-`) &&
        n.closed === true
    )
    check(keysOnly(n, ['id', 'pointIds', 'segmentIds', 'closed']))
    check(
      Array.isArray(n.pointIds) &&
        n.pointIds.length >= 2 &&
        Array.isArray(n.segmentIds) &&
        n.segmentIds.length === n.pointIds.length
    )
    for (let i = 0; i < n.pointIds.length; i++) {
      const startId = n.pointIds[i],
        endId = n.pointIds[(i + 1) % n.pointIds.length],
        segmentId = n.segmentIds[i]

      check(
        typeof startId === 'string' &&
          typeof endId === 'string' &&
          typeof segmentId === 'string'
      )
      const p = points[startId],
        s = segments[segmentId]

      check(record(p) && p.kind === 'anchor' && !usedPoints.has(startId))
      check(
        record(s) &&
          s.id === segmentId &&
          segmentId.startsWith(`${d.id}-s-`) &&
          !usedSegments.has(segmentId)
      )
      check(
        keysOnly(s, [
          'id',
          'startId',
          'endId',
          'outControlId',
          'inControlId'
        ]) &&
          s.startId === startId &&
          s.endId === endId
      )
      check((s.outControlId === null) === (s.inControlId === null))
      usedPoints.add(startId)
      usedSegments.add(segmentId)
      for (const [controlId, anchorId, role] of [
        [s.outControlId, startId, 'out'],
        [s.inControlId, endId, 'in']
      ]) {
        if (controlId === null) {
          continue
        }

        check(typeof controlId === 'string')
        const c = points[controlId]

        check(
          record(c) &&
            c.kind === 'control' &&
            c.controlForId === anchorId &&
            c.controlRole === role &&
            !usedPoints.has(controlId)
        )
        usedPoints.add(controlId)
      }
    }
  }

  check(
    usedPoints.size === pointKeys.length &&
      usedSegments.size === segmentKeys.length
  )

  return pointKeys.length
}

/** Restore derivable identities, then validate the complete canonical artifact. */
export function admitPreparedDesignDelivery(input: unknown): PreparedDesign {
  check(
    record(input) &&
      keysOnly(input, [
        'version',
        'rootId',
        'entries',
        'findings',
        'continuation'
      ])
  )
  check(input.version === PREPARED_DESIGN_DELIVERY_VERSION)
  check(
    Array.isArray(input.entries) &&
      input.entries.length > 0 &&
      input.entries.length <= limits.expandedNodes
  )
  const keyToId: Record<string, string> = Object.create(null)
  const networks: Record<string, unknown>[] = []
  const entries = input.entries.map((entry: unknown) => {
    check(
      record(entry) &&
        keysOnly(entry, ['key', 'parentId', 'descriptor']) &&
        record(entry.descriptor)
    )
    const descriptor = entry.descriptor

    check(typeof entry.key === 'string' && typeof descriptor.id === 'string')
    const names = descriptor.props

    check(
      Array.isArray(names) &&
        names.every((name) => typeof name === 'string') &&
        new Set(names).size === names.length
    )
    check(!Object.hasOwn(keyToId, entry.key))
    keyToId[entry.key] = descriptor.id
    const restored: Record<string, unknown> = {
      ...descriptor,
      props: Object.fromEntries(
        names.map((name) => [name, `${descriptor.id}-${name}`])
      )
    }

    if (descriptor.type === 'vector') {
      for (const field of PreparedVectorRecordFields) {
        const records = descriptor[field]

        check(record(records))
        restored[field] = Object.fromEntries(
          Object.entries(records).map(([key, value]) => {
            check(record(value) && !Object.hasOwn(value, 'id'))

            const node = { ...value, id: key }

            if (field === 'networks') {
              networks.push(node)
            }

            return [key, node]
          })
        )
      }
    }

    return { ...entry, descriptor: restored }
  })

  const design = {
    ...input,
    version: PREPARED_DESIGN_VERSION,
    entries,
    keyToId: { ...keyToId }
  }

  validatePreparedDesign(design)

  // Restoring the wire format already allocated the entries, property maps
  // and vector records. After validation only the nested arrays, materials
  // and document evidence still refer to sender-owned data.
  const snapshot = structuredClone({
    findings: design.findings,
    continuation: design.continuation,
    fills: entries.map(({ descriptor }) => descriptor.fills)
  })

  for (const [index, { descriptor }] of entries.entries()) {
    descriptor.fills = snapshot.fills[index]
    // Canonical admission requires both collections to be empty when present.
    if (Object.hasOwn(descriptor, 'children')) {
      descriptor.children = []
    }

    if (Object.hasOwn(descriptor, 'strokes')) {
      descriptor.strokes = []
    }
  }

  for (const network of networks) {
    network.pointIds = (network.pointIds as string[]).slice()
    network.segmentIds = (network.segmentIds as string[]).slice()
  }

  return {
    ...design,
    findings: snapshot.findings,
    ...(design.continuation && { continuation: snapshot.continuation })
  }
}

/** Canonical admission consumes prepared geometry without recomputing it. */
export function admitPreparedDesign(input: unknown): PreparedDesign {
  validatePreparedDesign(input)

  return structuredClone(input)
}

function validatePreparedDesign(
  input: unknown
): asserts input is PreparedDesign {
  check(
    record(input) &&
      keysOnly(input, [
        'version',
        'rootId',
        'entries',
        'keyToId',
        'findings',
        'continuation'
      ])
  )
  check(
    input.version === PREPARED_DESIGN_VERSION &&
      typeof input.rootId === 'string'
  )
  check(
    Array.isArray(input.entries) &&
      input.entries.length > 0 &&
      input.entries.length <= limits.expandedNodes
  )
  check(
    record(input.keyToId) &&
      Object.keys(input.keyToId).length === input.entries.length
  )
  check(
    Array.isArray(input.findings) &&
      input.findings.length <= limits.expandedNodes * 2
  )
  if (input.continuation !== undefined) {
    const continuation = input.continuation

    check(
      record(continuation) &&
        keysOnly(continuation, ['anchor']) &&
        record(continuation.anchor)
    )
    const anchor = continuation.anchor

    check(
      keysOnly(anchor, ['id', 'x', 'y', 'rotation']) &&
        typeof anchor.id === 'string' &&
        anchor.id.length > 0 &&
        anchor.id.length <= limits.identityLength &&
        finite(anchor.x) &&
        finite(anchor.y) &&
        (anchor.rotation === undefined ||
          finite(anchor.rotation, limits.dimension))
    )
    check(
      input.entries.length > 1 && input.entries[0]?.descriptor?.type === 'group'
    )
    check(
      input.entries
        .slice(1)
        .every(
          (entry: unknown) => record(entry) && entry.parentId === input.rootId
        )
    )
  }

  const parents = new Map<string, { type: string; depth: number }>(),
    semanticKeys = new Set<string>(),
    identities = new Set<string>(),
    fillIds = new Set<string>()
  let pointCount = 0,
    textCount = 0

  const claim = (id: unknown) => {
    check(
      typeof id === 'string' &&
        id.length > 0 &&
        id.length <= limits.identityLength &&
        !identities.has(id)
    )
    identities.add(id)
  }

  for (let index = 0; index < input.entries.length; index++) {
    const entry = input.entries[index]

    check(
      record(entry) &&
        keysOnly(entry, ['key', 'parentId', 'descriptor']) &&
        record(entry.descriptor)
    )
    const d = entry.descriptor

    check(
      typeof entry.key === 'string' &&
        entry.key.length > 0 &&
        entry.key.length <= 160 &&
        !semanticKeys.has(entry.key)
    )
    semanticKeys.add(entry.key)
    check(input.keyToId[entry.key] === d.id)
    claim(d.id)
    check(
      typeof d.type === 'string' &&
        DesignNodeTypes.some((type) => type === d.type)
    )
    check(
      typeof d.name === 'string' &&
        d.name.trim() &&
        d.name.length <= 160 &&
        d.lock === false &&
        d.visible === true
    )
    check(
      finite(d.x) &&
        finite(d.y) &&
        finite(d.width, limits.dimension) &&
        (d.type === 'group' ? Number(d.width) >= 0 : Number(d.width) > 0) &&
        finite(d.height, limits.dimension) &&
        (d.type === 'group' ? Number(d.height) >= 0 : Number(d.height) > 0)
    )
    let depth = 1

    if (index === 0) {
      check(
        entry.parentId === null &&
          isDesignContainerType(d.type) &&
          d.id === input.rootId
      )
    } else {
      check(typeof entry.parentId === 'string')
      const parent = parents.get(entry.parentId)

      check(
        parent &&
          isDesignContainerType(parent.type) &&
          parent.depth < limits.depth
      )
      depth = parent.depth + 1
    }

    const props = preparedPropertyLayout(d.type).names
    const fields = [
      'id',
      'type',
      'name',
      'x',
      'y',
      'width',
      'height',
      'visible',
      'lock',
      'props'
    ]

    if (d.type === 'oval') {
      fields.push('rotation')
      check(d.rotation === undefined || finite(d.rotation, limits.dimension))
    }

    if (d.type === 'text') {
      fields.push(...textFields)
      for (const f of TEXT_PROPERTY_SCHEMA.fields) {
        check(f.validate?.(d[f.key]))
      }

      textCount += String(d.text).length
      check(textCount <= limits.textCharacters)
    }

    fields.push('fills')
    check(Array.isArray(d.fills) && d.fills.length <= 1)
    if (d.type === 'group') {
      check(d.fills.length === 0)
    }

    for (const f of d.fills) {
      if (typeof f === 'string') {
        // Only prior definitions in this artifact may be shared. This admits
        // canonical child relationships, never duplicate descriptor IDs.
        check(fillIds.has(f))
        continue
      }

      check(
        record(f) &&
          keysOnly(f, [
            'id',
            'type',
            'kind',
            'color',
            'opacity',
            'visible',
            'colorFormat',
            'defaultColorFormat',
            'gradient'
          ])
      )
      check(
        f.id === `${d.id}-fill` &&
          f.type === 'fill' &&
          (f.kind === 'solid' || f.kind === 'gradient') &&
          f.opacity === 1 &&
          f.visible === true
      )
      check(
        typeof f.color === 'string' &&
          /^#[0-9a-f]{6}$/i.test(f.color) &&
          f.colorFormat === 'hex' &&
          f.defaultColorFormat === 'hex' &&
          (f.kind === 'solid'
            ? f.gradient === null
            : isDesignGradient(f.gradient))
      )
      claim(f.id)
      fillIds.add(f.id)
    }

    if (isDesignContainerType(d.type)) {
      fields.push('children')
      check(Array.isArray(d.children) && d.children.length === 0)
    }

    if (d.type !== 'frame' && d.type !== 'text') {
      fields.push('strokes')
      check(Array.isArray(d.strokes) && d.strokes.length === 0)
    }

    if (d.type === 'vector') {
      fields.push(...PreparedVectorPropertyNames)
      pointCount += validateVector(d, claim)

      check(pointCount <= limits.expandedPathCommands)
    }

    check(
      keysOnly(d, fields) &&
        record(d.props) &&
        Object.keys(d.props).length === props.length
    )
    for (const p of props) {
      check(d.props[p] === `${d.id}-${p}`)
      claim(d.props[p])
    }

    parents.set(String(d.id), { type: d.type, depth })
  }

  for (const f of input.findings) {
    check(record(f) && typeof f.key === 'string' && semanticKeys.has(f.key))
    if (f.kind === 'text-metrics-required') {
      check(keysOnly(f, ['kind', 'key']))
    } else {
      check(
        f.kind === 'overflow' &&
          keysOnly(f, ['kind', 'key', 'left', 'top', 'right', 'bottom'])
      )
      for (const k of ['left', 'top', 'right', 'bottom']) {
        check(finite(f[k]) && Number(f[k]) >= 0)
      }
    }
  }
}
