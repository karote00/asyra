import { t } from '../i18n/text'
import { stamp } from '../domain/district'
import type { Itinerary } from '../domain/model'
import { keys } from '../runtime/start'
import { useOps, useValue, useSummary } from './context'

const labels = ['Before', 'After main shock', 'After aftershock']
const empty: { entries: Itinerary } = { entries: [] }

export const useJourney = () => useValue(keys.itinerary, empty).entries

function describe(row: Itinerary[number]) {
  if (row.closed) {
    return t('Stairs closed')
  }

  if (row.exit < 0) {
    return t('Roads disconnected')
  }

  return [
    t(row.exit ? 'East exit' : 'West exit'),
    t(row.meeting),
    row.distance + ' m'
  ].join(' - ')
}

export const journeyLines = (rows: Itinerary) =>
  rows.map((row, i) =>
    [t(labels[i]), stamp(row.time), describe(row)].join(' - ')
  )

export function Journey() {
  const entries = useJourney()
  const { stage } = useSummary()
  const ops = useOps()

  return (
    <div className="journey" role="group" aria-label={t('Meeting point drill')}>
      <b>{t('Meeting point drill')}</b>
      <p>
        {t('Select a stage to compare outdoor distances on the fictional map.')}
      </p>
      {entries.map((row, i) => (
        <button
          key={row.time}
          aria-pressed={stage === i}
          onClick={() => ops?.seek(row.time)}
        >
          <span>{t(labels[i])}</span>
          <span className={'end ' + (row.exit < 0 ? 'warn' : 'mint')}>
            {describe(row)}
          </span>
        </button>
      ))}
    </div>
  )
}
