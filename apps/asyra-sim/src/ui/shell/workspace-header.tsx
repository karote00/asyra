import type { ReactNode } from 'react'
import { ThemeToggle } from './theme-toggle'

export function WorkspaceHeader({
  title,
  compactTitle,
  children
}: {
  title: string
  compactTitle?: string
  children: ReactNode
}) {
  return (
    <header
      className="topbar h-16 flex-none flex items-center justify-between py-0 px-[26px]
        bg-sim-surface border-b border-b-sim-divider gap-6 max-[800px]:py-0
        max-[800px]:px-4 max-[700px]:gap-[10px] max-[700px]:py-0
        max-[700px]:px-3 max-[365px]:gap-1 max-[365px]:px-2"
    >
      <div
        className="brand flex items-center gap-3 [&_strong]:text-[20px]
          [&_strong]:tracking-[-0.8px] [&_strong]:text-sim-text
          [&_strong_>_span]:font-normal [&_strong_>_span]:text-sim-muted
          [&_strong_>_span]:ml-[3px]  max-[700px]:gap-2"
      >
        <span
          className="brand-mark font-[750] text-[27px] bg-[#123340] text-[#fff] w-[33px]
            h-[33px] rounded-[9px] leading-[30px] text-center
            [&_span]:text-[#64d2bd]"
        >
          a<span>-</span>
        </span>

        <strong className="max-[561px]:hidden">
          {'Asyra'.toLowerCase()}

          <span>sim</span>
        </strong>
      </div>

      <h1 className="sr-only">{title}</h1>
      <details
        className="sim-examples relative z-20 mr-auto min-w-0 border-0 pt-0"
        onBlur={(event) => {
          if (
            !event.currentTarget.contains(event.relatedTarget as Node | null)
          ) {
            event.currentTarget.open = false
          }
        }}
        onKeyDown={(e) => {
          if (e.key === 'Escape') {
            e.currentTarget.open = false
            e.currentTarget.querySelector('summary')?.focus()
          }
        }}
      >
        <summary
          aria-label={'Simulations - ' + title}
          className="m-0 list-none [&>span]:float-none [&>span]:[font:inherit] [&>span]:text-inherit [&::-webkit-details-marker]:hidden
            max-[561px]:px-1.5 max-[561px]:py-[9px] max-[561px]:gap-1 cursor-pointer rounded-md border border-sim-border px-3 py-2 text-xs font-semibold text-sim-text flex items-center gap-2"
        >
          {compactTitle ? (
            <>
              <span className="hidden truncate min-[561px]:block">{title}</span>
              <span className="block truncate min-[561px]:hidden">
                {compactTitle}
              </span>
            </>
          ) : (
            <span className="block truncate">{title}</span>
          )}
          <span aria-hidden="true">⌄</span>
        </summary>
        <nav
          aria-label="Simulation library"
          className="absolute top-full mt-2 w-52 left-0 max-[561px]:-left-10 border border-sim-border rounded-lg bg-sim-surface p-1 shadow-lg grid [&_a]:p-3 [&_a:hover]:bg-sim-hover"
        >
          <a href="?example=pattern">Process design</a>
          <a href="?example=wafer">Wafer oxide etch</a>
          <a href="?example=lithography">Interference lithography</a>
          <a href="?example=etching">Etch cross-section</a>
          <a href="?example=robot">Robot arm</a>
        </nav>
      </details>
      {children}

      <ThemeToggle />

      <span
        className="local-badge text-[10px] text-sim-success-text flex items-center
          gap-[7px] [&_i]:w-[6px] [&_i]:h-[6px] [&_i]:rounded-full
          [&_i]:bg-[#31a88d] [&_i]:inline-block max-[800px]:hidden"
      >
        <i />
        Private by default
      </span>
    </header>
  )
}
