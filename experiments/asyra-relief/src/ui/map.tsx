import { useLanguage } from '../i18n/locale'
import { WeatherLegend } from './weather'
import { useState } from 'react'
import { hex, type Report } from '../domain/exercises'
import { places, viewKey } from '../views/map'
import { keys } from '../runtime/console'
import { logKeys, type Responses } from '../runtime/log'
import { Icon, Tool } from './icons'
import { useDesk, useValue } from './session'

function Markers() {
  const { t, describe } = useLanguage()
  const { report, open, adding } = useDesk()
  const view = useValue(viewKey, { scale: 1, x: 0, y: 0 })
  const reports = useValue<Report[]>(logKeys.visible, [])
  const entries = useValue<Responses>(logKeys.entries, {})

  return reports.map((site) => {
    const done = entries[site.id]?.reviewed
    const tint = { Urgent: 'bg-coral', Watch: 'bg-amber', Info: 'bg-sky-300' }[
      site.priority
    ]

    return (
      <div
        key={site.id}
        style={{
          transform:
            'translate3d(' +
            (site.x * view.scale + view.x) +
            'px,' +
            (site.y * view.scale + view.y) +
            'px,0)'
        }}
        className="absolute top-0 left-0"
      >
        <button
          disabled={adding}
          onClick={() => open(site.id)}
          aria-label={t('Open ') + describe(site, 'title')}
          title={describe(site, 'title')}
          aria-pressed={report === site.id}
          className={
            'pointer-events-auto absolute grid size-7 -translate-1/2 rotate-45 place-items-center rounded-md border-2 border-panel text-panel shadow-lg hover:scale-110 aria-pressed:ring-2 aria-pressed:ring-white ' +
            (done ? 'bg-mint' : tint)
          }
        >
          <span className="-rotate-45">
            <Icon name={done ? 'check' : 'alert'} size={16} />
          </span>
        </button>
      </div>
    )
  })
}

function MapControls() {
  const { t } = useLanguage()
  const { commands, exercise } = useDesk()
  const weather = useValue(keys.weather, false)
  const [layers, set] = useState(false)
  const area = useValue(keys.area, true),
    trails = useValue(keys.trails, true)

  return (
    <div className="pointer-events-none absolute top-4 right-4 flex gap-2 sm:flex-col">
      <div className="pointer-events-auto flex rounded-lg border border-white/15 bg-panel/95 p-0.5 sm:flex-col shadow-md">
        <Tool name="plus" label="Zoom in" action={() => commands?.zoom(1.35)} />
        <Tool
          name="minus"
          label="Zoom out"
          action={() => commands?.zoom(1 / 1.35)}
        />
        <Tool name="fit" label="Reset map" action={() => commands?.reset()} />
      </div>
      <div className="pointer-events-auto flex rounded-lg border border-white/15 bg-panel/95 p-0.5 sm:flex-col shadow-md">
        <Tool
          name="locate"
          label="Locate aircraft"
          action={() => commands?.locate()}
        />
        <Tool
          name="layers"
          label="Map layers"
          active={layers}
          action={() => set(!layers)}
        />
      </div>
      {layers && (
        <div className="pointer-events-auto absolute top-12 right-0 w-44 sm:top-27 sm:right-12 space-y-3 rounded-lg border border-line bg-panel p-4 text-sm shadow-lg">
          <label className="flex items-center gap-2">
            <input
              type="checkbox"
              checked={trails}
              onChange={() => commands?.paths()}
              className="accent-mint"
            />
            {t('Flight paths')}
          </label>
          <label className="flex items-center gap-2">
            <input
              type="checkbox"
              checked={area}
              onChange={() => commands?.area()}
              className="accent-mint"
            />
            {t(exercise.hazard)}
          </label>
          <label className="flex items-center gap-2">
            <input
              type="checkbox"
              checked={weather}
              onChange={() => commands?.weather()}
              className="accent-mint"
            />
            {t('Weather grid')}
          </label>
        </div>
      )}
    </div>
  )
}

