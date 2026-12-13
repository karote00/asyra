import { useState } from 'react'
import { say as s, official, today } from './language'
import {
  brief,
  sourceLabel,
  writeDecision,
  examples,
  papers,
  stages,
  milestones,
  requestText,
  type Dossier
} from './dossier'
import { usePart, change } from './runtime'
import { replace } from './checks'
import {
  Action,
  Field,
  Paper,
  Ref,
  download,
  row,
  grid,
  quiet,
  SectionName,
  segment,
  segments,
  actions,
  surface,
  formValues
} from './pieces'

function edit(fields: Partial<Dossier>) {
  change('dossier', (v) => ({ ...v, ...fields }))
}

function Files() {
  const d = usePart('dossier')

  return (
    <section className={surface + ' space-y-4'}>
      <SectionName icon="building">
        {s('My records', '手邊有哪些資料？')}
      </SectionName>
      <p className={quiet}>
        {s(
          'Tenants can start with a question. Only record a fictional reference here.',
          '缺少資料時，可用下方範本詢問房東或管委會。'
        )}
      </p>
      <div className="grid gap-2 sm:grid-cols-2 sm:gap-3">
        {papers.map((label, i) => (
          <label
            key={label}
            className="grid grid-cols-2 items-center text-sm font-semibold sm:block"
          >
            {label}
            <select
              value={d.files[i]}
              onChange={(e) =>
                edit({ files: replace(d.files, i, Number(e.target.value)) })
              }
            >
              {stages.map((name, k) => (
                <option key={name} value={k}>
                  {name}
                </option>
              ))}
            </select>
          </label>
        ))}
      </div>
      <details className="rounded-lg bg-sea px-3 py-1">
        <summary className="font-semibold text-tide">
          {s('Request template', '索取資料範本')}
        </summary>
        <p className="my-4 whitespace-pre-wrap">{requestText()}</p>
        <Action light onClick={() => download(requestText(), 'request')}>
          {s('Download draft', '下載草稿')}
        </Action>
      </details>
      <Ref href={official.records}>
        {s('Taipei procedures and forms', '臺北市建管處申請與補助')}
      </Ref>
    </section>
  )
}

function Notes() {
  const d = usePart('dossier')

  return (
    <section className={surface + ' space-y-4'}>
      <SectionName icon="lock">
        {s('Private questions', '私人筆記')}
      </SectionName>
      <p className={quiet}>
        {s(
          'Notes are excluded from the committee copy. Mind who can see this device.',
          '筆記不列入會議副本。共用裝置時，請留意誰能看到畫面。'
        )}
      </p>
      <Field
        label={s('Document, revision and page', '文件、版本與頁次')}
        value={d.reference}
        onChange={(e) => edit({ reference: e.target.value })}
      />
      <Field
        label={s('Original wording', '原文摘記')}
        value={d.privateExcerpt}
        onChange={(e) => edit({ privateExcerpt: e.target.value })}
      />
      <Field
        label={s('Question for the reviewer', '想請教專業人員的問題')}
        value={d.question}
        onChange={(e) => edit({ question: e.target.value })}
      />
      {d.privateExcerpt && (
        <p className="rounded-lg bg-amber-100 p-3">
          {s(
            'Unverified. Preserve conflicting references for review.',
            '尚未查驗。若紀錄矛盾，請保留各版資料並向專業人員確認。'
          )}
        </p>
      )}
    </section>
  )
}

function Example() {
  const d = usePart('dossier')
  const e = examples[d.sample]

  return (
    <section className={surface + ' space-y-4'}>
      <SectionName icon="book">
        {s('Read a sample report', '讀懂耐震報告')}
      </SectionName>
      <p className={quiet}>
        {s(
          'Independent fictional example. No professional endorsement.',
          '虛構教學案例，未經專業簽認。'
        )}
      </p>
      <div className={segments}>
        {examples.map((v, i) => (
          <button
            key={v.id}
            className={segment}
            aria-pressed={d.sample === i}
            onClick={() => edit({ sample: i, permit: false })}
          >
            {v.scope}
          </button>
        ))}
      </div>
      <div className="space-y-3 rounded-xl bg-paper p-5">
        <strong>{sourceLabel(d.sample)}</strong>
        <p className={quiet}>
          {s('Sample reviewer - 2026-10-01', '示範審閱人 - 2026-10-01')}
        </p>
        <blockquote className="border-l-4 border-tide pl-4">
          {e.quote}
        </blockquote>
        <p>{e.summary}</p>
        {d.sample === 1 && (
          <a
            className={actions + ' bg-tide text-white hover:bg-teal-900'}
            href="#assessment"
          >
            {s('Compare frames', '比較構架變形')}
          </a>
        )}
        <p className="font-semibold text-tide">{e.question}</p>
      </div>
    </section>
  )
}

