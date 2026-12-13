import type { ReactNode, FormEvent, ComponentProps } from 'react'
import { Icon, type Glyph } from './icons'
import { say as s } from './language'

export const surface =
  'min-w-0 rounded-2xl bg-white ring-1 ring-edge p-4 sm:p-6'
export const row = 'flex flex-wrap items-center gap-3'
export const grid = 'grid items-start gap-5 lg:grid-cols-2 lg:gap-6'
export const heading = 'text-lg font-bold leading-snug sm:text-xl'
export const quiet = 'text-sm leading-relaxed text-faint'
export const link =
  'inline-flex min-h-11 items-center gap-1.5 text-sm font-semibold text-tide hover:underline underline-offset-4'
export const actions =
  'inline-flex items-center justify-center gap-2 min-h-11 rounded-[10px] px-4 py-2.5 text-[0.9375rem] leading-snug font-semibold transition-colors motion-reduce:transition-none'

export function Action({
  light = false,
  className = '',
  ...props
}: ComponentProps<'button'> & { light?: boolean }) {
  return (
    <button
      type="button"
      {...props}
      className={[
        actions,
        light
          ? 'bg-sea text-tide enabled:hover:bg-teal-100'
          : 'bg-tide text-white enabled:hover:bg-teal-900',
        className
      ].join(' ')}
    />
  )
}

export function Field({
  label,
  ...props
}: ComponentProps<'input'> & { label: string }) {
  return (
    <label className="block min-w-0 text-sm font-semibold">
      {label}
      <input maxLength={90} autoComplete="off" {...props} />
    </label>
  )
}

export function Ref({ href, children }: { href: string; children: ReactNode }) {
  return (
    <a href={href} className={link} target="_blank" rel="noopener noreferrer">
      {children} <Icon name="out" size={15} />
    </a>
  )
}

export const segments =
  'flex flex-wrap items-stretch rounded-xl bg-paper p-1 gap-1'
export const segment =
  'min-h-10 flex-1 rounded-lg px-2 py-1.5 text-sm font-semibold leading-snug text-faint hover:text-tide aria-pressed:bg-white aria-pressed:text-tide aria-pressed:shadow-sm aria-pressed:ring-1 aria-pressed:ring-edge'

export function SectionName({
  icon,
  children
}: {
  icon: Glyph
  children: ReactNode
}) {
  return (
    <h2 className={heading + ' flex items-center gap-2.5'}>
      <span className="text-tide">
        <Icon name={icon} size={22} />
      </span>
      {children}
    </h2>
  )
}

export function formValues(event: FormEvent<HTMLFormElement>) {
  event.preventDefault()
  const data = new FormData(event.currentTarget)

  return (name: string) => String(data.get(name) ?? '').trim()
}

export function download(text: string, filename: string) {
  const url = URL.createObjectURL(
    new Blob([text], { type: 'text/plain;charset=utf-8' })
  )
  const a = document.createElement('a')

  a.href = url
  a.download = filename + '.txt'
  a.click()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}

export function Paper({ value, file }: { value: string; file: string }) {
  return (
    <section className={surface + ' print:ring-0 print:p-0'}>
      <pre className="whitespace-pre-wrap font-sans text-lg leading-relaxed print:text-xl">
        {value}
      </pre>
      <div className={row + ' mt-6 print:hidden'}>
        <Action onClick={() => download(value, file)}>
          <Icon name="download" />
          {s('Download offline copy', '下載離線文字檔')}
        </Action>
        <Action light onClick={() => window.print()}>
          <Icon name="print" />
          {s('Print large type', '列印大字版')}
        </Action>
      </div>
    </section>
  )
}
