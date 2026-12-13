import { useEffect } from 'react'
import { say as s } from './language'
import { sourceLabel } from './dossier'
import { axes, createLibrary, floors, limit, type Mode } from './samples'
import { type Probe, probe, useProbe, useSetting } from './probe'
import { Structure } from './structure'
import { Action, Title, row, grid, quiet, link, surface } from './pieces'
const library = createLibrary()
const modes: [Mode, string, string][] = [
  [
    'shape',
    s('Modes', '振態'),
    s(
      'Normalized sway or illustrative twist. Phase controls the shape, not elapsed time.',
      '正規化側移或扭轉示意。相位代表形狀變化，無法換算為地震發生時間。'
    )
  ],
  [
    'static',
    s('Static steps', '靜力步驟'),
    s(
      'Both examples use the same illustrative load sequence. Steps have no duration.',
      '依相同示範載重序列逐步比較，步驟不代表秒數。'
    )
  ],
  [
    'history',
    s('Time history', '歷時反應'),
    s(
      'Synthetic input at 100 Hz. Playback interpolates between samples.',
      '以 100 Hz 取樣同一組虛構脈衝，播放時於樣本間插值。'
    )
  ]
]

function usePlayback(p: Probe) {
  const { playing, speed, mode } = p

  useEffect(() => {
    if (!playing) {
      return
    }

    let handle = 0
    const duration = { shape: 4500, static: 8000, history: 10000 }[mode] / speed
    const start = performance.now() - (p.index / limit[mode]) * duration

    function advance(now: number) {
      const value =
        ((Math.max(now - start, 0) % duration) / duration) * limit[mode]
      const i = mode === 'history' ? value : Math.round(value)

      probe.select({ index: i })
      handle = requestAnimationFrame(advance)
    }

    handle = requestAnimationFrame(advance)

    return () => cancelAnimationFrame(handle)
  }, [playing, speed, mode])
  useEffect(() => {
    const stop = () => probe.select({ playing: false })

    document.addEventListener('visibilitychange', stop)

    return () => {
      document.removeEventListener('visibilitychange', stop)
      stop()
    }
  }, [])
}

function Range({
  name,
  value,
  max,
  min = 0,
  update
}: {
  name: string
  value: number
  max: number
  min?: number
  update: (n: number) => void
}) {
  return (
    <label className="flex min-w-0 flex-1 flex-col font-medium">
      {name}
      <input
        className="h-7 w-full"
        type="range"
        min={min}
        max={max}
        value={value}
        onChange={(e) => update(Number(e.target.value))}
      />
    </label>
  )
}

function Timeline() {
  const p = useProbe()
  const select = probe.select

  return (
    <div className="flex flex-wrap items-center gap-3 border-t border-edge pt-3">
      <Action
        disabled={p.staticView}
        onClick={() => select({ playing: !p.playing })}
      >
        {p.playing ? s('Pause', '暫停') : s('Play', '播放')}
      </Action>
      <div className="min-w-38 flex-1">
        <Range
          name={s('Position', '分析進度')}
          max={limit[p.mode]}
          value={p.index}
          update={(index) => select({ index, playing: false })}
        />
        {p.independent && p.paired && (
          <Range
            name={s('Option position', '方案進度')}
            max={limit[p.mode]}
            value={p.other}
            update={(other) => select({ other })}
          />
        )}
      </div>
      <label>
        {s('Speed', '速度')}
        <select
          value={p.speed}
          onChange={(e) => select({ speed: Number(e.target.value) })}
        >
          {[0.25, 0.5, 1, 2].map((n) => (
            <option value={n} key={n}>
              {n}×
            </option>
          ))}
        </select>
      </label>
    </div>
  )
}

