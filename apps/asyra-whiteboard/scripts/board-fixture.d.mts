interface BoardFixtureElement {
  props: Record<string, string>
}

export function createFixtureWriter(
  core: {
    props: Record<string, Record<string, unknown>>
    sceneTree: { elements: Record<string, BoardFixtureElement> }
  },
  template: BoardFixtureElement
): (
  id: string,
  propertyId: string,
  values: {
    kind: string
    x: number
    y: number
    width?: number
    height?: number
    rotation?: number
    text: string
    fill: string
    points: { x: number; y: number }[]
    start: { targetId: string; u: number; v: number } | null
  }
) => void
