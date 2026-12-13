import { writeFileSync } from 'node:fs'
import { runtimeOperationSchema } from '../local-operation-batch'
import {
  defineBasicApi,
  apiString,
  apiNumber
} from '../../src/ai/basic-api-contracts'
import { basicApiDispositions } from '../../src/ai/basic-api-dispositions'
import { expect, it } from 'vitest'
import ts from 'typescript'
import path from 'node:path'
import { basicApiContracts } from '../../src/ai/basic-api-catalog'
import {
  operationContractIssue,
  operationInputIssue
} from '@asyra/ai-agent-runtime/schema'

it('admits only nonnegative hierarchy insertion indices and explains append semantics', () => {
  const move = basicApiContracts.find(
    (contract) => contract.name === 'api_hierarchy_moveElements'
  )

  if (!move) {
    throw new Error('Missing hierarchy move contract')
  }

  const request = { elementIds: ['detail'], targetParentId: 'drawing' }

  expect(
    operationInputIssue(
      { request: { ...request, targetIndex: -1 } },
      move.inputSchema
    )
  ).toContain('targetIndex')
  expect(
    operationInputIssue(
      { request: { ...request, targetIndex: 0 } },
      move.inputSchema
    )
  ).toBeUndefined()
  expect(move.description).toContain('getElementChildren')
  expect(move.description).toContain('moveElementsRelative')
  expect(move.description).toContain('excluding the moved elements')
  expect(move.description).toContain('append')
})

