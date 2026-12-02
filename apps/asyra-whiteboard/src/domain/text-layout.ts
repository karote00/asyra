import type { Core } from '@asyra/core'
import type { BoardValues } from './model'
export interface LabelLayout extends Record<string, unknown> {
  text: string
  x: number
  y: number
  width: number
  height: number
  lineHeight: number
}

export function prepareLabel(
  node: BoardValues,
  measure: Core['measureText']
): LabelLayout {
  const width = Math.max(0, node.width - 16),
    height = Math.max(0, node.height - 16),
    lineHeight = node.fontSize * 1.3
  const empty = { text: '', x: 8, y: 8, width, height, lineHeight }

  if (
    !node.text ||
    (node.kind !== 'arrow' && (width < 1 || height < lineHeight))
  ) {
    return empty
  }

  const typography = {
    fontFamily: 'Arial',
    fontSize: node.fontSize,
    fontWeight: 'normal' as const,
    fontStyle: 'normal' as const,
    letterSpacing: 0,
    lineHeight
  }

  if (node.kind === 'arrow') {
    const measured = measure({ text: node.text, ...typography })

    return {
      text: measured.lines.join('\n'),
      x: 0,
      y: 0,
      width: measured.width,
      height: measured.lines.length * lineHeight,
      lineHeight
    }
  }

  const measured = measure({ text: node.text, width, ...typography })
  const lines = measured.lines.slice(0, Math.floor(height / lineHeight))
  const text = lines.join('\n')
  const fittedWidth = width
  const fittedHeight = lines.length * lineHeight
  let y = 8

  if (node.verticalAlign === 'middle') {
    y = (node.height - fittedHeight) / 2
  }

  if (node.verticalAlign === 'bottom') {
    y = node.height - fittedHeight - 8
  }

  return {
    text,
    x: 8,
    y,
    width: fittedWidth,
    height: fittedHeight,
    lineHeight
  }
}
