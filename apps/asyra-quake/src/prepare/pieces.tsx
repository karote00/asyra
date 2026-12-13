import type { ReactNode, FormEvent, ComponentProps } from 'react'
import { say as s } from './language'

export const surface = 'rounded-2xl border border-edge bg-white p-5 sm:p-7'
export const row = 'flex flex-wrap items-center gap-3'
export const grid = 'grid items-start gap-5 lg:grid-cols-2'
export const heading = 'mb-2 text-xl font-bold tracking-tight'
export const quiet = 'text-sm text-faint'
export const link =
  'inline-flex min-h-11 items-center font-semibold text-tide underline decoration-teal-300 underline-offset-4'
export const actions =
  'inline-flex items-center justify-center min-h-11 rounded-xl px-5 py-2.5 font-semibold'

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
          ? 'bg-sea text-tide hover:bg-teal-100'
          : 'bg-tide text-white hover:bg-teal-900',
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
    <label className="block min-w-0 font-medium">
      {label}
      <input maxLength={90} autoComplete="off" {...props} />
    </label>
  )
}

export function Ref({ href, children }: { href: string; children: ReactNode }) {
  return (
    <a href={href} className={link} target="_blank" rel="noopener noreferrer">
      {children} ↗
    </a>
  )
}

export function Title({
  title,
  children
}: {
  title: string
  children?: ReactNode
}) {
  return (
    <header className="mb-6">
      <h1 className="mb-1 text-3xl font-bold tracking-tight">{title}</h1>
      <div className="max-w-3xl text-faint">{children}</div>
    </header>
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
    <section className={surface + ' print:border-0 print:p-0'}>
      <pre className="whitespace-pre-wrap font-sans text-lg leading-relaxed print:text-xl">
        {value}
      </pre>
      <div className={row + ' mt-6 print:hidden'}>
        <Action onClick={() => download(value, file)}>
          {s('Download offline copy', '下載離線文字檔')}
        </Action>
        <Action light onClick={() => window.print()}>
          {s('Print large type', '列印大字版')}
        </Action>
      </div>
    </section>
  )
}