it('binds every action to the existing public method signature in argument order', () => {
  const root = path.resolve('../..')
  const config = ts.readConfigFile(
    path.resolve('tsconfig.typecheck.json'),
    ts.sys.readFile
  )
  const parsed = ts.parseJsonConfigFileContent(
    config.config,
    ts.sys,
    process.cwd()
  )
  const sources: Record<string, [string, string]> = {
    core: ['packages/core/src/core.ts', 'Core'],
    element: [
      'apps/asyra-design/src/common-apis/element/apis.ts',
      'elementApis'
    ],
    selection: [
      'apps/asyra-design/src/common-apis/selection.ts',
      'selectionApis'
    ],
    hierarchy: [
      'apps/asyra-design/src/common-apis/hierarchy.ts',
      'hierarchyApis'
    ],
    viewport: ['apps/asyra-design/src/common-apis/viewport.ts', 'viewportApis'],
    fill: ['apps/asyra-design/src/common-apis/fills.ts', 'fillApis'],
    stroke: ['apps/asyra-design/src/common-apis/strokes.ts', 'strokeApis'],
    transaction: [
      'apps/asyra-design/src/common-apis/transaction.ts',
      'transactionApis'
    ],
    history: ['apps/asyra-design/src/common-apis/history.ts', 'historyApis'],
    systemContext: [
      'apps/asyra-design/src/common-apis/system-context.ts',
      'systemContextApis'
    ],
    cursor: ['apps/asyra-design/src/common-apis/cursor.ts', 'cursorApis'],
    renderLayer: [
      'apps/asyra-design/src/common-apis/render-layer.ts',
      'renderLayerApis'
    ],
    inspection: [
      'apps/asyra-design/src/common-apis/inspection.ts',
      'inspectionApis'
    ],
    vectorGeometry: [
      'apps/asyra-design/src/common-apis/element/vector-consistency.ts',
      'vectorGeometry'
    ]
  }
  const program = ts.createProgram(
    [
      ...parsed.fileNames,
      ...Object.values(sources).map(([file]) => path.join(root, file))
    ],
    parsed.options
  )
  const checker = program.getTypeChecker()
  const issues: string[] = []
  const audited: Record<string, unknown>[] = []

  // Check required members against the real typed owner, not a second field registry.
  const requiredMembers = (
    type: ts.Type,
    schema: unknown,
    at: string,
    depth = 0
  ) => {
    if (depth > 5 || !schema || typeof schema !== 'object') {
      return
    }

    const shape = schema as Record<string, unknown>

    if (type.isUnion() || shape.anyOf || shape.oneOf || shape.$ref) {
      return
    }

    const item = checker.getIndexTypeOfType(type, ts.IndexKind.Number)

    if (shape.type === 'array' && item) {
      requiredMembers(item, shape.items, at + '[]', depth + 1)

      return
    }

    if (shape.type !== 'object') {
      return
    }

    const properties = shape.properties as Record<string, unknown> | undefined
    const required = new Set(
      Array.isArray(shape.required) ? shape.required : []
    )

    for (const member of checker.getPropertiesOfType(type)) {
      const declaration = member.valueDeclaration

      if (
        !declaration ||
        ts.isMethodSignature(declaration) ||
        ts.isMethodDeclaration(declaration)
      ) {
        continue
      }

      if (
        !(member.flags & ts.SymbolFlags.Optional) &&
        !required.has(member.name)
      ) {
        issues.push(
          `${at}.${member.name}: required by owner but optional in delivery`
        )
      }

      if (properties?.[member.name]) {
        requiredMembers(
          checker.getTypeOfSymbolAtLocation(member, declaration),
          properties[member.name],
          at + '.' + member.name,
          depth + 1
        )
      }
    }
  }

  // The app's explicit tool catalog defines coverage, not the Core API surface.
  for (const owner of new Set(basicApiContracts.map((entry) => entry.owner))) {
    expect(sources[owner], owner).toBeDefined()
    const [file, variable] = sources[owner]
    const source = program.getSourceFile(path.join(root, file))

    expect(source, file).toBeDefined()
    if (!source) {
      continue
    }

    let type: ts.Type | undefined

    const visit = (node: ts.Node) => {
      if (
        (ts.isVariableDeclaration(node) || ts.isClassDeclaration(node)) &&
        node.name?.getText(source) === variable
      ) {
        type = checker.getTypeAtLocation(node)
      }

      ts.forEachChild(node, visit)
    }

    visit(source)
    expect(type, variable).toBeDefined()
    if (!type) {
      continue
    }

    for (const entry of basicApiContracts.filter((c) => c.owner === owner)) {
      const property = type.getProperty(entry.method)
      const declaration = property?.valueDeclaration

      if (!property || !declaration) {
        issues.push(`${owner}.${entry.method}: missing`)
        continue
      }

      if (
        ts.canHaveModifiers(declaration) &&
        ts
          .getModifiers(declaration)
          ?.some(
            (modifier) =>
              modifier.kind === ts.SyntaxKind.PrivateKeyword ||
              modifier.kind === ts.SyntaxKind.ProtectedKeyword
          )
      ) {
        issues.push(`${owner}.${entry.method}: not public`)
        continue
      }

      const signature = checker
        .getTypeOfSymbolAtLocation(property, declaration)
        .getCallSignatures()[0]

      if (!signature) {
        issues.push(`${owner}.${entry.method}: not callable`)
        continue
      }

      const returnType = checker.typeToString(signature.getReturnType())

      if (['write', 'delete'].includes(entry.effect) && returnType === 'void') {
        issues.push(`${entry.name}: mutation owner returns no result`)
      }

      for (const parameter of signature
        .getParameters()
        .slice(0, entry.parameters.length)) {
        const input = entry.inputSchema as {
          properties?: Record<string, unknown>
        }

        requiredMembers(
          checker.getTypeOfSymbolAtLocation(
            parameter,
            parameter.valueDeclaration ?? declaration
          ),
          input.properties?.[parameter.name],
          entry.name + '.' + parameter.name
        )
      }

      const actualSource = declaration.getSourceFile()

      audited.push({
        name: entry.name,
        file: path.relative(root, actualSource.fileName),
        line:
          actualSource.getLineAndCharacterOfPosition(declaration.getStart())
            .line + 1,
        returnType,
        resultKind: entry.result.kind,
        source: declaration.getText(actualSource)
      })
      const params = signature.getParameters().map((p) => p.name)
      const supplied = entry.parameters

      if (
        JSON.stringify(params.slice(0, supplied.length)) !==
        JSON.stringify(supplied)
      ) {
        issues.push(
          `${owner}.${entry.method}: expected ${params.join(',')} received ${supplied.join(',')}`
        )
      }

      for (const p of signature.getParameters().slice(supplied.length)) {
        const d = p.valueDeclaration

        if (d && ts.isParameter(d) && !d.questionToken && !d.initializer) {
          issues.push(`${owner}.${entry.method}: omitted required ${p.name}`)
        }
      }
    }
  }

  if (process.env.API_DELIVERY_AUDIT) {
    writeFileSync(
      path.resolve(root, 'tmp/api-owner-audit.json'),
      JSON.stringify(audited, null, 2)
    )
  }

  expect(issues).toEqual([])
})

