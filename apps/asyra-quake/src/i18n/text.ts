import { zh } from './zh-TW'
export const english =
  typeof location !== 'undefined' &&
  new URLSearchParams(location.search).get('lang') === 'en'

export const t = (s: string) => (english ? s : (zh[s] ?? s))

export const locale = english ? 'en' : 'zh-TW'