function Decisions() {
  const d = usePart('dossier')
  const index = d.decisions.findIndex((item) => !item.date)

  return (
    <section className={surface + ' space-y-4'}>
      <SectionName icon="calendar">
        {s('Improvement history', '改善歷程')}
      </SectionName>
      <p className={quiet}>
        {s(
          'Sample decisions only. Keep a reference for each step. Entries stay in the exercise until it is cleared.',
          '逐項記下決議與依據，清除練習前會保留紀錄。'
        )}
      </p>
      {d.decisions.map(
        (v, i) =>
          v.date && (
            <details key={milestones[i]} className="rounded-xl bg-sea p-3">
              <summary>
                {milestones[i]} - {v.date}
              </summary>
              <p>
                {v.action} - {v.owner} - {v.when}
              </p>
              <p>{v.evidence}</p>
            </details>
          )
      )}
      {index >= 0 && (
        <form
          className="space-y-3"
          key={index}
          onSubmit={(event) => {
            const get = formValues(event)
            const entry = {
              action: get('action'),
              owner: get('owner'),
              when: get('when'),
              evidence: get('evidence'),
              date: today()
            }

            change('dossier', (v) => ({
              ...writeDecision(v, index, entry),
              permit: false
            }))
          }}
        >
          <h3 className="flex items-center gap-3 font-bold text-tide">
            <span className="rounded-lg bg-sea px-2 py-1 text-sm tabular-nums">
              {index + 1} / {milestones.length}
            </span>
            {milestones[index]}
          </h3>
          <Field
            name="action"
            label={s('Decision or follow-up', '決議或追蹤事項')}
            required
          />
          <Field
            name="evidence"
            label={s('Evidence reference', '依據文件')}
            required
          />
          <div className={grid}>
            <Field
              name="owner"
              label={s('Responsible role', '負責角色')}
              required
            />
            <Field
              name="when"
              label={s('Next review', '下次確認')}
              type="date"
              required
            />
          </div>
          <Action type="submit">{s('Record milestone', '新增階段紀錄')}</Action>
        </form>
      )}
    </section>
  )
}

function Sharing() {
  const d = usePart('dossier')
  const [preview, show] = useState(false)
  const value = brief(d, today())

  return (
    <>
      <section className={surface + ' space-y-4 print:hidden'}>
        <SectionName icon="people">
          {s('Committee copy', '會議專用副本')}
        </SectionName>
        <p className={quiet}>
          {s(
            'Preview for residents only. Includes sample findings and milestone dates. No private notes. Downloaded files cannot be recalled.',
            '僅預覽範例報告與進度日期。下載後無法收回。'
          )}
        </p>
        <Field
          label={s('Preview until', '預覽有效至')}
          type="date"
          min={today()}
          value={d.expiry}
          onChange={(e) => {
            edit({ expiry: e.target.value, permit: false })
            show(false)
          }}
        />
        <div className={row}>
          <Action
            disabled={!d.expiry || d.expiry < today()}
            onClick={() => {
              edit({ permit: true, lastAccess: today() })
              show(true)
            }}
          >
            {s('Allow preview', '允許預覽')}
          </Action>
          {d.permit && (
            <Action
              light
              onClick={() => {
                edit({ permit: false, retracted: today() })
                show(false)
              }}
            >
              {s('Revoke', '撤回')}
            </Action>
          )}
        </div>
        {d.lastAccess && (
          <p className={quiet}>
            {s('Last preview', '最近預覽')} {d.lastAccess}
          </p>
        )}
        {d.retracted && (
          <p className={quiet}>
            {s('Revoked', '撤回日期')} {d.retracted}
          </p>
        )}
      </section>
      {preview && value && <Paper value={value} file="committee" />}
    </>
  )
}

export function Building() {
  return (
    <>
      <h1 className="sr-only print:hidden">
        {s('Building history', '建物防災履歷')}
      </h1>
      <div className={grid + ' print:block'}>
        <div className="print:hidden">
          <Files />
        </div>
        <div className="print:hidden">
          <Example />
        </div>
        <div className="space-y-5 print:hidden">
          <Notes />
          <Decisions />
        </div>
        <div className="space-y-5">
          <Sharing />
        </div>
      </div>
    </>
  )
}