it('admits typed vector batches and rejects malformed geometry and history suppression before execution', async () => {
  const { prepareOperationBatch } = await import('../local-operation-batch')
  const name = 'api_element_updateVectorAnchorPointPosition'
  const valid = { elementId: 'v', pointId: 'a', position: { x: 40, y: 20 } }
  const batch = prepareOperationBatch(
    [{ name, arguments: valid }],
    basicApiContracts
  )

  expect(batch[0].arguments).toBe(valid)
  expect(() =>
    prepareOperationBatch(
      [{ name, arguments: { ...valid, position: { x: '40', y: 20 } } }],
      basicApiContracts
    )
  ).toThrow()
  expect(() =>
    prepareOperationBatch(
      [{ name, arguments: { ...valid, options: { undoable: false } } }],
      basicApiContracts
    )
  ).toThrow()
  expect(() =>
    prepareOperationBatch(
      [{ name: 'api_core_resetRuntime', arguments: {} }],
      basicApiContracts
    )
  ).toThrow()
})

it('keeps declared parameter order while excluding optional fields from required inputs', () => {
  const contract = defineBasicApi({
    owner: 'core',
    method: 'getElementComputedData',
    effect: 'read',
    parameters: [
      { name: 'elementId', schema: apiString },
      {
        name: 'fields',
        schema: { type: 'array', items: apiString },
        optional: true
      }
    ],
    description: 'Read selected fields.'
  })

  expect(contract.parameters).toEqual(['elementId', 'fields'])
  expect(contract.inputSchema).toEqual({
    type: 'object',
    additionalProperties: false,
    properties: {
      elementId: apiString,
      fields: { type: 'array', items: apiString }
    },
    required: ['elementId']
  })
  expect(contract.name).toBe('api_core_getElementComputedData')
  // Numeric-looking names must also retain declaration order, not object-key ordering.
  expect(
    defineBasicApi({
      owner: 'core',
      method: 'ordered',
      effect: 'read',
      parameters: [
        { name: '2', schema: apiNumber },
        { name: '1', schema: apiNumber }
      ]
    }).parameters
  ).toEqual(['2', '1'])
})

it('supports parameterless APIs without allowing undeclared model arguments', () => {
  const contract = defineBasicApi({
    owner: 'core',
    method: 'getCurrentWorkspaceId',
    effect: 'read',
    parameters: []
  })

  expect(contract.parameters).toEqual([])
  expect(contract.inputSchema).toEqual({
    type: 'object',
    properties: {},
    required: [],
    additionalProperties: false
  })
})

it('explains computed projections versus canonical value and record mutations', () => {
  const description = (name: string) =>
    basicApiContracts.find((contract) => contract.name === name)?.description

  expect(description('api_core_getElementComputedData')).toContain(
    'not a canonical write payload'
  )
  expect(description('api_core_updateElementProperties')).toContain(
    'reference IDs'
  )
  expect(description('api_core_updateElementProperties')).toContain(
    'patchElementProperties'
  )
  expect(description('api_core_patchElementProperties')).toContain('records')
  expect(description('api_core_patchElementProperties')).toContain('gradient')
  expect(description('api_core_updatePropertyComponents')).toContain(
    'propertyId'
  )
})

it('admits Fill updates with target IDs and new values without caller snapshots', () => {
  const cases = [
    {
      name: 'api_fill_updateFillFieldsBatch',
      parameters: ['updates'],
      input: {
        updates: [
          { elementId: 'rect', fillId: 'fill', patch: { opacity: 0.4 } }
        ]
      }
    }
  ]

  for (const { name, parameters, input } of cases) {
    const contract = basicApiContracts.find(
      (contract) => contract.name === name
    )

    if (!contract) {
      throw new Error(`Missing ${name}`)
    }

    expect(contract.parameters).toEqual(parameters)
    expect(operationInputIssue(input, contract.inputSchema)).toBeUndefined()
    expect(
      operationInputIssue({ ...input, currentFill: {} }, contract.inputSchema)
    ).toBeDefined()
  }
})

