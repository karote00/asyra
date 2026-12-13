import { say as s } from './language'

export const requestText = () =>
  [
    s('Building records request - Draft', '建物資料申請 - 草稿'),
    s('To the owner or committee,', '給所有權人或管委會：'),
    s(
      'Which drawings, previous assessments, repairs and subsequent inspections cover this building? Which revision can residents review?',
      '請問這棟建物有哪些圖說、歷次耐震評估、修繕及後續檢查紀錄？住戶能查閱的最新版本是哪一份？'
    ),
    s(
      'Who can authorize access? What consent and documents do we need? Which office can confirm the applicable procedure and available subsidies?',
      '誰能授權查閱？應準備哪些文件或同意書？可向哪個窗口查證適用流程與補助？'
    ),
    s(
      'Please explain which issues still require a qualified professional.',
      '請說明有哪些問題仍需請專業人員確認。'
    )
  ].join('\n\n')

export const stages = [
  s('Unknown', '未知'),
  s('Requested', '已詢問'),
  s('Received', '已取得'),
  s('Reviewed', '已討論')
]
export const papers = [
  s('Drawings', '建築圖說'),
  s('Preliminary assessment', '耐震初評'),
  s('Detailed assessment', '耐震詳評'),
  s('Repair records', '修繕紀錄')
]
export const milestones = [
  s('Proposed', '提案'),
  s('Approved', '決議'),
  s('Work in progress', '施工'),
  s('Completion record', '完工文件'),
  s('Inspection review', '查驗追蹤')
]
export const examples = [
  {
    id: 'P1',
    revision: '01',
    page: 4,
    scope: s('Preliminary assessment', '初評'),
    quote: s(
      'Verify the existing arrangement of ground-floor openings.',
      '一樓開口配置需現場覆核。'
    ),
    summary: s(
      'The team needs to confirm the current layout before choosing further evaluation.',
      '需要先確認現況，請專業人員判斷後續評估方式。'
    ),
    question: s(
      'Which drawings match the current entrances?',
      '目前入口與哪一版圖說相符？'
    )
  },
  {
    id: 'D2',
    revision: '02',
    page: 18,
    scope: s('Detailed assessment', '詳評'),
    quote: s(
      'Compare the base configuration and the proposed frame under matching lateral inputs.',
      '現況與增設構架方案應採相同側向輸入進行比較。'
    ),
    summary: s(
      'A proposal is available for discussion. Completion and inspection are still undocumented.',
      '已有方案可討論。尚無完工或查驗依據。'
    ),
    question: s(
      'Which areas would be affected and what remains uncertain?',
      '哪些範圍會受施工影響？還有哪些不確定因素？'
    )
  }
]
export const exampleName = s('River House - Building A', '晴川寓所 - A 棟')

export function sourceLabel(index: number) {
  const e = examples[index]

  return [
    exampleName,
    e.scope,
    e.id,
    'v' + e.revision,
    s('p. ', '第 ') + e.page + s('', ' 頁')
  ].join(' - ')
}

export function emptyDecision() {
  return { action: '', owner: '', when: '', evidence: '', date: '' }
}

export function newDossier() {
  return {
    files: papers.map(() => 0),
    notes: '',
    reference: '',
    question: '',
    privateExcerpt: '',
    sample: 0,
    decisions: milestones.map(emptyDecision),
    permit: false,
    expiry: '',
    lastAccess: '',
    retracted: ''
  }
}

export type Dossier = ReturnType<typeof newDossier>

export function validDossier(d: Dossier) {
  return d.sample < examples.length && d.files.every((i) => i < stages.length)
}

export function writeDecision(
  d: Dossier,
  index: number,
  decision: ReturnType<typeof emptyDecision>
) {
  if (
    !decision.evidence.trim() ||
    !decision.action.trim() ||
    !decision.owner.trim() ||
    !decision.when ||
    !decision.date ||
    !d.decisions[index] ||
    d.decisions[index].date ||
    index !== d.decisions.findIndex((entry) => !entry.date)
  ) {
    return d
  }

  return {
    ...d,
    decisions: d.decisions.map((v, i) => (index === i ? decision : v))
  }
}

export function brief(d: Dossier, date: string) {
  if (
    !d.permit ||
    !/^\d{4}-\d{2}-\d{2}$/.test(d.expiry) ||
    date > d.expiry ||
    !validDossier(d)
  ) {
    return ''
  }

  const e = examples[d.sample]

  return [
    s('Practice only - Residents meeting', '模擬演練 - 住戶會議'),
    sourceLabel(d.sample),
    e.quote,
    e.summary,
    e.question,
    s(
      'Design alternative only. Confirm cost, disruption, duration and outstanding issues with a professional.',
      '僅為設計方案。費用、影響範圍、工期與未解問題，須請專業人員確認。'
    ),
    s('Recorded steps', '已記錄階段'),
    ...d.decisions.flatMap((v, i) =>
      v.date ? [milestones[i] + ' - ' + v.date] : []
    ),
    s('Prepared on ', '製作日期 ') + date
  ].join('\n\n')
}
