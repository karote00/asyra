import { keyMap } from '@asyra/input-system'
import { InputType, type RawInputEvent } from '@asyra/utils'
import { ViewKeys, type ModelRuntime } from '../init/runtime.js'
import { type CameraView } from '../domain/tools.js'

const faces = [
  {
    view: 'front',
    label: 'Front',
    letter: 'F',
    axis: 2,
    sign: 1,
    vertices: [4, 5, 7, 6]
  },
  {
    view: 'back',
    label: 'Back',
    letter: 'B',
    axis: 2,
    sign: -1,
    vertices: [1, 0, 2, 3]
  },
  {
    view: 'right',
    label: 'Right',
    letter: 'R',
    axis: 0,
    sign: 1,
    vertices: [5, 1, 3, 7]
  },
  {
    view: 'left',
    label: 'Left',
    letter: 'L',
    axis: 0,
    sign: -1,
    vertices: [0, 4, 6, 2]
  },
  {
    view: 'top',
    label: 'Top',
    letter: 'T',
    axis: 1,
    sign: 1,
    vertices: [2, 6, 7, 3]
  },
  {
    view: 'bottom',
    label: 'Bottom',
    letter: 'D',
    axis: 1,
    sign: -1,
    vertices: [0, 1, 5, 4]
  }
] as const
const axes = [
  { label: 'X', view: 'right', color: '#b9474f' },
  { label: 'Y', view: 'top', color: '#348154' },
  { label: 'Z', view: 'front', color: '#426ac1' }
] as const