it('rejects flattened gradient fields and admits the canonical nested Fill patch', () => {
  const patch = {
    kind: 'gradient',
    gradient: {
      gradientType: 'linear',
      gradientHandles: [
        { x: 0, y: 0 },
        { x: 1, y: 1 }
      ],
      gradientStops: [
        { position: 0, color: '#000000', opacity: 1 },
        { position: 1, color: '#ffffff', opacity: 1 }
      ]
    }
  }

  for (const name of ['api_fill_updateFillFieldsBatch']) {
    const contract = basicApiContracts.find((c) => c.name === name)

    if (!contract) {
      throw new Error(name)
    }

    const input = (patch: unknown) =>
      name.endsWith('Batch')
        ? { updates: [{ elementId: 'a', fillId: 'fa', patch }] }
        : { elementId: 'a', fillId: 'fa', patch }

    expect(
      operationInputIssue(input(patch), contract.inputSchema)
    ).toBeUndefined()
    expect(
      operationInputIssue(
        input({ color: '#123456', gradientType: 'linear' }),
        contract.inputSchema
      )
    ).toBeDefined()
  }
})

it('never asks callers for prior component snapshots in a public task API', () => {
  expect(
    basicApiContracts.flatMap((contract) =>
      contract.parameters
        .filter((name) =>
          ['currentStroke', 'currentFill', 'baseGradient'].includes(name)
        )
        .map((parameter) => `${contract.name}.${parameter}`)
    )
  ).toEqual([])
})

it('exposes one mutation route for scalar and plural property edits', () => {
  const names = basicApiContracts.map(({ name }) => name)

  for (const name of [
    'api_fill_updateFillField',
    'api_fill_updateFillFields',
    'api_fill_addFill',
    'api_fill_removeFill',
    'api_fill_updatePrimaryFillColor',
    'api_stroke_updateStrokeField',
    'api_stroke_updateStrokeFields',
    'api_stroke_updatePrimaryStrokeColor',
    'api_element_setVectorElementPosition',
    'api_element_createElement',
    'api_element_createVectorElement'
  ]) {
    expect(names).not.toContain(name)
  }

  for (const name of [
    'api_fill_updateFillFieldsBatch',
    'api_fill_updateFillsAtIndex',
    'api_fill_shareFillAtIndex',
    'api_stroke_updateStrokeFieldsBatch',
    'api_element_setVectorElementPositions',
    'api_element_createElements'
  ]) {
    expect(names).toContain(name)
  }
})

it('keeps every consolidated public method mapped to an executable replacement', () => {
  for (const disposition of basicApiDispositions) {
    if ('replacement' in disposition) {
      expect(
        basicApiContracts.some((api) => api.name === disposition.replacement)
      ).toBe(true)
      expect(disposition.reason.length).toBeGreaterThan(20)
    }
  }
})

it('provides a declared purpose and unique exact identity for every model operation', () => {
  expect(new Set(basicApiContracts.map((api) => api.operation)).size).toBe(
    basicApiContracts.length
  )
  for (const api of basicApiContracts) {
    expect(api.description).not.toContain('.  Uses the existing public API')
    expect(api.category.length).toBeGreaterThan(0)
  }
})

it('admits ordinary values through the canonical empty-record patch format', () => {
  const api = basicApiContracts.find(
    (api) => api.name === 'api_core_patchElementProperties'
  )

  if (!api) {
    throw new Error('Missing canonical patch operation')
  }

  expect(
    operationInputIssue(
      { patches: [{ elementId: 'a', values: { width: 12 }, records: [] }] },
      api.inputSchema
    )
  ).toBeUndefined()
})

it('rejects malformed Stroke field patches before dispatch without requesting old state', () => {
  const contract = basicApiContracts.find(
    (item) => item.name === 'api_stroke_updateStrokeFieldsBatch'
  )

  if (!contract) {
    throw new Error('Missing Stroke batch contract')
  }

  const input = (patch: unknown) => ({
    updates: [{ elementId: 'rect', strokeId: 'stroke', patch }]
  })

  expect(
    operationInputIssue(input({ width: 4 }), contract.inputSchema)
  ).toBeUndefined()
  expect(operationInputIssue(input({}), contract.inputSchema)).toBeUndefined()
  for (const patch of [
    { oldWidth: 2 },
    { width: '4' },
    { position: 'outside-ish' }
  ]) {
    expect(
      operationInputIssue(input(patch), contract.inputSchema)
    ).toBeDefined()
  }
})

it('exposes the complete structured point selection contract', () => {
  const contract = basicApiContracts.find(
    (c) => c.name === 'api_selection_selectVectorPoint'
  )

  if (!contract) {
    throw new Error('Missing point selection contract')
  }

  for (const target of ['anchor', 'inHandle', 'outHandle']) {
    expect(
      operationInputIssue(
        { point: { elementId: 'v', pointId: 'a', target } },
        contract.inputSchema
      )
    ).toBeUndefined()
  }

  expect(
    operationInputIssue(
      { point: { elementId: 'v', pointId: 'a' } },
      contract.inputSchema
    )
  ).toContain('target')
  expect(
    operationInputIssue(
      { point: { elementId: 'v', pointId: 'a', target: 'segment' } },
      contract.inputSchema
    )
  ).toContain('target')
})

