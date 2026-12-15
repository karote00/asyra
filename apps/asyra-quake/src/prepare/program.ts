import { say as s } from './language'
import { replace } from './checks'
export const topics = [
  s('Meeting point practice', '集合點演練'),
  s('Accessible field visit', '無障礙走訪'),
  s('Equipment lesson', '防災設備課'),
  s('Building records clinic', '耐震評估說明會')
]

export function newProgram() {
  return {
    seats: Array.from({ length: 20 }, () => ({ topic: 0, consent: '' })),
    responses: topics.map(() => ({ what: '', when: '', date: '' })),
    session: '',
    topic: 0
  }
}

export type Program = ReturnType<typeof newProgram>
export const threshold = 5

export function validProgram(data: Program) {
  return (
    data.topic < topics.length &&
    data.seats.every(
      (item) =>
        item.topic < topics.length &&
        (!item.consent || /^\d{4}-\d{2}-\d{2}$/.test(item.consent))
    )
  )
}

export function vote(p: Program, index: number, topic: number, date: string) {
  if (!p.seats[index] || !topics[topic]) {
    return p
  }

  return {
    ...p,
    seats: replace(p.seats, index, { topic: date ? topic : 0, consent: date })
  }
}

export function group(p: Program, index: number) {
  const n = p.seats.filter(
    (item) => item.consent && item.topic === index
  ).length

  if (n < threshold || !topics[index]) {
    return undefined
  }

  return { label: topics[index], count: n }
}

export function report(p: Program) {
  return [
    s('Exercise - Anonymous topics', '練習 - 匿名課程需求'),
    ...topics.flatMap((_, i) => {
      const result = group(p, i)

      return result ? [result.label + ' - ' + result.count] : []
    }),
    s(
      'Counts below five are hidden. No enrollment or notification.',
      '未達五份不列出。沒有報名或通知功能。'
    )
  ].join('\n')
}

export function invitation(p: Program) {
  return [
    s('Community practice - Invitation draft', '社區防災練習 - 邀請草稿'),
    topics[p.topic],
    p.session,
    s(
      'Bring a blank card. Try an exercise independently, compare with permission, then name one task to revisit.',
      '請帶空白卡片，各自練習，經同意再比較，選出一件要重新確認的事。'
    ),
    s(
      'Fictional examples only. You can decline or withdraw. Never write an address or phone number.',
      '請用虛構案例，可拒絕或撤回。請勿填寫地址或電話。'
    )
  ].join('\n\n')
}
