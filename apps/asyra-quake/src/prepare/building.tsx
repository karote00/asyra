import { useState } from 'react'
import { say as s, official, today } from './language'
import {
  brief,
  sourceLabel,
  examples,
  papers,
  stages,
  requestText,
  type Dossier
} from './dossier'
import { usePart, change } from './runtime'
import { replace } from './checks'
import {
  Action,
  Field,
  Select,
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
  Guide
} from './pieces'

import { Decisions } from './decisions'

function edit(fields: Partial<Dossier>) {
  let next = s('Building record updated.', '建物履歷已更新。')

  if (
    'reference' in fields ||
    'privateExcerpt' in fields ||
    'question' in fields
  ) {
    next = s(
      'Private notes stay out of the committee copy.',
      '私人筆記不會放進會議副本。'
    )
  } else if ('files' in fields) {
    next = s(
      'Note a question for the reviewer.',
      '可以到私人筆記寫下想問的問題。'
    )
  } else if ('expiry' in fields && fields.expiry) {
    next = s(
      'Choose Allow preview to see the copy here.',
      '按「允許預覽」就能在這裡查看副本。'
    )
  } else if ('sample' in fields) {
    next = s('Compare the quote and question below.', '對照下方的原文和提問。')
  }

  change('dossier', (v) => ({ ...v, ...fields }), next)
}

function Files() {
  const d = usePart('dossier')

  return (
    <section className={surface + ' space-y-4'}>
      <SectionName icon="building">
        {s('My records', '手邊有哪些資料？')}
      </SectionName>
      <div id="file-progress" className="space-y-2 text-sm leading-relaxed">
        {d.files.every((stage) => !stage) ? (
          <>
            <p className={quiet}>
              {s(
                'Leave unknown items as they are. Ask the landlord or committee first.',
                '不清楚就保留「未知」。可以先這樣問房東或管委會。'
              )}
            </p>
            <blockquote className="rounded-xl bg-paper px-4 py-3 font-medium">
              {s(
                '“Has our building had a seismic assessment? Who can show residents the latest report?”',
                '「請問這棟樓做過耐震評估嗎？想看最新的報告，該找誰借呢？」'
              )}
            </blockquote>
          </>
        ) : (
          <p className={quiet}>
            {s(
              'Change only the file you asked about. Once you have it, note the cover and a page you want to ask about.',
              '只更新問過的那一份。拿到文件後，先看封面，再挑一頁看不懂的內容記在私人筆記。'
            )}
          </p>
        )}
      </div>
      <div className="grid gap-2 sm:grid-cols-2 sm:gap-3">
        {papers.map((label, i) => (
          <label
            key={label}
            className="grid grid-cols-2 items-center text-sm font-semibold sm:block"
          >
            {label}
            <Select
              aria-describedby="file-progress"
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
            </Select>
          </label>
        ))}
      </div>
      <Guide
        title={s('How do I recognize the documents?', '這四種文件怎麼分？')}
        steps={[
          s(
            'Look at the cover first. Drawings show layouts. Repair records describe previous work.',
            '先看封面。找格局或構造看「建築圖說」，想知道修過什麼看「修繕紀錄」。'
          ),
          s(
            'Look for preliminary or detailed assessment in the report title. If unsure, ask the person who holds the file.',
            '找報告全名裡的「初步評估」或「詳細評估」。分不出來就問保管人，先不用猜。'
          ),
          s(
            'On the Taipei page, look for forms marked for applicants. Ask the office which applies to your building, who can apply and what to bring.',
            '看臺北市建管處頁面時，先找標示「申請人使用」的表單。可問承辦人「我們這棟適用哪一項？誰能申請？要帶哪些文件？」'
          )
        ]}
      />
      <details className="rounded-lg bg-paper px-3 py-1">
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
  const sample = examples[d.sample]
  const blank = !d.reference && !d.privateExcerpt && !d.question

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
      {blank && (
        <Action
          light
          onClick={() =>
            edit({
              reference: sourceLabel(d.sample),
              privateExcerpt: sample.quote,
              question: sample.question
            })
          }
        >
          {s(
            'Try notes from the ' + sample.scope.toLowerCase() + ' sample',
            '用' + sample.scope + '範例試填筆記'
          )}
        </Action>
      )}
      <Field
        label={s('Document, revision and page', '文件、版本與頁次')}
        hint={s(
          'Find the title and version on the cover. Add the page number.',
          '從封面找名稱和版本，再加上看到這句話的頁碼。'
        )}
        placeholder={s('Report v2, page 8', '例：評估報告第 2 版第 8 頁')}
        value={d.reference}
        onChange={(e) => edit({ reference: e.target.value })}
      />
      <Field
        label={s('Original wording', '原文摘記')}
        hint={s(
          'Copy one sentence from a practice report. Leave blank if missing.',
          '從範例抄一句想弄懂的原文，手邊沒有就留白。'
        )}
        placeholder={sample.quote}
        value={d.privateExcerpt}
        onChange={(e) => edit({ privateExcerpt: e.target.value })}
      />
      <Field
        label={s('Question for the reviewer', '想請教專業人員的問題')}
        hint={s(
          'Ask what needs checking or who could explain it. A question alone is fine.',
          '想知道哪裡還要確認？沒有報告也可以只填這一欄。'
        )}
        placeholder={sample.question}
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
            {s('Compare frames', '比較房屋怎麼晃')}
          </a>
        )}
        <p className="font-semibold text-tide">{e.question}</p>
      </div>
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
            '只含範例報告與進度日期，沒有私人筆記。預覽不會寄出，下載後無法收回。'
          )}
        </p>
        <Field
          label={s('Preview until', '預覽有效至')}
          type="date"
          min={today()}
          hint={s(
            'Choose the last day to preview on this device. Leave blank to skip.',
            '選這台裝置上最後可預覽的日期。不需副本就留白。'
          )}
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
        </div>
        <div className="print:hidden">
          <Decisions />
        </div>
        <Sharing />
      </div>
    </>
  )
}