it.each(['renderIsReady', 'getElementLifetimeToken'])(
  'keeps host-only %s out of model-readable operations',
  (method) => {
    expect(
      basicApiContracts.some((c) => c.owner === 'core' && c.method === method)
    ).toBe(false)
    expect(
      basicApiDispositions.some(
        (c) =>
          c.owner === 'core' &&
          (c.methods as readonly string[]).includes(method)
      )
    ).toBe(true)
  }
)

it('requires fresh document identities in recipes but keeps field names and new values literal', async () => {
  const { admitAiRecipe, createAiToolContract } =
    await import('@asyra/ai-agent-runtime')
  const { basicApiResultSchema } =
    await import('../../src/ai/basic-api-results')
  const { toolSemantics } = await import('../../src/ai/tool-contract')
  const reference = {
    type: 'string',
    minLength: 1,
    'x-runtime-value': 'document'
  }

  const object = (properties: Record<string, unknown>) => ({
    type: 'object',
    properties,
    required: Object.keys(properties),
    additionalProperties: false
  })

  const cases = [
    {
      name: 'api_core_getElementComputedData',
      inputSchema: reference,
      fields: {
        elementId: { kind: 'input', path: '' },
        fields: { kind: 'literal', value: ['x', 'width'] }
      }
    },
    {
      name: 'api_fill_getFillById',
      inputSchema: object({ element: reference, fill: reference }),
      fields: {
        elementId: { kind: 'input', path: '/element' },
        fillId: { kind: 'input', path: '/fill' }
      }
    },
    {
      name: 'api_selection_selectVectorSegment',
      inputSchema: object({ element: reference, segment: reference }),
      fields: {
        segment: {
          kind: 'object',
          fields: {
            elementId: { kind: 'input', path: '/element' },
            segmentId: { kind: 'input', path: '/segment' }
          }
        }
      }
    }
  ]

  // The exact registered method determines inputs; no runtime field-name inference.
  for (const test of cases) {
    const source = basicApiContracts.find(
      (contract) => contract.name === test.name
    )

    expect(source, test.name).toBeDefined()
    if (!source) {
      throw new Error('Missing contract')
    }

    const dependency = createAiToolContract({
      name: source.name,
      description: source.description,
      inputSchema: runtimeOperationSchema(source.inputSchema),
      composition: 'allowed',
      ...toolSemantics(basicApiResultSchema(source), 'read', ['document'])
    })

    const submit = (fields: unknown) =>
      admitAiRecipe(
        {
          format: 1,
          name: 'fresh-values',
          revision: 1,
          description: 'Use current identities.',
          inputSchema: test.inputSchema,
          outputSchema: { type: 'null' },
          steps: [
            {
              id: 'read',
              tool: dependency.name,
              revision: dependency.revision,
              input: { kind: 'object', fields }
            }
          ],
          output: { kind: 'literal', value: null }
        },
        {
          resolve: () => dependency,

          validate: operationContractIssue,
          limits: {
            bytes: 16000,
            steps: 8,
            bindings: 64,
            bindingDepth: 16,
            issues: 8
          }
        }
      )

    const fresh = submit(test.fields)
    const captured = JSON.parse(JSON.stringify(test.fields))

    const replace = (node: Record<string, unknown>) => {
      if (node.kind === 'input') {
        node.kind = 'literal'
        delete node.path
        node.value = 'previous-document-id'
      }

      if (node.fields) {
        Object.values(
          node.fields as Record<string, Record<string, unknown>>
        ).forEach(replace)
      }
    }

    Object.values(captured as Record<string, Record<string, unknown>>).forEach(
      replace
    )
    expect(submit(captured).ok, test.name).toBe(false)
    expect(fresh.ok, JSON.stringify(fresh)).toBe(true)
  }
})

