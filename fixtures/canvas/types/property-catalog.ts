import { createDesign, type WorkspaceExtension } from '@asyra/design'

export const ticket = {
  id: 'ticket',
  node: { name: 'Ticket', fields: { estimate: 0, status: '', approved: false } }
} as const satisfies WorkspaceExtension

const label = {
  id: 'label',
  node: { name: 'Label', fields: { priority: 1, status: 0 } }
} as const satisfies WorkspaceExtension

export async function readFields(host: HTMLDivElement, id: string) {
  const editor = await createDesign(host, { extensions: [ticket, label] })
  const values = editor.getElementProperties(id, [
    'width',
    'estimate',
    'approved',
    'priority',
    'status'
  ])
  const estimate: number | undefined = values?.estimate
  const status: number | string | undefined = values?.status
  const approved: boolean | undefined = values?.approved

  // @ts-expect-error This projection did not request fontSize.
  void values?.fontSize
  // @ts-expect-error No installed node registered this spelling.
  editor.getElementProperties(id, ['estimte'])
  // @ts-expect-error A width is numeric.
  editor.updateElement({ elementId: id, properties: { width: '12' } })
  // @ts-expect-error High-level edits accept geometry and typography.
  editor.updateElement({ elementId: id, properties: { estimate: 12 } })
  editor.common.element.updateElementProperties([id], { estimate: 12 })
  // @ts-expect-error Check registered fields in common commands too.
  editor.common.element.updateElementProperties([id], { estimtae: 12 })
  editor.common.systemContext.switchPrimaryTool('rect')
  // @ts-expect-error The raw primary tool catalog uses rect.
  editor.common.systemContext.switchPrimaryTool('recct')
  editor.common.design.readDesignContext({
    scope: 'selection',
    // @ts-expect-error Context queries have their own supported columns.
    fields: ['widht']
  })
  const plain = await createDesign(host)

  // @ts-expect-error Fields belong to the configured editor.
  plain.getElementProperties(id, ['estimate'])
  plain.getElementProperties(id, ['scaleX', 'fontSize', 'networks', 'xUnit'])

  return { estimate, status, approved }
}

export async function createFields(host: HTMLDivElement, id: string) {
  const editor = await createDesign(host, { extensions: [ticket, label] })
  const elements = editor.common.element
  const otherDefinition = {
    ...ticket,
    node: { ...ticket.node, fields: { ...ticket.node.fields, invented: 1 } }
  }

  // @ts-expect-error Changing the caller's object cannot register another field.
  editor.updateSelectedNodes(otherDefinition, { invented: 2 })
  // @ts-expect-error Registering two node definitions does not register actions.
  editor.runAction('invented')

  elements.createElement({ type: 'ticket', fields: { status: 'ready' } })
  elements.createElements([{ type: 'label', fields: { status: 1 } }])
  // @ts-expect-error The selected node owns its field type.
  elements.createElement({ type: 'ticket', fields: { status: 1 } })
  // @ts-expect-error A type from another board is unavailable.
  elements.createElement({ type: 'unregistered' })
  elements.patchElementProperties([
    {
      elementId: id,
      records: [{ key: 'segments', set: { edge: { startId: id } } }]
    }
  ])
  elements.patchElementProperties([
    {
      elementId: id,
      // @ts-expect-error A segment patch only accepts segment fields.
      records: [{ key: 'segments', set: { edge: { stratId: id } } }]
    }
  ])
  editor.common.systemContext.getSnapshot().zoom.toFixed()
  editor.observe('disabledFeatures', (ids) => {
    const value: typeof editor.features = ids

    return value
  })
}

export async function drawTicket(host: HTMLDivElement) {
  const editor = await createDesign(host, { extensions: [ticket] })
  const id = editor.createNode(
    ticket,
    { x: 0, y: 0, width: 72, height: 32 },
    { approved: true }
  )

  if (!id) {
    throw new Error('Could not create ticket')
  }

  editor.common.element.updateElementProperties([id], { estimate: 8 })
  const selected = editor.getElementProperties(id, [
    'estimate',
    'approved',
    'width'
  ])

  const keys = Object.keys(editor.getElementProperties(id) ?? {})
  const snapshot = editor.common.systemContext.getSnapshot()

  await editor.destroy()

  return { selected, keys, snapshotKeys: Object.keys(snapshot) }
}

export function configuredCallbacks(host: HTMLDivElement) {
  return createDesign(host, {
    extensions: [ticket],
    actions: {
      addTicket: {
        label: 'Ticket',

        run(editor) {
          editor.common.element.createElement({
            type: 'ticket',
            fields: { approved: true }
          })
          editor.getElementProperties('id', ['estimate'])?.estimate?.toFixed()
          // @ts-expect-error The callback keeps its board's exact fields.
          editor.getElementProperties('id', ['estimat'])
        }
      }
    }
  })
}

// A separately authored extension can still create its own node before its host is known.
export const reusableTicket = {
  ...ticket,
  actions: {
    addTicket: {
      label: 'Ticket',

      run(editor) {
        editor.common.element.createElement({
          type: 'ticket',
          fields: { estimate: 2 }
        })
        // @ts-expect-error The reusable action also checks the declared node fields.
        editor.getElementProperties('id', ['estimte'])
      }
    }
  }
} satisfies WorkspaceExtension<
  'addTicket',
  never,
  'ticket',
  readonly [typeof ticket]
>

export async function openReusable(host: HTMLDivElement) {
  const editor = await createDesign(host, { extensions: [reusableTicket] })

  editor.getElementProperties('id', ['estimate'])?.estimate?.toFixed()
  // @ts-expect-error A separately authored extension retains its literal fields at installation.
  editor.getElementProperties('id', ['estimte'])
}
