import {
  createContext,
  useContext,
  useEffect,
  useState,
  type ReactNode
} from 'react'
import type { Report } from '../domain/exercises'
import { traditionalChinese, descriptions } from './zh-TW'

function initialLocale() {
  const requested = new URL(location.href).searchParams.get('lang')

  if (requested) {
    return requested === 'zh-TW'
  }

  return navigator.language.toLowerCase().startsWith('zh')
}

const Language = createContext({
  chinese: false,

  change: () => {
    throw new Error('Missing language provider')
  }
} as { chinese: boolean; change: () => void })

export function Locale({ children }: { children: ReactNode }) {
  const [chinese, set] = useState(initialLocale)

  useEffect(() => {
    document.documentElement.lang = chinese ? 'zh-TW' : 'en'
  }, [chinese])

  function change() {
    const next = new URL(location.href)

    next.searchParams.set('lang', chinese ? 'en' : 'zh-TW')
    history.replaceState(null, '', next)
    set(!chinese)
  }

  return (
    <Language.Provider value={{ chinese, change }}>
      {children}
    </Language.Provider>
  )
}

export function useLanguage() {
  const locale = useContext(Language)

  const t = (source: string) =>
    locale.chinese && Object.hasOwn(traditionalChinese, source)
      ? traditionalChinese[source]
      : source

  function describe(site: Report, key: 'title' | 'place' | 'detail') {
    if (!locale.chinese || !Object.hasOwn(descriptions, site.id)) {
      return site[key]
    }

    if (key === 'detail') {
      return descriptions[site.id]
    }

    return t(site[key])
  }

  return { ...locale, t, describe }
}