/** Camera-only read projection. Core owns projection and all camera mutations. */
export function bindViewCube(host: HTMLElement, runtime: ModelRuntime) {
  host.innerHTML = `<svg viewBox="0 0 128 128" class="size-full overflow-visible select-none" aria-label="View cube">
    <g data-axis-stems aria-hidden="true" class="pointer-events-none">${axes.map((axis, index) => `<line data-axis-stem="${index}" stroke="${axis.color}" stroke-width="1.5"/>`).join('')}</g>
    <g data-axes>${axes.map((axis, index) => `<g data-axis="${index}" role="button" tabindex="0" aria-label="${axis.label} axis - ${axis.view} view" class="cursor-pointer"><circle r="8" fill="${axis.color}" stroke="var(--surface)" stroke-width="1"/><text text-anchor="middle" dominant-baseline="central" class="pointer-events-none fill-white text-[9px] font-semibold">${axis.label}</text></g>`).join('')}</g>
    <g data-faces>${faces.map((face) => `<g data-side="${face.view}"><polygon data-face="${face.view}" role="button" tabindex="0" aria-label="${face.label} view" class="cursor-pointer fill-surface stroke-muted hover:fill-selected focus:fill-selected" stroke-width="1" stroke-linejoin="round"/><text data-label="${face.view}" text-anchor="middle" dominant-baseline="middle" class="pointer-events-none fill-ink text-[9px] font-medium">${face.letter}</text></g>`).join('')}</g></svg>`

  const required = <T>(value: T | null | undefined): T => {
    if (value === null || value === undefined) {
      throw new Error('Missing view cube projection or element')
    }

    return value
  }

  const node = <T extends Element>(selector: string, parent: Element = host) =>
    required(parent.querySelector<T>(selector))

  const svg = node<SVGSVGElement>('svg')
  const faceNodes = faces.map((face) => ({
    ...face,
    group: node<SVGGElement>(`[data-side="${face.view}"]`),
    polygon: node<SVGPolygonElement>(`[data-face="${face.view}"]`),
    text: node<SVGTextElement>(`[data-label="${face.view}"]`)
  }))
  const axisNodes = axes.map((axis, index) => ({
    ...axis,
    group: node<SVGGElement>(`[data-axis="${index}"]`),
    line: node<SVGLineElement>(`[data-axis-stem="${index}"]`)
  }))
  let dirty = true
  let drag:
    | {
        id: number
        x: number
        y: number
        startX: number
        startY: number
        moved: boolean
        view?: CameraView
      }
    | undefined
  const releases: (() => void)[] = []

  const listen = (
    target: EventTarget,
    name: string,
    callback: EventListener
  ) => {
    target.addEventListener(name, callback)
    releases.push(() => target.removeEventListener(name, callback))
  }

  const update = () => {
    if (!dirty || !host.clientWidth) {
      return
    }

    const camera = runtime.getCamera()
    const distance = Math.hypot(
      ...camera.position.map((value, i) => value - camera.target[i])
    )
    const radius = distance * 0.05

    const project = (offset: number[]) =>
      runtime.apis.projectSpatialPoint(
        camera.target.map((value, i) => value + radius * offset[i]) as [
          number,
          number,
          number
        ]
      )?.point

    const center = project([0, 0, 0])
    const endpoints = axes.map((_, index) =>
      project([0, 1, 2].map((axis) => (axis === index ? 1 : 0)))
    )

    if (!center || endpoints.some((point) => !point)) {
      return
    }

    const scale =
      28 /
      Math.max(
        ...endpoints.map((point) =>
          Math.hypot(required(point).x - center.x, required(point).y - center.y)
        ),
        1e-8
      )

    const point = (offset: number[]) => {
      const projected = project(offset)

      if (!projected) {
        return null
      }

      return {
        x: 64 + (projected.x - center.x) * scale,
        y: 64 + (projected.y - center.y) * scale
      }
    }

    const vertices = Array.from({ length: 8 }, (_, index) =>
      point([1, 2, 4].map((bit) => (index & bit ? 0.7 : -0.7)))
    )

    if (vertices.some((vertex) => !vertex)) {
      return
    }

    dirty = false
    for (const face of faceNodes) {
      const visible =
        (camera.position[face.axis] - camera.target[face.axis]) * face.sign >
        radius * 0.7

      face.group.style.display = visible ? '' : 'none'
      face.polygon.setAttribute('tabindex', visible ? '0' : '-1')
      const points = face.vertices.map((index) => required(vertices[index]))

      face.polygon.setAttribute(
        'points',
        points.map(({ x, y }) => `${x},${y}`).join(' ')
      )
      const width =
        Math.max(...points.map((p) => p.x)) -
        Math.min(...points.map((p) => p.x))

      const area =
        Math.abs(
          points.reduce((sum, p, index) => {
            const next = points[(index + 1) % points.length]

            return sum + p.x * next.y - p.y * next.x
          }, 0)
        ) / 2
      const edge = Math.max(
        ...points.map((p, index) => {
          const next = points[(index + 1) % points.length]

          return Math.hypot(p.x - next.x, p.y - next.y)
        })
      )

      face.text.style.display = width < 10 || area / edge < 10 ? 'none' : ''
      face.text.setAttribute(
        'x',
        String(points.reduce((sum, p) => sum + p.x, 0) / 4)
      )
      face.text.setAttribute(
        'y',
        String(points.reduce((sum, p) => sum + p.y, 0) / 4)
      )
    }

    axisNodes.forEach(({ group, line }, index) => {
      const end = required(
        point([0, 1, 2].map((axis) => (axis === index ? 1.7 : 0)))
      )

      line.setAttribute('x1', '64')
      line.setAttribute('y1', '64')
      line.setAttribute('x2', String(end.x))
      line.setAttribute('y2', String(end.y))
      node<SVGCircleElement>('circle', group).setAttribute('cx', String(end.x))
      node<SVGCircleElement>('circle', group).setAttribute('cy', String(end.y))
      node<SVGTextElement>('text', group).setAttribute('x', String(end.x))
      node<SVGTextElement>('text', group).setAttribute('y', String(end.y))
    })
  }

  releases.push(
    runtime.apis.onUIPropertyChange(ViewKeys.camera, () => {
      dirty = true
    })
  )
  releases.push(runtime.apis.subscribeToFrameComplete(update))
  const resize = new ResizeObserver(() => {
    dirty = true
    update()
  })

  resize.observe(host)
  releases.push(() => resize.disconnect())
  update()

  const targetView = (target: EventTarget | null): CameraView | undefined => {
    if (!(target instanceof Element)) {
      return
    }

    const face = target.closest<SVGElement>('[data-face]')?.dataset.face

    if (face) {
      return faces.find((entry) => entry.view === face)?.view
    }

    const axis = target.closest<SVGElement>('[data-axis]')?.dataset.axis

    if (axis !== undefined) {
      return axes[Number(axis)]?.view
    }
  }

  const cancel = () => {
    const id = drag?.id

    drag = undefined
    if (id !== undefined && host.hasPointerCapture(id)) {
      host.releasePointerCapture(id)
    }
  }

  listen(host, 'pointerdown', (raw) => {
    const event = raw as PointerEvent

    if (event.button !== 0 || drag) {
      return
    }

    event.preventDefault()
    host.focus({ preventScroll: true })
    drag = {
      id: event.pointerId,
      x: event.clientX,
      y: event.clientY,
      startX: event.clientX,
      startY: event.clientY,
      moved: false,
      view: targetView(event.target)
    }
    host.setPointerCapture(event.pointerId)
  })
  listen(host, 'pointermove', (raw) => {
    const event = raw as PointerEvent

    if (!drag || event.pointerId !== drag.id) {
      return
    }

    if (
      !drag.moved &&
      Math.hypot(event.clientX - drag.startX, event.clientY - drag.startY) < 4
    ) {
      return
    }

    drag.moved = true
    runtime.actions.orbit(
      -(event.clientX - drag.x) * 0.012,
      -(event.clientY - drag.y) * 0.012
    )
    drag.x = event.clientX
    drag.y = event.clientY
  })
  listen(host, 'pointerup', (raw) => {
    const event = raw as PointerEvent

    if (!drag || event.pointerId !== drag.id) {
      return
    }

    if (!drag.moved && drag.view) {
      runtime.actions.view(drag.view)
    }

    cancel()
  })
  for (const name of ['pointercancel', 'lostpointercapture']) {
    listen(host, name, cancel)
  }

  listen(window, 'blur', cancel)
  listen(document, 'visibilitychange', () => {
    if (document.hidden) {
      cancel()
    }
  })
  const keys = [
    'Enter',
    'Space',
    'Home',
    'ArrowLeft',
    'ArrowRight',
    'ArrowUp',
    'ArrowDown',
    'Escape'
  ] as const

  releases.push(
    runtime.apis.registerInputKeyCombinations({
      'model.view-cube.keys': [
        {
          type: InputType.KEYBOARD,
          keyboardMode: 'held',
          keys: keys.map((key) => keyMap.mapKey(key)),

          callback: (raw: RawInputEvent) => {
            const keyboard = raw.keyboard

            if (
              !keyboard ||
              keyboard.phase !== 'down' ||
              keyboard.isComposing ||
              !(keyboard.target instanceof Node) ||
              !host.contains(keyboard.target)
            ) {
              return false
            }

            if (raw.modifiers.alt || raw.modifiers.ctrl || raw.modifiers.meta) {
              return false
            }

            const key = keys.find(
              (value) => keyMap.mapKey(value) === keyboard.changedKey
            )
            const view = targetView(keyboard.target)

            if ((key === 'Enter' || key === 'Space') && view) {
              runtime.actions.view(view)
            } else if (key === 'Home') {
              runtime.actions.view('perspective')
            } else if (key === 'ArrowLeft') {
              runtime.actions.orbit(0.15, 0)
            } else if (key === 'ArrowRight') {
              runtime.actions.orbit(-0.15, 0)
            } else if (key === 'ArrowUp') {
              runtime.actions.orbit(0, 0.15)
            } else if (key === 'ArrowDown') {
              runtime.actions.orbit(0, -0.15)
            } else if (key === 'Escape') {
              cancel()
            } else {
              return false
            }

            return true
          }
        }
      ]
    })
  )

  return () => {
    cancel()
    releases.reverse().forEach((release) => release())
    svg.remove()
  }
}
