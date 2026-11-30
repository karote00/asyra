import { useEffect, useRef, useState } from 'react'
import {
  createArmBenchView,
  initialAngles,
  type JointAngles,
  type BenchTool
} from '../engine/arm-bench-view'
import { LanguageSelector, useTranslation } from './i18n/locale'
import './arm-bench.css'

const joints: readonly [keyof JointAngles, number][] = [
  ['shoulder', 65],
  ['elbow', 100],
  ['forearm', 85],
  ['wrist', 180]
]

export function Dial({
  label,
  value,
  min,
  max,
  unit,
  change
}: {
  label: string
  value: number
  min: number
  max: number
  unit: string
  change: (value: number) => void
}) {
  return (
    <label className="bench-dial">
      <span>
        {label}
        <output>
          {value}
          {unit}
        </output>
      </span>
      <input
        type="range"
        min={min}
        max={max}
        value={value}
        aria-label={label}
        onChange={(e) => change(e.currentTarget.valueAsNumber)}
      />
    </label>
  )
}

export function ArmBench() {
  const { t } = useTranslation()
  const host = useRef<HTMLDivElement>(null)
  const view = useRef<ReturnType<typeof createArmBenchView> | null>(null)
  const [status, setStatus] = useState<'loading' | 'ready' | 'error'>('loading')
  const [angles, setAngles] = useState(initialAngles)
  const [tool, setTool] = useState<BenchTool>('shears')
  const [close, setClose] = useState(false)
  const [stroke, setStroke] = useState(0)

  useEffect(() => {
    if (!host.current) {
      return
    }

    try {
      view.current = createArmBenchView(
        host.current,
        () => setStatus('ready'),
        () => setStatus('error')
      )
    } catch {
      setStatus('error')
    }

    return () => {
      view.current?.dispose()
      view.current = null
    }
  }, [])
  useEffect(() => {
    view.current?.pose(angles)
  }, [angles])
  useEffect(() => {
    view.current?.equip(tool, stroke)
  }, [tool, stroke])

  function exchange(next: BenchTool) {
    if ((tool === 'empty') === (next === 'empty')) {
      return
    }

    setStroke(0)
    setTool(next)
  }

  return (
    <div className="bench">
      <header>
        <a href="./">← {t('bench.return')}</a>
        <LanguageSelector />
      </header>
      <main>
        <div className="bench-heading">
          <div>
            <p>{t('app.brand')}</p>
            <h1>{t('bench.title')}</h1>
          </div>
          <span>{t('bench.study')}</span>
        </div>
        <div className="bench-body">
          <section className="bench-stage" aria-label={t('bench.view')}>
            <div ref={host} className="bench-canvas" />
            <button
              className="bench-view-label"
              type="button"
              disabled={status !== 'ready'}
              aria-pressed={close}
              onClick={() => {
                view.current?.focus(!close)
                setClose(!close)
              }}
            >
              {t(close ? 'bench.fullView' : 'bench.toolView')}
            </button>
            <div className="bench-caption">{t('bench.gesture')}</div>
            {status !== 'ready' && (
              <div role="status" className="bench-status">
                {t(`bench.${status}`)}
              </div>
            )}
          </section>
          <fieldset className="bench-panel" disabled={status !== 'ready'}>
            <section>
              <h2>{t('bench.controls')}</h2>
              {joints.map(([key, limit]) => (
                <Dial
                  key={key}
                  label={t(`bench.${key}`)}
                  value={angles[key]}
                  min={-limit}
                  max={limit}
                  unit="°"
                  change={(v) => setAngles((old) => ({ ...old, [key]: v }))}
                />
              ))}
              <button
                className="bench-secondary"
                onClick={() => setAngles(initialAngles)}
              >
                {t('bench.reset')}
              </button>
            </section>
            <section>
              <h2>{t('bench.tools')}</h2>
              <p className="bench-tool" aria-live="polite">
                {t(`bench.${tool}`)}
              </p>
              {tool === 'empty' ? (
                <div className="bench-actions">
                  <button onClick={() => exchange('shears')}>
                    {t('bench.installShears')}
                  </button>
                  <button onClick={() => exchange('gripper')}>
                    {t('bench.installGripper')}
                  </button>
                </div>
              ) : (
                <>
                  <Dial
                    label={t(
                      tool === 'shears' ? 'bench.closeBlade' : 'bench.closeGrip'
                    )}
                    value={stroke}
                    min={0}
                    max={100}
                    unit="%"
                    change={setStroke}
                  />
                  <button onClick={() => exchange('empty')}>
                    {t('bench.detach')}
                  </button>
                </>
              )}
            </section>
          </fieldset>
        </div>
      </main>
    </div>
  )
}
