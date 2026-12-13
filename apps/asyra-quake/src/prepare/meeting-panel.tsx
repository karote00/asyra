import { DraftStatus } from './edit-status'
import { useState } from 'react'
import { commands, usePart, change } from './runtime'
import { say as s, today } from './language'
import { check, practice, revisit, obsolete } from './agreement'
import { Action, Field, formValues, link, quiet, row, surface } from './pieces'
import { Icon } from './icons'

export function Steps() {
  const m = usePart('meeting')
  const steps = [
    [m.place, s('Agree', '約定地點')],
    [m.checked, s('Visit', '實地確認')],
    [m.practiced, s('Recall', '不看卡複演')]
  ] as const
  const next = steps.findIndex(([done]) => !done)

  return (
    <ol
      className="flex items-center justify-between gap-1.5 sm:gap-3"
      aria-label={s('Meeting progress', '集合演練進度')}
    >
      {steps.map(([done, name], i) => (
        <li
          key={name}
          aria-current={i === next ? 'step' : undefined}
          className="group flex items-center gap-1.5 text-[0.8125rem] font-medium text-faint not-first:flex-1 not-first:before:flex-1 not-first:before:border-t not-first:before:border-edge sm:gap-2 sm:text-sm aria-[current=step]:font-bold aria-[current=step]:text-tide"
        >
          <span
            className={
              'grid size-5 shrink-0 place-items-center rounded-full text-xs sm:size-6 ' +
              (done
                ? 'bg-tide text-white'
                : 'bg-paper ring-1 ring-edge group-aria-[current=step]:bg-sun group-aria-[current=step]:text-ink group-aria-[current=step]:ring-0')
            }
          >
            {done ? (
              <>
                <Icon name="check" size={15} />
                <span className="sr-only">{s('Done', '已完成')}</span>
              </>
            ) : (
              i + 1
            )}
          </span>
          {name}
        </li>
      ))}
    </ol>
  )
}

export function AgreementPanel() {
  const m = usePart('meeting')
  const [shown, reveal] = useState(false)
  const recall = m.checked && !m.practiced && !shown

  return (
    <section className={surface + ' space-y-4'}>
      <Steps />
      <h1 className="text-xl font-bold text-ink sm:text-2xl">
        {recall ? (
          s('Where did you agree to meet?', '還記得約好在哪裡碰面嗎？')
        ) : (
          <>
            {m.place} / {m.entrance}
          </>
        )}
      </h1>
      {recall ? (
        <p className={quiet}>
          {s(
            'Say the entrance and backup aloud before checking.',
            '先說出入口和備用地點，再核對約定。'
          )}
        </p>
      ) : (
        <dl className="grid grid-cols-[auto_1fr] gap-x-5 gap-y-2 rounded-xl bg-paper p-4 text-sm [&>dt]:text-faint [&>dd]:font-semibold">
          <dt>{s('Backup', '備用地點')}</dt>
          <dd>{m.backup}</dd>
          <dt>{s('Review', '複查')}</dt>
          <dd>
            {m.owner} - {m.due}
          </dd>
          {m.checked && (
            <>
              <dt>{s('Visited', '已走訪')}</dt>
              <dd>{m.checked}</dd>
            </>
          )}
          {m.practiced && (
            <>
              <dt>{s('Rehearsed', '已複演')}</dt>
              <dd>{m.practiced}</dd>
            </>
          )}
          {m.barrier && (
            <>
              <dt>{s('Earlier barrier', '先前障礙')}</dt>
              <dd>{m.barrier}</dd>
            </>
          )}
        </dl>
      )}
      {!m.checked && (
        <p className={quiet}>
          {s(
            'Find both entrances in person before marking the visit. You can take a card first.',
            '可以先帶著家庭卡去找兩處入口，走完再按「已走訪兩個地點」。'
          )}
        </p>
      )}
      {obsolete(m) && (
        <p
          role="status"
          className="rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-950"
        >
          {s('Replace the old card', '紀錄有更新，請換掉舊卡。')}
        </p>
      )}
      <div className={row}>
        {!m.checked && (
          <Action
            onClick={() =>
              change(
                'meeting',
                (v) => check(v, today()),
                s(
                  'Try recalling both places without looking.',
                  '接著試試不看卡回想兩個地點。'
                )
              )
            }
          >
            {s('I checked both places', '已走訪兩個地點')}
          </Action>
        )}
        {m.checked && !m.practiced && (
          <Action
            onClick={() =>
              change(
                'meeting',
                (v) => practice(v, today()),
                s(
                  'Recall recorded. Review your card.',
                  '複演已記錄，可以查看最新的家庭卡。'
                )
              )
            }
          >
            {s('Recalled without hints', '無提示複演成功')}
          </Action>
        )}
        {recall && (
          <Action light onClick={() => reveal(true)}>
            {s('Show agreement', '查看約定')}
          </Action>
        )}
        <a href="#card" className={link}>
          {s('Preview card', '預覽家庭卡')}
        </a>
      </div>
      <form
        className="space-y-3 border-t border-edge pt-4"
        onChange={() =>
          commands.draft(
            'barrier',
            s(
              'Choose Record and reopen to revisit the plan.',
              '按「記錄並重新確認」才會更新。'
            )
          )
        }
        onSubmit={(event) => {
          const barrier = formValues(event)('barrier')

          if (!barrier) {
            return
          }

          change(
            'meeting',
            (v) => ({
              ...revisit(v, 'barrier', today()),
              barrier
            }),
            s('Review both places again.', '請重新確認兩個地點。')
          )
          event.currentTarget.reset()
        }}
      >
        <Field
          label={s('What blocked the visit?', '遇到什麼障礙？')}
          name="barrier"
          placeholder={s('The entrance was closed', '例：入口施工，無法通行')}
          hint={s(
            'Describe what stopped you. Recording it reopens both visits and recall.',
            '寫下哪裡走不通。記錄後，需重新確認兩處並複演。'
          )}
          required
        />
        <div className="flex flex-wrap items-center gap-3">
          <Action type="submit" light>
            {s('Record and reopen', '記錄並重新確認')}
          </Action>
          <DraftStatus target={'barrier'} />
        </div>
      </form>
    </section>
  )
}