it('hands canonical created identities to a later selection without capturing document state', async () => {
  const { admitAiRecipe, createAiToolContract } =
    await import('@asyra/ai-agent-runtime')
  const { basicApiResultSchema } =
    await import('../../src/ai/basic-api-results')
  const { toolSemantics } = await import('../../src/ai/tool-contract')
  const creation = basicApiContracts.find(
    (item) => item.name === 'api_element_createElements'
  )
  const selection = basicApiContracts.find(
    (item) => item.name === 'api_selection_selectElements'
  )

  if (!creation || !selection) {
    throw new Error('Missing public creation or selection')
  }

  const contracts = [creation, selection].map((source) =>
    createAiToolContract({
      name: source.name,
      description: source.description,
      inputSchema: runtimeOperationSchema(source.inputSchema),
      composition: 'allowed',
      ...toolSemantics(basicApiResultSchema(source), 'mutation', ['document'])
    })
  )
  const property = creation.parameters[0]
  const proposal = {
    format: 1,
    name: 'create-and-select',
    revision: 1,
    description: 'Use the actual creation receipt.',
    inputSchema: { type: 'null' },
    outputSchema: { type: 'null' },
    steps: [
      {
        id: 'create',
        tool: contracts[0].name,
        revision: contracts[0].revision,
        input: {
          kind: 'object',
          fields: { [property]: { kind: 'literal', value: [] } }
        }
      },
      {
        id: 'select',
        tool: contracts[1].name,
        revision: contracts[1].revision,
        input: {
          kind: 'object',
          fields: {
            elementIds: {
              kind: 'step',
              step: 'create',
              path: '/appliedElementIds'
            }
          }
        }
      }
    ],
    output: { kind: 'literal', value: null }
  }
  const result = admitAiRecipe(proposal, {
    resolve: (name) => contracts.find((contract) => contract.name === name),

    validate: operationContractIssue,
    limits: {
      bytes: 16000,
      steps: 8,
      bindings: 64,
      bindingDepth: 16,
      issues: 8
    }
  })

  expect(result.ok, JSON.stringify(result)).toBe(true)
  expect(
    (
      basicApiResultSchema(creation).properties.appliedElementIds as {
        items: Record<string, unknown>
      }
    ).items['x-runtime-value']
  ).toBe('document')
})

it('publishes non-Core receipt semantics in the provider-facing description', () => {
  const contracts = basicApiContracts.filter(
    (entry) => entry.result.kind === 'mutation-receipt'
  )

  expect(contracts).toHaveLength(31)
  for (const contract of contracts) {
    expect(contract.description, contract.name).toContain('acceptedIds')
    expect(contract.description, contract.name).toContain('unavailableIds')
    expect(contract.description, contract.name).toContain('never replay')
  }
})

it('delivers computed selection owner limits before invocation without restricting full or empty reads', () => {
  const contract = basicApiContracts.find(
    (c) => c.name === 'api_core_getElementComputedData'
  )

  if (!contract) {
    throw new Error('Missing computed read owner')
  }

  const schema = contract.inputSchema

  for (const fields of [
    Array.from({ length: 65 }, (_, i) => `field-${i}`),
    ['x'.repeat(129)],
    ['']
  ]) {
    expect(
      operationInputIssue({ elementId: 'drawing', fields }, schema)
    ).toBeTruthy()
  }

  for (const input of [
    { elementId: 'drawing' },
    { elementId: 'drawing', fields: [] },
    { elementId: 'drawing', fields: ['x', 'fills'] }
  ]) {
    expect(operationInputIssue(input, schema)).toBeUndefined()
  }
})

it.each([
  'api_core_patchElementProperties',
  'api_element_patchElementProperties'
])(
  '%s delivers required record patches consistently with the canonical owner',
  (name) => {
    const contract = basicApiContracts.find((c) => c.name === name)

    if (!contract) {
      throw new Error('Missing patch owner')
    }

    const schema = contract.inputSchema

    expect(
      operationInputIssue(
        { patches: [{ elementId: 'drawing', values: { x: 1 } }] },
        schema
      )
    ).toBeTruthy()
    for (const patches of [
      [],
      [{ elementId: 'drawing', values: { x: 1 }, records: [] }],
      [
        {
          elementId: 'drawing',
          records: [{ key: 'fills', remove: ['fill-id'] }]
        }
      ]
    ]) {
      expect(operationInputIssue({ patches }, schema)).toBeUndefined()
    }
  }
)

it('declares stable or explicitly registration-dependent values for every public read', () => {
  const reads = basicApiContracts.filter(
    (contract) => contract.effect === 'read'
  )

  expect(reads.length).toBeGreaterThan(0)
  for (const contract of reads) {
    expect(contract.result.valueSchema, contract.name).toBeDefined()
  }
})
