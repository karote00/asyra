import { components } from '@asyra/design/ui'
import { positionRow } from '@asyra/design/inspector-rows'
import { createDesign, type WorkspaceExtension } from '@asyra/design'

const approval = {
  id: 'approval',
  node: { name: 'Approval', shape: 'oval', fields: { reviewed: false } }
} satisfies WorkspaceExtension<'approval'>

export async function openBoard(container: HTMLDivElement) {
  const editor = await createDesign(container, {
    extensions: [approval],
    ui: [positionRow],
    storageKey: 'approvals'
  })

  const release = components.penToolIcon.mount(editor, container)

  release()
  const position = editor.getUI(positionRow.id)

  position.setItems(positionRow.fields)

  position.setItems([position.items.y, position.items.x])
  const dimension = editor.getUI('dimensionRow')

  dimension.setItems([dimension.items.height, dimension.items.width])
  // @ts-expect-error Width belongs to Dimension.
  position.setItems([dimension.items.width])
  // @ts-expect-error Unknown rows are not part of the template catalog.
  editor.getUI('missingRow')

  // @ts-expect-error A standalone inspector row has no runnable command.
  await editor.runAction('positionRow')
  editor.isFeatureEnabled('positionRow')
  await editor.setDisabledFeatures(['positionRow', 'approval'])

  // @ts-expect-error An unregistered command is absent from the combined catalog.
  await editor.runAction('unknownExtensionCommand')

  return editor
}

import { numberField } from '@asyra/design'
const node = { id: 'marker', node: { fields: { depth: 0, title: '' } } }

numberField(node, 'depth', { label: 'Depth' })
// @ts-expect-error Numeric inspector inputs bind only declared numeric fields.
numberField(node, 'title', { label: 'Title' })

import { textField, booleanField } from '@asyra/design'
textField(node, 'title', { label: 'Title' })
booleanField(approval, 'reviewed', { label: 'Reviewed' })
// @ts-expect-error A checkbox binds a boolean property.
booleanField(node, 'title', { label: 'Title' })

export async function reviewBoard(container: HTMLDivElement) {
  const editor = await createDesign(container, {
    extensions: [
      {
        id: 'review',
        ui: [
          {
            id: 'reviewPanel',
            placement: 'manual',

            mount({ container }) {
              container.textContent = 'Review'
            }
          }
        ],
        actions: {
          inspect: {
            label: 'Inspect',

            run(owner) {
              owner.getUI('positionRow')
              owner.getUI('reviewPanel')
              // @ts-expect-error A missing panel is outside this extension's catalog.
              owner.getUI('missingPanel')
              owner.isFeatureEnabled('review')
              owner.runAction('inspect')
              // @ts-expect-error The extension ID controls availability only.
              owner.runAction('review')
            }
          }
        }
      }
    ],
    moveUITo: { penToolIcon: 'tools', reviewPanel: 'details' }
  })

  editor.getUI('reviewPanel')
  await editor.runAction('inspect')
  editor.getUI('action.inspect')
  editor.toolGroups.moveUITo({ reviewPanel: 'details' })
  // @ts-expect-error An extension owner has no runnable command of its own.
  await editor.runAction('review')
  // @ts-expect-error Only registered commands have action buttons.
  editor.getUI('action.review')
  // @ts-expect-error A move requires an installed UI component.
  editor.toolGroups.moveUITo({ 'action.review': 'details' })
  editor.observe('fills', (value) => Array.isArray(value) && value[0]?.ids)
  editor.observe('typography', (value) => value?.fontFamily)
  editor.observe('localSave', (value) => value === 'failed')
  // @ts-expect-error Unknown projections cannot be observed.
  editor.observe('typorgaphy', () => undefined)
}

export function invalidPlacement(container: HTMLDivElement) {
  // @ts-expect-error A node ID does not register an action button.
  return createDesign(container, {
    extensions: [approval],
    moveUITo: { 'action.approval': 'details' }
  })
}
