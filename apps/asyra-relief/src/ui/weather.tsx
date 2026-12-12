import { useLanguage } from '../i18n/locale'
import { stamp, type Point } from '../domain/exercises'
import { stations, weatherNames, type WeatherSummary } from '../domain/weather'
import { keys } from '../runtime/console'
import { useDesk, useValue } from './session'
import { Icon } from './icons'

function useWeather() {
  const { exercise, commands } = useDesk()
  const reading = useValue<WeatherSummary | undefined>(keys.reading, undefined)
  const rain = exercise.id === 'flood'

  return {
    reading,
    commands,
    rain,
    unit: rain ? ' mm/h' : ' °C',
    label: weatherNames[exercise.id]
  }
}

export function StationReading({ site }: { site: Point }) {
  const { t } = useLanguage()
  const { reading, commands, unit, label } = useWeather()

  if (!reading) {
    return null
  }

  const value = commands?.measure(site, reading.time)

  if (value === undefined) {
    return null
  }

  return (
    <div
      role="group"
      aria-label={t('Station at report')}
      className="flex items-center gap-2 rounded-md bg-raised p-2 text-xs text-muted"
    >
      <Icon name="locate" size={14} />
      <span>{t(label)}</span>
      <span className="font-mono text-white">
        {value.toFixed(1)}
        {unit}
      </span>
      <span className="ml-auto font-mono">{stamp(reading.time)}</span>
    </div>
  )
}

export function WeatherLegend() {
  const { t } = useLanguage()
  const { reading, commands, unit, rain, label } = useWeather()

  if (!reading) {
    return null
  }

  return (
    <section
      aria-label={t('Weather grid')}
      className="absolute top-22 left-4 w-40 rounded-lg border border-white/15 bg-panel/95 p-2 text-left text-xs leading-4 shadow-md sm:w-46 sm:p-3 sm:leading-5"
    >
      <div className="flex items-center justify-between">
        <strong>{t(label)}</strong>
        <button
          className="-m-1 rounded p-1 text-muted hover:text-white"
          onClick={() => commands?.weather()}
          aria-label={t('Hide weather')}
          title={t('Hide weather')}
        >
          <Icon name="close" size={14} />
        </button>
      </div>
      <div
        className={
          'my-1 sm:my-2 h-1 rounded bg-linear-to-r from-transparent ' +
          (rain ? 'to-cyan-300' : 'to-orange-400')
        }
      />
      <div className="flex justify-between">
        <span className="text-muted">{t('Mean')}</span>
        <span className="font-mono">
          {reading.average.toFixed(1)}
          {unit}
        </span>
      </div>
      <button
        onClick={() => commands?.inspectPeak(reading)}
        title={t('Pause and locate peak')}
        aria-label={t('Pause and locate peak')}
        className="group flex w-full items-center gap-1 hover:text-mint"
      >
        <span className="text-muted group-hover:text-mint">{t('Peak')}</span>
        <span className="text-mint">
          <Icon name="locate" size={12} />
        </span>
        <span className="ml-auto font-mono">
          {reading.peak.toFixed(1)}
          {unit}
        </span>
      </button>
      <p className="mt-1 text-[10px] text-muted">
        {stations.toLocaleString('en-US')} {t('simulated stations')}
      </p>
    </section>
  )
}
