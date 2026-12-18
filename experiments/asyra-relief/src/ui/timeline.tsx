import { useLanguage } from '../i18n/locale'
import { origin, stamp } from '../domain/exercises'
import { keys, type Transport } from '../runtime/console'
import { useDesk, useValue } from './session'
import { Tool, Icon } from './icons'
import { Clock } from './header'

export function Timeline() {
  const { t } = useLanguage()
  const { commands } = useDesk()
  const { edge, rate, live } = useValue<Transport>(keys.playback, {
    edge: origin,
    rate: 1,
    live: true,
    time: origin
  })

  return (
    <section
      aria-label={t('Playback')}
      className="relative z-10 flex shrink-0 flex-wrap items-center justify-between gap-2 border-t border-line bg-panel px-3 py-3 md:flex-nowrap md:gap-5 md:px-5"
    >
      <div className="flex items-center gap-1">
        <Tool
          name="rewind"
          label="Back 30 seconds"
          action={() => commands?.skip(-30)}
        />
        <button
          aria-label={t(rate ? 'Pause' : 'Play')}
          onClick={() => commands?.speed(rate ? 0 : 1)}
          className="grid size-10 place-items-center rounded-full bg-mint text-panel hover:brightness-110"
        >
          <Icon name={rate ? 'pause' : 'play'} size={18} />
        </button>
        <Tool
          name="forward"
          label="Forward 30 seconds"
          action={() => commands?.skip(30)}
        />
        <div className="ml-1 flex flex-col gap-1">
          <Clock />
          <span className="font-mono text-[10px] tracking-widest text-muted">
            {rate === 0 ? t('PAUSED') : live && t('LIVE')}
            {rate > 0 && !live && t('REPLAY')}
          </span>
        </div>
      </div>
      <div className="order-last min-w-0 basis-full md:order-0 md:flex-1">
        <div id="trace" className="h-10 cursor-ew-resize" />
        <div className="pointer-events-none flex justify-between font-mono text-[10px] text-muted">
          {[0, 1, 2, 3, 4, 5, 6].map((i) => (
            <span key={i} className={i % 2 ? 'hidden md:inline' : ''}>
              {stamp((edge * i) / 6)}
            </span>
          ))}
        </div>
      </div>
      <div className="flex items-center gap-2">
        <select
          aria-label={t('Playback speed')}
          className="rounded-md border border-line bg-raised p-1.5 font-mono text-xs"
          value={rate || 1}
          onChange={(e) => commands?.speed(Number(e.target.value))}
        >
          <option value="1">1x</option>
          <option value="2">2x</option>
          <option value="4">4x</option>
        </select>
        <button
          aria-label={t('Return to live')}
          aria-pressed={live}
          onClick={() => commands?.live()}
          className="flex items-center gap-1.5 rounded-md border border-line px-3 py-2 text-xs font-bold tracking-wider text-muted hover:text-white aria-pressed:border-mint/40 aria-pressed:bg-mint/10 aria-pressed:text-mint"
        >
          <Icon name="radio" size={15} />
          {t('LIVE')}
        </button>
      </div>
    </section>
  )
}