function Fleet() {
  const { exercise, commands } = useDesk()
  const selected = useValue(keys.unit, 0)

  return (
    <div className="absolute bottom-4 left-1/2 flex max-w-[96%] -translate-x-1/2 gap-1 rounded-xl border border-white/15 bg-panel/95 p-1.5 shadow-xl">
      {exercise.aircraft.map((unit, i) => (
        <button
          key={unit.name}
          onClick={() => commands?.select(i)}
          aria-pressed={selected === i}
          className="flex items-center gap-1.5 rounded-lg border border-transparent px-2 py-2 text-xs font-semibold whitespace-nowrap hover:bg-white/5 aria-pressed:border-white/20 aria-pressed:bg-white/10 sm:px-4 sm:py-2.5 sm:text-sm"
        >
          <span style={{ color: hex(unit.color) }}>
            <Icon name={i === 0 ? 'helicopter' : 'drone'} size={19} />
          </span>
          {unit.name}
        </button>
      ))}
    </div>
  )
}

export function SituationMap() {
  const { t } = useLanguage()
  const { exercise, commands, adding } = useDesk()

  return (
    <section
      aria-label={t('Situation map')}
      className="relative min-h-[440px] min-w-0 overflow-hidden bg-[#223a3d] lg:min-h-0"
    >
      <div
        data-raster
        id="base"
        className="pointer-events-none absolute inset-0"
      />
      <div
        data-surface
        id="map"
        className="absolute inset-0 cursor-grab active:cursor-grabbing"
      />
      <div id="labels" className="pointer-events-none absolute inset-0">
        {places(exercise).map(([name, x, y]) => (
          <div
            key={name}
            data-x={x}
            data-y={y}
            className="absolute top-0 left-0 hidden sm:block"
          >
            <span className="block -translate-x-1/2 text-[11px] font-bold tracking-[0.16em] whitespace-nowrap text-white/80 uppercase [text-shadow:0_1px_4px_black]">
              {t(name)}
            </span>
          </div>
        ))}
        <Markers />
      </div>
      <div id="fleet" className="pointer-events-none absolute inset-0">
        {exercise.aircraft.map((unit, i) => (
          <button
            key={unit.name}
            aria-label={t('Track ') + unit.name}
            onClick={() => commands?.select(i)}
            className="pointer-events-auto absolute top-0 left-0 rounded border border-white/15 bg-panel/95 px-2 py-1 font-mono text-[11px] font-bold tracking-wide uppercase shadow-md hover:border-white"
          >
            {unit.name}
          </button>
        ))}
      </div>
      <div className="pointer-events-none absolute top-4 left-4 hidden gap-3 min-[365px]:flex rounded-lg border border-white/15 bg-panel/90 px-3 py-2.5 shadow-md">
        <span className="flex flex-col items-center font-mono text-[10px]">
          N
          <svg viewBox="0 0 16 20" className="h-4" aria-hidden="true">
            <path d="M8 0 0 20l8-4 8 4z" fill="#e5f7f5" />
            <path d="M8 0v16l8 4z" fill="#689788" />
          </svg>
        </span>
        <div>
          <h2 className="text-sm font-semibold">{t(exercise.region)}</h2>
          <span className="flex items-center gap-1.5 text-[11px] text-muted">
            <span
              className={
                'size-2 rounded-sm ' +
                (exercise.id === 'fire' ? 'bg-amber' : 'bg-sky-300')
              }
            />
            {t(exercise.hazard)}
          </span>
        </div>
      </div>
      {adding && (
        <div className="pointer-events-none absolute inset-0 grid place-items-center">
          <span className="grid size-9 place-items-center rounded-full bg-panel text-mint ring-2 ring-mint">
            <Icon name="plus" />
          </span>
          <span className="absolute top-[58%] rounded-md bg-panel p-2 text-sm">
            {t('Pan to position the pin')}
          </span>
        </div>
      )}
      <WeatherLegend />
      <MapControls />
      <Fleet />
      <div
        id="scale"
        className="pointer-events-none absolute bottom-5 left-5 hidden border-b-2 border-white/80 pb-1 text-center font-mono text-xs [text-shadow:0_1px_3px_black] min-[1200px]:block"
      />
    </section>
  )
}
