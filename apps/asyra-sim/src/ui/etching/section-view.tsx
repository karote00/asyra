import { formatSeconds } from '../../presentation/format-seconds'
import { useEffect, useState } from 'react'
import { PlaybackClock } from '@asyra/simulation'
import type { EtchingInput, EtchingSlice } from '../../analysis/etching/model'
import type { EtchingRun } from '../../analysis/etching/result'

const microns = (m: number) => (m * 1e6).toFixed(3)

function profile(slice: EtchingSlice, scale: number) {
  const points = []

  for (let i = 0; i < slice.contour.length; i += 2) {
    points.push(`${slice.contour[i] * scale},${slice.contour[i + 1] * scale}`)
  }

  return points.join(' ')
}

export function SectionView({
  source,
  run,
  comparison
}: {
  source: EtchingInput
  run?: EtchingRun
  comparison?: EtchingRun
}) {
  const [index, setIndex] = useState((run?.slices.length ?? 1) - 1)
  const [rate, setRate] = useState(1)
  const [playing, setPlaying] = useState(false)
  const [zoom, setZoom] = useState(1)
  const [clock] = useState(
    () =>
      new PlaybackClock({
        request: (fn) => requestAnimationFrame(fn),

        cancel: (id) => cancelAnimationFrame(id),

        now: () => performance.now()
      })
  )

  function pause() {
    clock.pause()
    setPlaying(false)
  }

  useEffect(() => {
    const hide = () => {
      if (document.hidden) {
        clock.pause()
        setPlaying(false)
      }
    }

    document.addEventListener('visibilitychange', hide)

    return () => {
      clock.pause()
      document.removeEventListener('visibilitychange', hide)
    }
  }, [clock])
  const slice = run?.slices[index]
  const points = slice
    ? profile(slice, 800 / (run?.source.width ?? source.width))
    : undefined
  const other =
    slice &&
    comparison?.slices.find(
      (candidate) => Math.abs(candidate.time - slice.time) <= 1e-12
    )
  const input = run?.source ?? source
  const scale = 800 / input.width
  const halfOpening = (input.opening * scale) / 2
  const height = input.thickness * scale

  function play() {
    if (!run || run.slices.length < 2) {
      return
    }

    const from = index === run.slices.length - 1 ? 0 : index
    const interval = run.source.duration / (run.slices.length - 1)

    setIndex(from)
    setPlaying(true)
    clock.play(
      run.slices[from].time / rate,
      run.source.duration / rate,
      (t) =>
        setIndex(
          Math.min(
            run.slices.length - 1,
            Math.floor((t * rate) / interval + 1e-12)
          )
        ),
      () => {
        setIndex(run.slices.length - 1)
        setPlaying(false)
      }
    )
  }

  return (
    <section
      className="min-w-0 bg-sim-surface p-5 max-[780px]:p-[14px]"
      aria-label="Section profile"
    >
      <div className="flex flex-wrap items-center gap-x-5 gap-y-2 [&_label]:flex-row [&_label]:items-center [&_label]:whitespace-nowrap">
        <h2>Section profile</h2>
        <label>
          View scale
          <select
            aria-label="View scale"
            value={zoom}
            onChange={(e) => setZoom(Number(e.target.value))}
          >
            <option value={1}>1×</option>
            <option value={2}>2×</option>
            <option value={4}>4×</option>
          </select>
        </label>
      </div>
      <svg
        className="mt-4 mb-2 block h-[clamp(180px,28vw,380px)] w-full border border-sim-viewport-divider bg-sim-viewport"
        aria-label="Material section and stored interfaces"
        role="img"
        viewBox={[
          -430 / zoom,
          -30 / zoom,
          860 / zoom,
          (height + 65) / zoom
        ].join(' ')}
        preserveAspectRatio="xMidYMin meet"
      >
        <rect x={-400} y={0} width={800} height={height} fill="#d6e5ed" />
        <path
          d={`M -400 -3 H ${-halfOpening} M ${halfOpening} -3 H 400`}
          stroke="#697f8f"
          strokeWidth={6}
        />
        {slice && (
          <>
            <polygon points={points} fill="var(--sim-viewport)" />
            <polyline
              points={points}
              fill="none"
              stroke="#64d2bd"
              strokeWidth={2.5}
              vectorEffect="non-scaling-stroke"
            />
          </>
        )}
        {other && (
          <polyline
            points={profile(other, scale)}
            fill="none"
            stroke="#ffbd59"
            strokeDasharray="7 4"
            strokeWidth={2}
            vectorEffect="non-scaling-stroke"
          />
        )}
      </svg>
      <p>
        Section width {microns(input.width)} µm - Depth increases downward -
        Lateral [011], surface normal [100]
      </p>
      {run && slice ? (
        <>
          <div className="flex flex-wrap items-center gap-3 [&_label]:flex-row [&_label]:items-center [&_label]:whitespace-nowrap [&_label:has(input)]:w-full [&_label:has(input)]:max-w-[29rem]">
            <button
              disabled={run.slices.length < 2}
              onClick={playing ? pause : play}
            >
              {playing ? 'Pause' : 'Play'}
            </button>
            <label>
              Stored slice
              <input
                type="range"
                min={0}
                max={run.slices.length - 1}
                value={index}
                onChange={(e) => {
                  pause()
                  setIndex(Number(e.target.value))
                }}
              />
            </label>
            <output
              aria-label="Process time"
              className="text-right tabular-nums"
              style={{
                minWidth: formatSeconds(run.source.duration).length + 2 + 'ch'
              }}
            >
              {formatSeconds(slice.time)} s
            </output>
            <label>
              Playback rate
              <select
                aria-label="Playback rate"
                value={rate}
                onChange={(e) => {
                  pause()
                  setRate(Number(e.target.value))
                }}
              >
                {[0.5, 1, 2, 4].map((n) => (
                  <option value={n} key={n}>
                    {n}×
                  </option>
                ))}
              </select>
            </label>
          </div>
          <table className="my-4 w-full max-w-[48rem] border-collapse tabular-nums [&_td]:border-b [&_th]:border-b [&_td]:border-sim-divider [&_th]:border-sim-divider [&_th]:px-1 [&_td]:px-1 [&_th]:py-2 [&_td]:py-2 [&_td]:text-right [&_th]:text-right [&_th:first-child]:text-left">
            <caption className="mb-2 text-left font-[650]">
              Stored measurements at {formatSeconds(slice.time)} s
            </caption>
            <thead>
              <tr>
                <th>Measurement</th>
                <th>Selected run</th>
                {comparison && <th>Comparison</th>}
              </tr>
            </thead>
            <tbody>
              {(
                [
                  ['depth', 'Maximum depth'],
                  ['remaining', 'Remaining thickness'],
                  ['leftUndercut', 'Left undercut'],
                  ['rightUndercut', 'Right undercut'],
                  ['rightWallAngle', 'Right wall angle']
                ] as const
              ).map(([key, label]) => {
                const format = (s?: EtchingSlice) => {
                  if (s?.[key] == null) {
                    return 'Unavailable'
                  }

                  return key === 'rightWallAngle'
                    ? s[key].toFixed(2) + '°'
                    : microns(s[key]) + ' µm'
                }

                return (
                  <tr key={key}>
                    <th>{label}</th>
                    <td>{format(slice)}</td>
                    {comparison && <td>{format(other)}</td>}
                  </tr>
                )
              })}
            </tbody>
          </table>
          {comparison && (
            <p>
              {other
                ? 'Dashed line shows the comparison at the same stored time and section origin.'
                : 'No matching stored time in the comparison run.'}
            </p>
          )}
          <p>
            {run.source.method} - {run.source.resolution} angular intervals -{' '}
            {microns(run.source.opening)} µm opening -{' '}
            {microns(run.source.slow)} to {microns(run.source.fast)} µm/s -{' '}
            {formatSeconds(run.source.duration)} s
          </p>
          <p>
            Worker buffers {run.workingBytes.toLocaleString()} bytes - Numerical
            output {run.outputBytes.toLocaleString()} bytes
          </p>
        </>
      ) : (
        <p>Run the experiment to measure the etched interface.</p>
      )}
    </section>
  )
}
