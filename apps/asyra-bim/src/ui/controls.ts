import { EditorCommands } from './commands.js'
/** One optical family for workbench actions; labels remain accessible. */
const paths = {
  undo: 'M9 5 4 10l5 5M4 10h10a6 6 0 0 1 0 12',
  redo: 'm15 5 5 5-5 5m5-5H10a6 6 0 0 0 0 12',
  folder: 'M3 7h7l2 2h9v11H3zM3 7V4h7l2 3',
  download: 'M12 3v12m-5-5 5 5 5-5M4 16v5h16v-5',
  restore: 'M3 10a9 9 0 1 1 2 9M3 4v6h6M12 7v6l4 2',
  column: 'm9 3 6 2v16l-6-2zM9 3l-3 2v16l3-2M6 5l6 2 3-2m-3 2v16',
  beam: 'm3 9 15-6 3 4-15 6zM3 9v7l3 5 15-6V7M6 13v8',
  slab: 'm3 10 10-6 8 5-10 6zM3 10v4l8 6 10-7V9m-10 6v5',
  wall: 'M3 6h18v15h-5v-8H8v8H3zM3 6l3-3h15v18M8 13l3-3h5v3',
  pier: 'M6 5c0-4 12-4 12 0s-12 4-12 0v14c0 4 12 4 12 0V5',
  fit: 'M8 3H3v5m13-5h5v5M3 16v5h5m13-5v5h-5M8 8h8v8H8z',
  focus: 'M8 3H3v5m13-5h5v5M3 16v5h5m13-5v5h-5M9 12h6m-3-3v6',
  select: 'm5 3 14 10-7 1-4 7z',
  pan: 'M8 12V5a2 2 0 0 1 4 0v6-8a2 2 0 0 1 4 0v9-6a2 2 0 0 1 4 0v9c0 4-3 7-7 7-3 0-5-2-7-5l-3-5a2 2 0 0 1 3-2l2 2',
  orbit: 'M21 12a9 9 0 1 1-3-7M21 3v5h-5M8 12c0-5 8-5 8 0s-8 5-8 0',
  cube: 'm12 3 9 5v9l-9 5-9-5V8zM3 8l9 5 9-5m-9 5v9',
  tree: 'M4 4v14h5M4 9h5M10 6h10v6H10zM10 15h10v6H10z',
  sliders: 'M4 4v16M12 4v16M20 4v16M1 8h6m2 8h6m2-8h6',
  check: 'm5 12 4 4L20 5',
  close: 'm6 6 12 12M6 18 18 6',
  copy: 'M8 8h13v13H8zM16 8V3H3v13h5',
  trash: 'M3 6h18M9 6V3h6v3M6 6l1 15h10l1-15M10 10v7m4-7v7',
  help: 'M9 8a3 3 0 1 1 5 2c-2 1-2 2-2 3m0 4v.1M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0',
  sun: 'M12 3V1m0 22v-2M3 12H1m22 0h-2M5 5 3 3m18 18-2-2M5 19l-2 2M21 3l-2 2M17 12a5 5 0 1 1-10 0 5 5 0 0 1 10 0',
  retry: 'M20 8a8 8 0 1 0 0 8M20 2v6h-6'
}

export function icon(name: keyof typeof paths) {
  return `<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.65" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" class="shrink-0"><path d="${paths[name]}"/></svg>`
}

export function tool(
  id: string,
  label: string,
  name: keyof typeof paths,
  shortcut = '',
  extra = ''
) {
  const descriptor = EditorCommands.find((entry) => entry.id === id)

  shortcut = descriptor?.shortcut ?? shortcut

  return `<button type="button" id="${id}" aria-label="${label}" title="${label}${shortcut ? ` (${shortcut})` : ''}" class="inline-flex size-9 shrink-0 items-center justify-center rounded-md border border-transparent p-0 hover:bg-hover data-[hovered=true]:bg-hover aria-pressed:bg-selected aria-pressed:text-accent ${extra}">${icon(name)}</button>`
}

export const rowClasses =
  'member flex w-full min-w-0 items-center gap-2 rounded-none border-0 px-3 py-2 text-left text-[12px] hover:bg-hover data-[hovered=true]:bg-hover aria-pressed:bg-selected aria-pressed:text-accent focus-visible:-outline-offset-2'
