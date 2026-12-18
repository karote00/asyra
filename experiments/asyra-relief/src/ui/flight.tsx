import { useLanguage } from '../i18n/locale'
import { compareKeys } from '../runtime/comparison'
import { remainingCameras } from '../runtime/cameras'
import { useState } from 'react'
import { stamp } from '../domain/exercises'
import type { Pose } from '../domain/simulation'
import { keys, type Transport } from '../runtime/console'
import { useDesk, useValue } from './session'
import { Icon, Tool } from './icons'

function LiveLabel() {
  const { t } = useLanguage()
  const time = useValue(compareKeys.time, 0)

  return (
    <span className="absolute top-3 left-3 rounded bg-panel/90 px-2 py-1 font-mono text-[11px] text-mint">
      {t('LIVE')} - {stamp(time)}
    </span>
  )
}

function Instruments({ compact }: { compact: boolean }) {
  const { t } = useLanguage()
  const pose = useValue<(Pose & { time: number }) | undefined>(
    keys.telemetry,
    undefined
  )
  const rate = useValue<Transport | undefined>(keys.playback, undefined)
  const held = useValue(keys.hold, false)
  const heading = pose
    ? (Math.round((pose.heading * 180) / Math.PI) + 450) % 360
    : 0
  let status = 'REPLAY'

  if (rate?.live) {
    status = 'LIVE'
  }

  if (held) {
    status = 'HELD'
  }

  return (
    <div className="pointer-events-none absolute inset-0 bg-linear-to-t from-black/65 via-transparent to-black/25 font-mono text-[11px] text-white">
      <span className="absolute top-3 left-3 flex items-center gap-1.5 rounded bg-black/60 px-2 py-1 font-semibold">
        <span
          className={
            'size-1.5 rounded-full ' +
            (status === 'LIVE' ? 'bg-mint' : 'bg-amber')
          }
        />
        {t(status)}
      </span>
      <span className="absolute top-3.5 right-4 [text-shadow:0_1px_3px_black]">
        {pose && stamp(pose.time)}
      </span>
      <svg
        width="52"
        height="52"
        viewBox="0 0 52 52"
        className="absolute top-1/2 left-1/2 -translate-1/2 opacity-80 drop-shadow"
        aria-hidden="true"
      >
        <path
          d="M6 16V6h10M36 6h10v10M46 36v10H36M16 46H6V36M22 26h8M26 22v8"
          stroke="white"
          fill="none"
          strokeWidth="1.4"
        />
      </svg>
      <div className="absolute inset-x-4 bottom-3 flex justify-between font-medium">
        <span>
          {t('ALT')} {Math.round((pose?.height ?? 0) * 10)} m
        </span>
        {!compact && (
          <span>
            {t('HDG')} {String(heading).padStart(3, '0')}°
          </span>
        )}
        <span>
          {t('SPD')} {Math.round((pose?.speed ?? 0) * 3.6)} km/h
        </span>
      </div>
    </div>
  )
}

export function Aerial() {
  const { t } = useLanguage()
  const { exercise, commands } = useDesk()
  const i = useValue(keys.unit, 0)
  const held = useValue(keys.hold, false)
  const angle = useValue(keys.overhead, false)
  const [large, set] = useState(false)
  const wall = useValue(keys.wall, false)
  const compare = useValue(compareKeys.open, false)

  return (
    <section
      aria-label={t('Aerial camera')}
      className={
        large
          ? 'fixed inset-2 z-40 flex flex-col rounded-lg border border-line bg-panel shadow-2xl'
          : 'relative shrink-0 border-b border-line'
      }
    >
      <div className="flex h-13 items-center gap-2 px-4">
        <span className="text-mint">
          <Icon name="camera" />
        </span>
        <h2 className="text-sm font-semibold">{exercise.aircraft[i].name}</h2>
        <span className="hidden text-xs text-muted min-[1450px]:inline">
          {t(exercise.aircraft[i].role)}
        </span>
        <div className="ml-auto flex">
          <Tool
            name="grid"
            active={wall}
            label={wall ? 'Single camera' : 'All cameras'}
            action={() => commands?.wall()}
          />
          <Tool
            name="split"
            active={compare}
            label={compare ? 'Close comparison' : 'Compare with live'}
            action={() => commands?.compare()}
          />
          <Tool
            name="angle"
            active={angle}
            label={angle ? 'Oblique view' : 'Overhead view'}
            action={() => commands?.overhead()}
          />
          <Tool
            name="hold"
            active={held}
            label={held ? 'Resume image' : 'Hold image'}
            action={() => commands?.hold()}
          />
          <Tool
            name={large ? 'close' : 'expand'}
            label={large ? 'Restore view' : 'Expand view'}
            action={() => set(!large)}
          />
        </div>
      </div>
      <div
        className={
          'relative grid grid-cols-2 gap-px overflow-hidden bg-line ' +
          (large ? 'flex-1' : 'h-[clamp(155px,26vh,300px)]')
        }
      >
        <div
          className={
            'relative col-start-1 row-start-1 min-w-0 ' +
            (compare ? '' : 'col-span-2')
          }
        >
          <div id="flight" className="absolute inset-0" />
          <Instruments compact={compare && !large} />
        </div>
        <div
          className={
            'relative col-start-2 row-start-1 min-w-0 ' +
            (compare ? '' : 'invisible')
          }
        >
          <div className="absolute inset-0" id="comparison" />
          <LiveLabel />
        </div>
      </div>
      {/* Keep the dormant renderers at their pane dimensions so showing
          a camera does not resize its WebGL drawing buffer. */}
      <div
        className={
          'grid grid-cols-2 gap-px bg-line ' +
          (wall ? '' : 'invisible absolute inset-x-0 bottom-0')
        }
      >
        {remainingCameras(i).map((index, slot) => (
          <div
            key={slot}
            className="relative h-[clamp(92px,14vh,160px)] bg-panel"
          >
            <div
              id={slot === 0 ? 'left' : 'right'}
              className="absolute inset-0"
            />
            <button
              onClick={() => commands?.select(index)}
              aria-label={t('Follow ') + exercise.aircraft[index].name}
              className="absolute inset-0 flex items-end bg-linear-to-t from-black/85 via-transparent to-transparent p-2 font-mono text-[11px] font-semibold hover:ring-1 hover:ring-inset hover:ring-mint"
            >
              {exercise.aircraft[index].name}
            </button>
          </div>
        ))}
      </div>
    </section>
  )
}
