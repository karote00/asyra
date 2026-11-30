import {
  createDesign,
  type WorkspaceExtension,
  type WorkspaceOptions
} from '@asyra/design'

const ticket = {
  id: 'ticket',
  node: { name: 'Ticket', fields: { estimate: 0 } }
} as const
const bounds = { x: 10, y: 10, width: 80, height: 40 }

export function ticketExtension(onCreate: (id: string) => void) {
  return {
    ...ticket,
    actions: {
      addTicket: {
        label: 'Add ticket',

        run(editor) {
          const id = editor.common.element.createElement({
            type: 'ticket',
            workspacePosition: bounds,
            fields: { estimate: 8 }
          })

          if (id) {
            onCreate(id)
          }
        }
      }
    }
  } satisfies WorkspaceExtension<'addTicket', never, 'ticket'>
}

export async function useExtension(host: HTMLDivElement) {
  let id = ''
  const extension = ticketExtension((value) => {
    id = value
  })
  const editor = await createDesign(host, { extensions: [extension] })

  await editor.runAction('addTicket')
  const estimate = editor.getElementProperties(id, ['estimate'])?.estimate

  estimate?.toFixed()
  await editor.destroy()

  return estimate
}

export async function useSettings(host: HTMLDivElement) {
  const settings: WorkspaceOptions<'ticket'> = { extensions: [ticket] }
  const editor = await createDesign(host, settings)
  const id = editor.createNode(ticket, bounds, { estimate: 11 })

  if (!id) {
    throw new Error('The annotated board failed to create its ticket')
  }

  const estimate = editor.getElementProperties(id, ['estimate'])?.estimate

  await editor.destroy()

  return estimate
}

export async function useInspector(host: HTMLDivElement) {
  const editor = await createDesign(host)
  const id = editor.drawRectangle(bounds)
  const fill = editor.getElementProperties(id, ['fills'])?.fills?.[0]?.id
  const stroke = editor.addStroke(id)

  if (!fill || !stroke) {
    throw new Error('Expected both paint records on the new rectangle')
  }

  editor.common.element.patchElementProperties([
    {
      elementId: id,
      records: [
        { key: 'fills', set: { [fill]: { opacity: 0.25 } } },
        { key: 'strokes', set: { [stroke]: { width: 7 } } }
      ]
    }
  ])
  const values = editor.getElementProperties(id, ['fills', 'strokes'])

  await editor.destroy()

  return {
    opacity: values?.fills?.[0].opacity,
    width: values?.strokes?.[0].width
  }
}

export async function checkPatchTypos(host: HTMLDivElement) {
  const editor = await createDesign(host)

  editor.common.element.patchElementProperties([
    {
      elementId: 'rect',
      records: [
        // @ts-expect-error Fill records have an opacity field.
        { key: 'fills', set: { fill: { opactiy: 0.25 } } },
        // @ts-expect-error Stroke records have a width field.
        { key: 'strokes', set: { stroke: { widht: 7 } } },
        // @ts-expect-error Unknown record names are rejected.
        { key: 'fils', remove: ['fill'] }
      ]
    }
  ])
}

export async function checkSettingsPrecision(host: HTMLDivElement) {
  const settings = { extensions: [ticket] } satisfies WorkspaceOptions<'ticket'>
  const editor = await createDesign(host, settings)

  editor.getElementProperties('id', ['estimate'])?.estimate?.toFixed()
  // @ts-expect-error Checking settings with satisfies retains the field schema.
  editor.getElementProperties('id', ['estimte'])
  const plain = await createDesign(host)

  // @ts-expect-error A board with only built-in elements knows its complete catalog.
  plain.getElementProperties('id', ['estimate'])
}

export async function useSharedExtension(host: HTMLDivElement) {
  const editor = await createDesign(host, {
    extensions: [
      ticketExtension(() => undefined),
      { id: 'label', node: { name: 'Label', fields: { priority: 0 } } }
    ]
  })

  editor
    .getElementProperties('id', ['estimate', 'priority'])
    ?.priority?.toFixed()
  // @ts-expect-error The combined catalog retains both literal schemas.
  editor.getElementProperties('id', ['priorrity'])
}

export async function checkAnnotatedValues(
  host: HTMLDivElement,
  settings: WorkspaceOptions<'ticket'>
) {
  const editor = await createDesign(host, settings)

  // @ts-expect-error The supplied node definition still identifies the fields for creation.
  editor.createNode(ticket, bounds, { estimte: 3 })
  // @ts-expect-error Built-in geometry types remain known on an annotated board.
  editor.common.element.updateElementProperties(['id'], { width: 'wide' })
  // @ts-expect-error An element ID cannot be changed by a property patch.
  editor.common.element.updateElementProperties(['id'], { id: 'replacement' })
}
