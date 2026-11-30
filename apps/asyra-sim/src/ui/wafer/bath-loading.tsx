import type { SpatialCamera } from '@asyra/preset/spatial'
import { bathColor, resistColor, siliconColor } from './material-views'
import { cameraAxes } from './wafer-camera'

/** Supply, vessel and carrier share an equipment-scale orthographic view. */
export function BathLoading({
  progress,
  camera
}: {
  progress: number
  camera: SpatialCamera
}) {
  const { sinYaw, cosYaw, sinTilt, cosTilt } = cameraAxes(camera)
  const fill = Math.min(1, progress / 0.6)
  const water = 56 * Math.max(0, (fill - 0.08) / 0.92)
  const descent = Math.max(0, (progress - 0.6) / 0.4)
  const waferHeight = 112 - 56 * descent
  const scale = Math.min(
    1,
    193 /
      (sinTilt * (300 * Math.abs(sinYaw) + 110 * Math.abs(cosYaw)) +
        cosTilt * 145)
  )

  const project = (x: number, z: number, h: number) => [
    233 + scale * (x * cosYaw - z * sinYaw),
    142 + scale * ((x * sinYaw + z * cosYaw) * sinTilt - (h - 70) * cosTilt)
  ]

  const pt = (x: number, z: number, h: number) => project(x, z, h).join(',')

  const ring = (height: number) =>
    [
      pt(-150, -55, height),
      pt(150, -55, height),
      pt(150, 55, height),
      pt(-150, 55, height)
    ].join(' ')

  const corners = [
    [-150, -55],
    [150, -55],
    [150, 55],
    [-150, 55]
  ]
  const nearX = sinYaw >= 0 ? 150 : -150,
    nearZ = cosYaw >= 0 ? 55 : -55
  const rim = corners
    .map(([x, z]) => 'M' + pt(x, z, 0) + 'L' + pt(x, z, 77))
    .join('')
  const spout = project(-107, -8, 132)
  const streamHeight =
    (132 - water) * Math.min(1, fill / 0.08) * cosTilt * scale
  const wafer = Array.from({ length: 64 }, (_, i) => {
    const angle = (i * 2 * Math.PI) / 64

    return pt(25 + 46 * Math.cos(angle), 46 * Math.sin(angle), 0)
  }).join(' ')

  return (
    <svg
      viewBox="0 0 466 260"
      role="img"
      aria-label="Etchant supply and wafer immersion"
      tabIndex={0}
      aria-keyshortcuts="ArrowLeft ArrowRight ArrowUp ArrowDown Home"
      className="block w-full cursor-grab touch-none select-none active:cursor-grabbing focus-visible:outline focus-visible:outline-2"
    >
      <text x="18" y="24" fill="#243850" fontSize="15" fontWeight="600">
        {fill < 1 ? 'Filling bath' : 'Lowering wafer'}
      </text>
      <polygon points={ring(0)} fill="#dce8ec" />
      <polygon
        points={ring(water)}
        data-testid="etchant-level"
        fill={bathColor}
        fillOpacity=".60"
      />
      <polygon
        points={[
          pt(-nearX, nearZ, 0),
          pt(nearX, nearZ, 0),
          pt(nearX, nearZ, water),
          pt(-nearX, nearZ, water)
        ].join(' ')}
        fill={bathColor}
        fillOpacity=".6"
      />
      <polygon
        points={[
          pt(nearX, -nearZ, 0),
          pt(nearX, nearZ, 0),
          pt(nearX, nearZ, water),
          pt(nearX, -nearZ, water)
        ].join(' ')}
        fill={bathColor}
        fillOpacity=".42"
      />
      <path
        d={
          'M' +
          pt(-159, -8, 144) +
          'L' +
          pt(-107, -8, 144) +
          'L' +
          spout.join(',')
        }
        fill="none"
        stroke="#576d7a"
        strokeWidth="9"
        strokeLinejoin="round"
      />
      {fill < 1 && (
        <rect
          aria-label="Incoming etchant"
          x={spout[0] - 2}
          y={spout[1]}
          width="4"
          height={streamHeight}
          rx="2"
          fill="#3287c4"
        />
      )}
      <g
        aria-label="Wafer holder"
        transform={`translate(0 ${-waferHeight * cosTilt * scale})`}
      >
        <polygon
          points={wafer}
          fill={siliconColor}
          transform={`translate(0 ${3 * scale * cosTilt})`}
        />
        <polygon
          points={wafer}
          fill={resistColor}
          stroke="#b98649"
          strokeWidth="1"
        />
        <path
          d={'M' + pt(70, 0, 0) + 'L' + pt(78, 0, 0) + 'L' + pt(78, 0, 38)}
          stroke="#536a77"
          strokeWidth="4"
          fill="none"
        />
      </g>
      <path
        aria-label="Bath vessel"
        d={'M' + ring(0) + 'ZM' + ring(77) + 'Z' + rim}
        fill="none"
        stroke="#607b88"
        strokeWidth="2"
        strokeLinejoin="round"
      />
    </svg>
  )
}
