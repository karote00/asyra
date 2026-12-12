import { useState } from 'react'
import { scenes } from '../domain/communications'
import { stamp } from '../domain/district'
import { useSummary, useTime, useChoice } from './context'
import { t } from '../i18n/text'
import { Tool } from './icons'

function Manifest({ close }: { close: () => void }) {
  const time = useTime(),
    { network } = useSummary(),
    { terminal } = useChoice()

  return (
    <aside className="manifest" aria-label={t('Delivery history')}>
      <div className="row">
        <strong>{t('Delivery history')}</strong>
        <Tool icon="close" label="Close" run={close} />
      </div>
      <p>
        {t(
          'The scene and path are simulated ground truth. A satellite link cannot restore a failed camera.'
        )}
      </p>
      <table>
        <thead>
          <tr>
            <th>{t('Image')}</th>
            <th>{t('Acquired at')}</th>
            <th>{t('Delivered at')}</th>
          </tr>
        </thead>
        <tbody>
          {scenes.map(({ capture, delivery }, i) => {
            const acquired = (capture <= time && terminal) || i === 0
            const received = i <= network.image

            return (
              <tr key={capture} className={network.image === i ? 'mint' : ''}>
                <td>{i ? 'Q-' + String(i).padStart(2, '0') : t('Before')}</td>
                <td>{acquired ? stamp(capture) : '—'}</td>
                <td>
                  {received
                    ? stamp(delivery)
                    : t(acquired ? 'Receiving' : 'Pending')}
                </td>
              </tr>
            )
          })}
        </tbody>
      </table>
      <p>
        {t(
          'Each pass is simulated. The last image stays on screen until a newer scene arrives.'
        )}
      </p>
      <div className="row">
        <span>
          {t('Last sensor sample')} {stamp(network.received)}
        </span>
        <span className="gold end">
          {t('Queued')} {network.queued}
        </span>
      </div>
    </aside>
  )
}

export function Receipt() {
  const [open, set] = useState(false)

  return (
    <>
      <button
        className="receipt"
        aria-expanded={open}
        onClick={() => set(!open)}
      >
        {t('Delivery history')}
      </button>
      {open && <Manifest close={() => set(false)} />}
    </>
  )
}
