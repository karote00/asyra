import { waferMaskMaterial } from '../shared/process-materials'
import { useMemo, type ReactNode } from 'react'
import type { SpatialCamera } from '@asyra/preset/spatial'
import type { EtchedDie, WaferRecipe } from '../../analysis/wafer/process'
import { bathColor, siliconColor } from './material-views'
import { cameraAxes } from './wafer-camera'

function ease(value: number) {
  const t = Math.max(0, Math.min(1, value))

  return t * t * (3 - 2 * t)
}

/** The full wafer and its selected die share a projected anchor and orbit. */
export function BathLoading({
  progress,
  camera,
  recipe,
  site,
  children
}: {
  progress: number
  camera: SpatialCamera
  recipe: WaferRecipe
  site: Pick<EtchedDie, 'x' | 'y'>
  children: ReactNode
}) {
  const { sinYaw, cosYaw, sinTilt, cosTilt } = cameraAxes(camera)
  const maskMaterial = waferMaskMaterial(recipe)
  const descent = ease(progress / 0.47)
  const approach = ease((progress - 0.5) / 0.5)
  const height = 119 - 87 * descent
  const radius = 70
  const unit = (2 * radius) / recipe.diameterMm
  const tile = recipe.pitchMm * unit
  const dieScale = (tile * 0.84) / 336
  const zoom = (1 / dieScale) ** approach

  // An affine wafer plane keeps its grid, carrier and selected site coincident.
  const a = cosYaw,
    b = sinYaw * sinTilt,
    c = -sinYaw,
    d = cosYaw * sinTilt

  const y = (h: number) => 175 - h * cosTilt

  const project = (x: number, z: number, h: number) =>
    [233 + a * x + c * z, y(h) + b * x + d * z].join(',')

  const plane = (h: number) => `matrix(${a} ${b} ${c} ${d} 233 ${y(h)})`

  const face = (x: number, z: number, u: number, v: number, h: number) =>
    [
      project(x, z, 0),
      project(u, v, 0),
      project(u, v, h),
      project(x, z, h)
    ].join(' ')

  const vessel = (h: number) =>
    [
      project(-106, -79, h),
      project(106, -79, h),
      project(106, 79, h),
      project(-106, 79, h)
    ].join(' ')

  const nearX = sinYaw >= 0 ? 106 : -106,
    nearZ = cosYaw >= 0 ? 79 : -79
  const sx = site.x * unit,
    sz = -site.y * unit
  const ax = 233 + a * sx + c * sz,
    ay = y(height) + b * sx + d * sz
  const cx = ax + (233 - ax) * approach,
    cy = ay + (143 - ay) * approach
  const fade = ease((approach - 0.48) / 0.49)
  const vesselOpacity = 1 - ease(approach / 0.48)
  const detailSize = dieScale * zoom
  const grid = useMemo(() => {
    const lines = []

    for (let n = 0.5; n * tile < radius; n++) {
      for (const offset of [-n * tile, n * tile]) {
        const end = Math.sqrt(radius ** 2 - offset ** 2)

        lines.push(`M${offset},${-end}v${2 * end}M${-end},${offset}h${2 * end}`)
      }
    }

    return lines.join('')
  }, [tile])

  return (
    <>
      {approach < 1 && (
        <g
          opacity={1 - fade}
          transform={`translate(${cx} ${cy}) scale(${zoom}) translate(${-ax} ${-ay})`}
        >
          <g opacity={vesselOpacity}>
            <polygon points={vessel(0)} fill="#314653" />
            <polygon
              points={vessel(52)}
              fill={bathColor}
              fillOpacity=".45"
              data-testid="etchant-level"
              opacity="var(--wafer-etchant-opacity, 1)"
            />
            <path
              aria-label="Bath vessel"
              d={
                'M' +
                vessel(0) +
                'ZM' +
                project(nearX, -nearZ, 72) +
                'L' +
                project(-nearX, -nearZ, 72) +
                'L' +
                project(-nearX, nearZ, 72) +
                [
                  [-nearX, -nearZ],
                  [-nearX, nearZ],
                  [nearX, -nearZ]
                ]
                  .map(
                    ([x, z]) => 'M' + project(x, z, 0) + 'L' + project(x, z, 72)
                  )
                  .join('')
              }
              stroke="#66818c"
              fill="none"
              vectorEffect="non-scaling-stroke"
              strokeWidth="1.5"
              strokeLinejoin="round"
            />
          </g>
          <g
            aria-label="Wafer holder"
            transform={`translate(0 ${-height * cosTilt})`}
          >
            <circle transform={plane(-2.8)} r={radius} fill={siliconColor} />
            <g transform={plane(0)}>
              <circle
                r={radius}
                fill={maskMaterial.surface}
                stroke={maskMaterial.edge}
                strokeWidth=".8"
              />
              <path d={grid} fill="none" stroke="#986c38" strokeWidth=".65" />
              <rect
                aria-label="Selected die"
                x={sx - tile * 0.42}
                y={sz - tile * 0.42}
                width={tile * 0.84}
                height={tile * 0.84}
                fill={maskMaterial.highlight}
                stroke="#694b2c"
                strokeWidth="1.2"
              />
            </g>
            <path
              d={
                'M' +
                project(63, 0, 0) +
                'L' +
                project(78, 0, 0) +
                'L' +
                project(78, 0, 26)
              }
              stroke="#4e6573"
              strokeWidth="3"
              strokeLinejoin="round"
              fill="none"
            />
          </g>
          <g opacity={vesselOpacity}>
            <polygon
              points={face(-nearX, nearZ, nearX, nearZ, 52)}
              fill={bathColor}
              fillOpacity=".34"
              opacity="var(--wafer-etchant-opacity, 1)"
            />
            <polygon
              points={face(nearX, -nearZ, nearX, nearZ, 52)}
              fill={bathColor}
              fillOpacity=".24"
              opacity="var(--wafer-etchant-opacity, 1)"
            />
            {height < 52 && (
              <polygon
                points={vessel(52)}
                fill={bathColor}
                fillOpacity={0.19 * Math.min(1, (52 - height) / 8)}
                opacity="var(--wafer-etchant-opacity, 1)"
              />
            )}
            <path
              d={
                'M' +
                project(-nearX, nearZ, 72) +
                'L' +
                project(nearX, nearZ, 72) +
                'L' +
                project(nearX, -nearZ, 72) +
                'M' +
                project(nearX, nearZ, 72) +
                'L' +
                project(nearX, nearZ, 0)
              }
              stroke="#66818c"
              fill="none"
              vectorEffect="non-scaling-stroke"
              strokeWidth="1.5"
              strokeLinejoin="round"
            />
          </g>
        </g>
      )}
      {approach > 0 && (
        <g
          aria-label="Die magnification"
          opacity={ease(approach / 0.48)}
          transform={`translate(${cx} ${cy}) scale(${detailSize}) translate(-233 -143)`}
        >
          {children}
        </g>
      )}
    </>
  )
}