function ViewControls() {
  const p = {
    floor: useSetting('floor'),
    angle: useSetting('angle'),
    gain: useSetting('gain')
  }
  const select = probe.select

  return (
    <div className="grid gap-x-5 sm:grid-cols-3 lg:grid-cols-1">
      <Range
        name={s('Floor', '選取樓層') + ' ' + p.floor + 'F'}
        min={1}
        max={floors}
        value={p.floor}
        update={(floor) => select({ floor })}
      />
      <Range
        name={s('Camera', '旋轉視角') + ' ' + p.angle + '°'}
        max={360}
        value={p.angle}
        update={(angle) => select({ angle })}
      />
      <Range
        name={s('Magnify', '變形倍率') + ' ×' + p.gain}
        min={1}
        max={32}
        value={p.gain}
        update={(gain) => select({ gain })}
      />
    </div>
  )
}

function Controls() {
  const p = {
    mode: useSetting('mode'),
    axis: useSetting('axis'),
    paired: useSetting('paired'),
    twist: useSetting('twist'),
    independent: useSetting('independent'),
    staticView: useSetting('staticView'),
    cut: useSetting('cut')
  }
  const select = probe.select

  return (
    <section className={surface + ' mb-5 space-y-3 !p-4'}>
      <div
        className={row + ' lg:gap-1 lg:[&>button]:px-2 lg:[&>button]:text-sm'}
      >
        {modes.map(([id, title]) => (
          <Action
            key={id}
            aria-pressed={p.mode === id}
            light={p.mode !== id}
            onClick={() => select({ mode: id })}
          >
            {title}
          </Action>
        ))}
        {p.mode === 'shape' && (
          <label>
            <input
              type="checkbox"
              checked={p.twist}
              onChange={(e) => select({ twist: e.target.checked })}
            />{' '}
            {s('Twist', '扭轉示意')}
          </label>
        )}
        <div className="flex flex-wrap gap-1 sm:ml-auto lg:mx-auto">
          {axes.map((axis) => (
            <button
              key={axis}
              className="min-h-11 min-w-12 rounded-lg bg-paper font-bold aria-pressed:bg-ink aria-pressed:text-white"
              onClick={() => select({ axis })}
              aria-pressed={p.axis === axis}
            >
              {axis}
            </button>
          ))}
        </div>
      </div>
      <p className={quiet}>{modes.find((m) => m[0] === p.mode)?.[2]}</p>
      <ViewControls />
      <div className={row}>
        {(
          [
            ['cut', s('Cut above floor', '剖切選定樓層以上')],
            ['paired', s('Compare', '方案比較')],
            ['independent', s('Independent positions', '分開調整進度')],
            ['staticView', s('Text only', '純文字')]
          ] as const
        ).map(([k, title]) => (
          <label key={k}>
            <input
              type="checkbox"
              disabled={k === 'independent' && !p.paired}
              checked={p[k]}
              onChange={(e) => select({ [k]: e.target.checked })}
            />{' '}
            {title}
          </label>
        ))}
      </div>
      <Timeline />
    </section>
  )
}

function Models() {
  const p = useProbe()

  usePlayback(p)
  const { a, b } = library(p.mode, p.axis)

  return (
    <div className={p.paired ? grid + ' !gap-3 sm:grid-cols-2' : ''}>
      <Structure p={p} sample={a} index={p.index} />
      {p.paired && (
        <Structure p={p} sample={b} index={p.independent ? p.other : p.index} />
      )}
    </div>
  )
}

export function Assessment() {
  return (
    <>
      <Title title={s('Explore movement', '構架變形教室')}>
        {sourceLabel(1)} -{' '}
        {s(
          'Synthetic examples only. No structural judgment or safe spots. Dashed lines show the reference.',
          '虛構案例，不能判斷結構安全或室內避難位置。虛線是原始構架。'
        )}
      </Title>
      <div className="grid items-start gap-4 lg:grid-cols-[306px_minmax(0,1fr)]">
        <Controls />
        <Models />
      </div>
      <div className={row + ' mt-3'}>
        <a className={link} href="#building">
          {s('Review file', '回建物履歷')}
        </a>
        <a className={link} href="#home">
          {s('Check actual furnishings separately', '另外檢視家中擺設')}
        </a>
      </div>
    </>
  )
}
