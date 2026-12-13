import { useEffect } from 'react'
import { say as s } from './language'
import { sourceLabel } from './dossier'
import { axes, createLibrary, floors, limit, type Mode } from './samples'
import { type Probe, probe, useProbe, useSetting } from './probe'
import { Structure } from './structure'
import { Action, Guide, link, segments, segment, SectionName } from './pieces'
import { Icon } from './icons'
const library = createLibrary()
const modes: [Mode, string, string][] = [
  [
    'shape',
    s('Modes', '振態'),
    s(
      'Normalized sway or illustrative twist. Phase controls the shape, not elapsed time.',
      '相位表示振動的形狀變化，沒有時間單位。'
    )
  ],
  [
    'static',
    s('Static steps', '靜力步驟'),
    s(
      'Motion blends between load steps. Values show the last full step, not elapsed time.',
      '兩案逐步加力。動畫連續播放，數值顯示已到達的步驟，步驟不代表時間。'
    )
  ],
  [
    'history',
    s('Time history', '歷時反應'),
    s(
      'Synthetic input at 100 Hz. Playback interpolates between samples.',
      '同一組虛構脈衝，以每秒 100 筆取樣並插值播放。'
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
    const end = limit[mode]
    const from = p.index === end ? 0 : p.index
    const start = performance.now() - (from / end) * duration

    function advance(now: number) {
      const elapsed = Math.max(now - start, 0)

      if (mode === 'static' && elapsed >= duration) {
        probe.select({ index: end, playing: false })

        return
      }

      probe.select({ index: ((elapsed % duration) / duration) * end })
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
  continuous = false,
  update
}: {
  name: string
  value: number
  max: number
  min?: number
  continuous?: boolean
  update: (n: number) => void
}) {
  return (
    <label className="flex min-w-0 flex-1 flex-col text-sm font-semibold tabular-nums">
      {name}
      <input
        className="h-7 w-full"
        type="range"
        step={continuous ? 'any' : 1}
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
    <div className="flex items-center gap-2 rounded-xl bg-white px-2 py-2 ring-1 ring-edge sm:gap-5 sm:px-4">
      <Action
        className="max-sm:px-3"
        disabled={p.staticView}
        onClick={() => select({ playing: !p.playing })}
      >
        <Icon name={p.playing ? 'pause' : 'play'} size={16} />
        {p.playing ? s('Pause', '暫停') : s('Play', '播放')}
      </Action>
      <div className="min-w-0 flex-1">
        <Range
          name={s('Position', '分析進度')}
          max={limit[p.mode]}
          value={p.index}
          continuous={p.playing}
          update={(index) =>
            select({ index: Math.round(index), playing: false })
          }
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
      <label className="text-sm font-semibold">
        <span className="sr-only">{s('Speed', '速度')}</span>
        <select
          className="!mt-0 !px-1.5 !text-sm"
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
    <div className="grid gap-x-5 gap-y-2 sm:grid-cols-3 lg:grid-cols-1">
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

function Method() {
  const mode = useSetting('mode')
  const axis = useSetting('axis')

  return (
    <div className="space-y-2 lg:space-y-3">
      <div
        className={segments + ' max-lg:bg-white max-lg:ring-1 max-lg:ring-edge'}
      >
        {modes.map(([id, title]) => (
          <button
            key={id}
            aria-pressed={mode === id}
            className="min-h-10 flex-1 rounded-lg px-1 text-sm font-semibold text-faint hover:text-tide aria-pressed:bg-tide aria-pressed:text-white"
            onClick={() => probe.select({ mode: id })}
          >
            {title}
          </button>
        ))}
      </div>
      <div className="flex items-center gap-2 sm:gap-3">
        <span className="text-sm font-semibold">{s('Axis', '方向')}</span>
        {axes.map((direction) => (
          <button
            key={direction}
            aria-pressed={direction === axis}
            onClick={() => probe.select({ axis: direction })}
            className={
              segment +
              ' bg-white ring-1 ring-edge aria-pressed:!bg-ink aria-pressed:!text-white'
            }
          >
            {direction}
          </button>
        ))}
      </div>
      <p className="text-[0.8125rem] leading-snug text-faint">
        {modes.find(([id]) => id === mode)?.[2]}
      </p>
    </div>
  )
}

function Controls() {
  const p = {
    mode: useSetting('mode'),
    paired: useSetting('paired'),
    twist: useSetting('twist'),
    independent: useSetting('independent'),
    staticView: useSetting('staticView'),
    cut: useSetting('cut')
  }
  const select = probe.select

  return (
    <section className="space-y-3">
      <SectionName icon="model">{s('View controls', '調整視圖')}</SectionName>
      <ViewControls />
      <div className="grid grid-cols-2 gap-x-2 border-t border-edge pt-2 text-sm lg:grid-cols-1">
        {p.mode === 'shape' && (
          <label className="flex min-h-10 items-center gap-2">
            <input
              type="checkbox"
              checked={p.twist}
              onChange={(e) => select({ twist: e.target.checked })}
            />
            {s('Twist', '扭轉示意')}
          </label>
        )}
        {(
          [
            ['cut', s('Cut above floor', '剖切選定樓層以上')],
            ['paired', s('Compare', '方案比較')],
            ['independent', s('Independent positions', '分開調整進度')],
            ['staticView', s('Text only', '純文字')]
          ] as const
        ).map(([k, title]) => (
          <label key={k} className="flex min-h-10 items-center gap-2">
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
    </section>
  )
}

function Models() {
  const p = useProbe()

  usePlayback(p)
  const { a, b } = library(p.mode, p.axis)

  return (
    <div
      className={
        p.paired
          ? 'grid grid-cols-2 items-start gap-2 sm:gap-4'
          : 'mx-auto w-full max-w-xl'
      }
    >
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
      <h1 className="sr-only">{s('Explore movement', '房屋怎麼晃')}</h1>
      <div className="mb-3 flex flex-wrap items-center justify-between gap-x-5 gap-y-1 text-[0.8125rem] leading-snug text-faint">
        <strong className="text-ink">{sourceLabel(1)}</strong>
        <span>
          {s(
            'Synthetic model only. No safety or shelter assessment. Dashed lines mark the reference.',
            '模擬教學，不能判斷結構安全或避難位置。虛線是原本的位置。'
          )}
        </span>
      </div>
      <div className="grid items-start gap-y-3 lg:grid-cols-[18rem_minmax(0,1fr)] lg:gap-x-5 lg:gap-y-0 lg:grid-rows-[auto_1fr]">
        <section className="lg:rounded-t-2xl lg:border lg:border-b-0 lg:border-edge lg:bg-white lg:p-4">
          <Method />
        </section>
        <div className="order-last rounded-2xl border border-edge bg-white p-4 lg:order-none lg:col-start-1 lg:rounded-t-none lg:border-t-0">
          <Controls />
        </div>
        <div className="min-w-0 space-y-3 lg:col-start-2 lg:row-span-2 lg:row-start-1 lg:space-y-4">
          <Models />
          <Timeline />
          <Guide
            title={s('How do I read the two models?', '兩個模型怎麼看？')}
            steps={[
              s(
                'Start with Static steps and Compare. Keep both at the same step. Drag Position slowly or play at half speed.',
                '先選「靜力步驟」，勾選「方案比較」，先不要分開調整進度。慢慢拖曳分析進度，或用半速播放。'
              ),
              s(
                'Tap a floor or move Floor. Compare the yellow floor to its dashed starting position on both models. Magnify only changes the drawing.',
                '點一下樓板或拖曳「選取樓層」。看兩邊同一層的黃色樓板離原本的虛線多遠。倍率只放大畫面上的變形。'
              ),
              s(
                'Change the axis to change the push. Rotate to look from another side. Cut hides floors above the selection.',
                '切換受力方向，看看晃動怎麼變。旋轉可以換個角度看，剖切可以隱藏上面的樓層。'
              ),
              s(
                'Use Modes to see sway or twist, Time history to follow a sample over time, or Text only to pause and read the values.',
                '「振態」看擺動或扭轉的形狀，「歷時反應」看隨時間的變化。想停下來讀數字就勾「純文字」。'
              )
            ]}
          />
        </div>
      </div>
      <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
        <a className={link} href="#building">
          <Icon name="file" />
          {s('Review file', '回建物履歷')}
        </a>
        <a className={link} href="#home">
          <Icon name="house" />
          {s('Check actual furnishings separately', '檢查家中擺設')}
        </a>
      </div>
    </>
  )
}
