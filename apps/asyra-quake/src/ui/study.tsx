import { sites } from '../domain/district'
import { oscillator } from '../domain/response'
import { keys } from '../runtime/start'
import { t } from '../i18n/text'
import { useChoice, useOps, useValue } from './context'
import { assessments } from '../domain/assessments'

export function BuildingStudy() {
  const { site, retrofit } = useChoice(),
    ops = useOps()
  const building = sites[site]
  const example = assessments[building.id]
  const values = useValue<{ peaks: number[][] }>(keys.study, { peaks: [] })
    .peaks[site]

  if (!values) {
    return null
  }

  const scale = Math.max(...values)
  const spec = oscillator(building.period, retrofit)

  return (
    <div className="study" id="assessment" tabIndex={-1}>
      <div className="row">
        <b>{t(building.name)}</b>
        <span className="dim">
          {building.year} - {t(building.material)} - {building.levels}F
        </span>
      </div>
      <div className="record" role="group" aria-label={t('Sample assessment')}>
        <div className="row">
          <b>{t('Sample assessment')}</b>
          <strong className="gold end">{t(example.summary)}</strong>
        </div>
        <p>{t(example.note)}</p>
      </div>
      <div className="row">
        <span>{t('Exercise peaks')} (mm)</span>
        <button className="end" onClick={() => ops?.seek(4)}>
          {t('Review at peak shaking')}
        </button>
      </div>
      <div role="group" aria-label={t('Peak comparison')}>
        {values.map((value, i) => (
          <button
            key={i}
            className="pair"
            aria-pressed={retrofit === !!i}
            onClick={() => ops?.select({ retrofit: !!i })}
          >
            <span>{t(i ? 'Retrofit' : 'Original')}</span>
            <span className="track">
              <i style={{ width: (value * 100) / scale + '%' }} />
            </span>
            <b>{value.toFixed(1)}</b>
          </button>
        ))}
      </div>
      <div className="dim">
        {t('Model period')} {spec.period.toFixed(2)} s {t('Damping')}{' '}
        {Math.round(spec.damping * 100)}%
      </div>
      <p>
        {t('Illustrative response, not a capacity rating or damage forecast.')}
      </p>
    </div>
  )
}
