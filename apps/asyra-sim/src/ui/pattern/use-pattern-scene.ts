import { useEffect, useLayoutEffect, useState, useRef, useMemo } from 'react'
import {
  projectSpatialCamera,
  transformSpatialPose,
  type SpatialCamera
} from '@asyra/preset/spatial'
import { useViewportNavigation } from '../viewport/use-viewport-navigation'
import { useCommittedCallback } from '../shared/use-committed-callback'
import { wheelCamera } from '../viewport/viewport-camera'
import {
  emitterId,
  emitters,
  createPatternProjection,
  processCamera,
  type ProcessFrame
} from '../../render-app/pattern-frame'
import type { Studio } from './use-study'
import { optics } from '../../analysis/lithography/model'
import type { OpticalHead } from '../../analysis/lithography/model'
import type { SimRuntime } from '../../init/bootstrap'

function contact(runtime: SimRuntime, event: PointerEvent) {
  const ray = runtime.patternView.ray(event.clientX, event.clientY)

  if (!ray || Math.abs(ray.direction[2]) < 1e-4) {
    return null
  }

  const d = -ray.origin[2] / ray.direction[2]

  if (d < 0) {
    return null
  }

  return {
    x: ray.origin[0] + ray.direction[0] * d,
    y: ray.origin[1] + ray.direction[1] * d
  }
}

function useHeadDrag(t: Studio, host: HTMLDivElement | null, enabled: boolean) {
  const [preview, show] = useState<OpticalHead[] | null>(null)
  const { detail, runtime, study, edit, setHead } = t

  useEffect(() => {
    if (!host || !enabled) {
      return
    }

    let drag: { pointer: number; index: number; x: number; y: number } | null =
      null
    const heads = detail.recipe.source.heads

    function down(e: PointerEvent) {
      if (!host || e.button !== 0 || !e.isPrimary || e.shiftKey || drag) {
        return
      }

      const id = runtime.pick(e.clientX, e.clientY)
      const index = heads.findIndex((_, i) => emitterId(i) === id)
      const p = index >= 0 ? contact(runtime, e) : null

      if (!p) {
        return
      }

      e.stopImmediatePropagation()
      setHead(index)
      host.setPointerCapture(e.pointerId)
      drag = { pointer: e.pointerId, index, ...p }
    }

    function position(e: PointerEvent) {
      const p = contact(runtime, e)

      if (!drag || e.pointerId !== drag.pointer || !p) {
        return
      }

      const next = structuredClone(heads),
        h = next[drag.index]
      const pose = transformSpatialPose(
        { position: [h.x, h.height, 0], rotation: [0, 0, 0, 1] },
        { kind: 'translate', delta: [p.x - drag.x, p.y - drag.y, 0] },
        false
      )

      h.x = Math.round(Math.max(-4, Math.min(4, pose.position[0])) * 100) / 100
      h.height =
        Math.round(Math.max(3, Math.min(12, pose.position[1])) * 100) / 100

      return next
    }

    function move(e: PointerEvent) {
      const next = position(e)

      if (next) {
        show(next)
      }
    }

    function cancel() {
      const id = drag?.pointer

      drag = null
      if (id !== undefined && host?.hasPointerCapture(id)) {
        host.releasePointerCapture(id)
      }

      show(null)
    }

    function up(e: PointerEvent) {
      if (e.pointerId !== drag?.pointer) {
        return
      }

      const next = position(e)

      cancel()
      if (next) {
        edit({
          sources: study.sources.map((s, i) =>
            i ===
            Math.floor(
              t.index /
                (study.etchSeconds.length *
                  study.developmentSeconds.length *
                  study.exposureSeconds.length)
            )
              ? { ...s, heads: next }
              : s
          )
        })
      }
    }

    host.addEventListener('pointerdown', down, true)
    host.addEventListener('pointermove', move)
    host.addEventListener('pointerup', up)
    host.addEventListener('pointercancel', cancel)
    host.addEventListener('lostpointercapture', cancel)
    window.addEventListener('blur', cancel)

    return () => {
      host.removeEventListener('pointerdown', down, true)
      host.removeEventListener('pointermove', move)
      host.removeEventListener('pointerup', up)
      host.removeEventListener('pointercancel', cancel)
      host.removeEventListener('lostpointercapture', cancel)
      window.removeEventListener('blur', cancel)
      cancel()
    }
  }, [detail, edit, enabled, host, runtime, setHead, study, t.index])

  return preview
}

