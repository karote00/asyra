import { useState } from 'react'
import { say as s, today, official } from './language'
import { replace } from './checks'
import { usePart, change } from './runtime'
import {
  vote,
  group,
  report,
  topics,
  invitation,
  type Program
} from './program'
import {
  Action,
  Ref,
  Field,
  surface,
  grid,
  SectionName,
  quiet,
  row,
  formValues,
  download
} from './pieces'

function edit(patch: Partial<Program>) {
  change('program', (v) => ({ ...v, ...patch }))
}

function Topic({
  id,
  select
}: {
  id: number
  select: (value: number) => void
}) {
  return (
    <label className="block text-sm font-semibold">
      {s('Topic', '主題')}
      <select value={id} onChange={(e) => select(Number(e.target.value))}>
        {topics.map((title, i) => (
          <option value={i} key={title}>
            {title}
          </option>
        ))}
      </select>
    </label>
  )
}

function Register() {
  const p = usePart('program')
  const [slot, choose] = useState(0)
  const [topic, pick] = useState(0)
  const [permission, allow] = useState(false)
  const current = p.seats[slot]

  return (
    <section className={surface + ' space-y-4'}>
      <SectionName icon="file">
        {s('Training request', '新增課程需求')}
      </SectionName>
      <p className={quiet}>
        {s(
          'Use one sample slip per household. The facilitator can view slips locally. Withdrawal removes the selected response immediately.',
          '每戶一張模擬票，勿填個資。主持人可在本機檢視，撤回後立即移除。'
        )}
      </p>
      <label className="block text-sm font-semibold">
        {s('Sample slip', '模擬票號')}
        <select
          value={slot}
          onChange={(e) => {
            choose(Number(e.target.value))
            allow(false)
            pick(0)
          }}
        >
          {p.seats.map((_, i) => (
            <option key={i} value={i}>
              #{i + 1}
              {p.seats[i].consent ? s(' - Counted', ' - 已登記') : ''}
            </option>
          ))}
        </select>
      </label>
      {current.consent ? (
        <>
          <p>
            {topics[current.topic]} - {current.consent}
          </p>
          <Action
            light
            onClick={() => change('program', (v) => vote(v, slot, 0, ''))}
          >
            {s('Withdraw consent', '撤回同意')}
          </Action>
        </>
      ) : (
        <>
          <Topic
            id={topic}
            select={(i) => {
              pick(i)
              allow(false)
            }}
          />
          <label className="block">
            <input
              type="checkbox"
              checked={permission}
              onChange={(e) => allow(e.target.checked)}
            />{' '}
            {s('Allow this slip in local totals', '同意此票用於本機課程統計')}
          </label>
          <Action
            disabled={!permission}
            onClick={() => {
              change('program', (v) => vote(v, slot, topic, today()))
              allow(false)
            }}
          >
            {s('Count request', '加入統計')}
          </Action>
        </>
      )}
    </section>
  )
}

function Summary() {
  const p = usePart('program')

  return (
    <section className={surface + ' space-y-4'}>
      <SectionName icon="people">{s('Course needs', '需求統計')}</SectionName>
      <p className={quiet}>
        {s(
          'Five or more responses per topic. No household details, totals or breakdowns in exports.',
          '每個主題滿 5 票才會顯示與匯出，不含家庭資料。'
        )}
      </p>
      {topics.map((topic, i) => {
        const result = group(p, i)
        const response = p.responses[i]

        return (
          <div key={topic} className="border-t border-edge pt-4">
            <p className="flex justify-between gap-2 font-semibold">
              <span>{topic}</span>
              <span
                className={
                  result ? 'text-tide' : 'text-sm font-medium text-faint'
                }
              >
                {result
                  ? s('Requests - ', '需求數 - ') + result.count
                  : s('Hidden', '不公開')}
              </span>
            </p>
            {result && (
              <form
                key={response.date}
                className="my-4 space-y-3 rounded-lg bg-paper p-4"
                onSubmit={(event) => {
                  const get = formValues(event)
                  const what = get('what'),
                    when = get('when')

                  if (what && when) {
                    edit({
                      responses: replace(p.responses, i, {
                        what,
                        when,
                        date: today()
                      })
                    })
                  }
                }}
              >
                {response.date && (
                  <p role="status">
                    {s('Response recorded', '已記錄回覆')} - {response.date}
                  </p>
                )}
                <Field
                  label={s('Facilitator response', '主持人回覆')}
                  name="what"
                  defaultValue={response.what}
                  required
                />
                <Field
                  type="date"
                  name="when"
                  label={s('Follow up on', '追蹤日期')}
                  defaultValue={response.when}
                  required
                />
                <Action type="submit">
                  {s('Record response', '記錄回覆')}
                </Action>
              </form>
            )}
          </div>
        )
      })}
      <Action light onClick={() => download(report(p), 'training')}>
        {s('Export anonymous topics', '匯出匿名需求')}
      </Action>
      <p className={quiet}>
        {s(
          'Withdrawal affects future copies only. No files are transmitted.',
          '撤回只影響往後的統計副本，不傳送檔案。'
        )}
      </p>
    </section>
  )
}

export function Community() {
  const p = usePart('program')

  return (
    <>
      <h1 className="sr-only">{s('Community practice', '社區共練')}</h1>
      <div className={grid}>
        <div className="space-y-5">
          <section className={surface + ' space-y-3'}>
            <SectionName icon="calendar">
              {s('Host a practice session', '辦一場練習')}
            </SectionName>
            <div className="grid items-end gap-3 sm:grid-cols-2">
              <Topic id={p.topic} select={(topic) => edit({ topic })} />
              <Field
                label={s('Proposed date', '預定日期')}
                type="date"
                value={p.session}
                onChange={(e) => edit({ session: e.target.value })}
              />
            </div>
            <div className={row}>
              <Action
                light
                onClick={() => download(invitation(p), 'invitation')}
              >
                {s('Download invitation draft', '下載邀請草稿')}
              </Action>
              <Ref href={official.class}>
                {s('Training options', '防災體驗課程')}
              </Ref>
            </div>
          </section>
          <Register />
        </div>
        <Summary />
      </div>
    </>
  )
}