function cameraAt(
  a: SpatialCamera,
  b: SpatialCamera,
  v: number
): SpatialCamera {
  const mix = (x: number, y: number) => x + (y - x) * v

  return {
    ...a,
    position: [
      mix(a.position[0], b.position[0]),
      mix(a.position[1], b.position[1]),
      mix(a.position[2], b.position[2])
    ],
    target: [0, mix(a.target[1], b.target[1]), 0]
  }
}

export function usePatternScene({
  studio: t,
  host,
  frame,
  playing
}: {
  studio: Studio
  host: HTMLDivElement | null
  frame: ProcessFrame
  playing: boolean
}) {
  const { detail, runtime } = t
  const { stage, fraction, site, cut, liquid, progress, stack } = frame
  const visible = t.view === 'Process' || t.view === 'Section'
  const [manual, setCamera] = useState<SpatialCamera | null>(null)
  const [aspect, resize] = useState(1.4)
  const [wide, close] = useMemo(
    () => [processCamera(detail, true), processCamera(detail, false)],
    [detail]
  )
  const [reduceMotion] = useState(
    () => window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
  )
  const approach = reduceMotion
    ? 0
    : Math.max(0, ((progress?.exposure ?? fraction) - 0.76) / 0.24)
  const standardFocus =
    stage === 'Expose' ||
    stage === 'Coat' ||
    (progress && progress.exposure < 1)
      ? approach
      : 1
  const contactFocus = reduceMotion ? Number(stage !== 'Expose') : stack?.focus
  const p = stack ? (contactFocus ?? 1) : standardFocus
  const automatic = useMemo(
    () =>
      projectSpatialCamera(cameraAt(wide, close, p * p * (3 - 2 * p)), aspect, {
        projection: 'perspective',
        minimumAspect: 1.1,
        maxFov: 100
      }),
    [wide, close, p, aspect]
  )
  const camera = manual ?? automatic
  const previous = useRef(camera)
  const preview = useHeadDrag(
    t,
    host,
    visible && !playing && !t.active && !t.busy && stage === 'Expose'
  )
  const project = useMemo(
    () => createPatternProjection(detail, cut),
    [detail, cut]
  )
  const meshes = useMemo(
    () =>
      visible
        ? project({ stage, fraction, site, liquid, progress, stack })
        : [],
    [project, stage, fraction, site, liquid, visible, progress, stack]
  )
  const top = stack ? stack.surfaceNm / 1000 + optics.thickness : undefined
  const lights = useMemo(
    () => emitters(detail, preview ?? detail.recipe.source.heads, cut, top),
    [detail, preview, cut, top]
  )
  const scene = useMemo(
    () => (stage === 'Expose' && visible ? [...meshes, ...lights] : meshes),
    [meshes, lights, stage, visible]
  )
  const isCurrent = useCommittedCallback((r: SimRuntime) => r === runtime)
  const select = useCommittedCallback((id: string | null) => {
    if (id === emitterId(0) || id === emitterId(1)) {
      t.setHead(id === emitterId(0) ? 0 : 1)
    }
  })
  const { updateCamera } = useViewportNavigation({
    host: visible ? host : null,
    runtime,
    camera,
    onCamera: setCamera,
    onSelect: select,
    isCurrent,

    getFitMeshes: () => scene
  })

  useLayoutEffect(() => {
    if (!host) {
      return
    }

    const read = () => resize(host.clientWidth / Math.max(host.clientHeight, 1))

    read()
    const observer = new ResizeObserver(read)

    observer.observe(host)

    return () => observer.disconnect()
  }, [host])
  useLayoutEffect(() => {
    previous.current = camera
  }, [camera])
  useLayoutEffect(() => {
    if (visible) {
      runtime.setFrame({ camera: previous.current, meshes: scene })
    }
  }, [scene, runtime, visible])
  useLayoutEffect(() => {
    if (visible) {
      runtime.setCamera(camera)
    }
  }, [camera, runtime, visible])

  const zoom = (sign: number) =>
    updateCamera(
      wheelCamera(
        camera,
        { deltaX: 0, deltaY: 100 * sign, deltaMode: 0 },
        host?.clientHeight ?? 1
      )
    )

  const hint =
    stage === 'Expose' && !playing && !t.active
      ? 'Drag a head to move it. Drag the background to orbit.'
      : 'Drag to orbit. Shift-drag to pan.'

  return {
    visible,
    zoom,

    reset: () => setCamera(null),

    hint: preview ? 'Release to set head position' : hint
  }
}
