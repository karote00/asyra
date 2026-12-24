import { EditorCommands } from './commands.js'
import { ComponentTools } from '../domain/components.js'
import { CreationTools } from '../domain/tools.js'
import { LandmarkSources } from '../demos/landmarks.js'
import { icon, tool } from './controls.js'

/** Static composition only; Core subscriptions and commands belong to Studio. */
export function studioShell() {
  return `<div class="group flex h-dvh min-h-0 flex-col bg-surface text-ink" data-pane="model" id="workbench">
    <header class="flex min-h-12 shrink-0 items-center gap-1 border-b border-line px-3">
      <span class="mr-auto flex items-center gap-2 text-sm font-semibold tracking-tight"><span class="grid size-7 place-items-center rounded-md bg-accent text-white">A</span>Asyra BIM</span>
      <span id="saved" class="sr-only">Not saved</span><span id="save-indicator" class="mr-2 size-2 rounded-full bg-muted" role="img" aria-label="Autosave status" title="Automatic local saving"></span>
      ${tool('undo', 'Undo', 'undo', 'Mod+Z')}${tool('redo', 'Redo', 'redo', 'Mod+Shift+Z')}
      <span class="mx-1 h-5 border-l border-line"></span>
      ${tool('open-file', 'Open model file', 'folder')}${tool('export', 'Download model', 'download')}${tool('reopen', 'Reopen saved model', 'restore')}
      ${tool('theme', 'Toggle colour theme', 'sun')}
      <input type="file" id="import" accept=".json,application/json" class="hidden" aria-label="Open model file"/>
    </header>
    <nav id="top-tools" aria-label="Model tools" class="flex shrink-0 flex-wrap items-center gap-1 border-b border-line bg-raised px-3 py-1.5">
      <div class="flex flex-wrap items-center gap-1">
        ${tool('mode-select', 'Select', 'select', 'V')}${tool('mode-orbit', 'Orbit', 'orbit', 'O')}${tool('mode-pan', 'Pan', 'pan', 'H')}
        <span class="mx-1 h-5 border-l border-line"></span>
        <div role="group" aria-label="Geometry tools" class="flex items-center gap-1">${CreationTools.map((entry) => tool(entry.id, entry.label, entry.icon, entry.shortcut)).join('')}</div>
        <span class="mx-1 h-5 border-l border-line"></span>
        <div role="group" aria-label="BIM components" class="flex items-center gap-1">${ComponentTools.map((entry) => tool(`component-${entry.kind}`, `Create ${entry.label.toLowerCase()}`, entry.icon, entry.kind === 'beam' ? 'Mod+B' : '')).join('')}</div>
      </div>
      <div class="ml-auto flex flex-wrap items-center gap-1">${tool('fit', 'Fit model', 'fit', 'Home')}${tool('focus', 'Focus selection', 'focus', 'F')}<span class="mx-1 h-5 border-l border-line"></span><button id="taipei" class="h-8 border-transparent px-2 text-xs">Taipei 101</button><button id="multi-101" class="h-8 border-transparent px-2 text-xs">multi-101</button><button id="bridge" class="h-8 border-transparent px-2 text-xs">Danjiang Bridge</button>${tool('help', 'Navigation help', 'help', '?')}</div>
    </nav>
    <nav aria-label="Workspace panels" class="flex shrink-0 border-b border-line p-1 lg:hidden">
      <button id="pane-scene" class="flex flex-1 items-center justify-center gap-2 border-0 py-2 text-xs aria-[current=true]:bg-selected aria-[current=true]:text-accent" aria-label="Scene panel">${icon('tree')}Scene</button>
      <button id="pane-model" class="flex flex-1 items-center justify-center gap-2 border-0 py-2 text-xs aria-[current=true]:bg-selected aria-[current=true]:text-accent" aria-label="Model panel">${icon('cube')}Model</button>
      <button id="pane-properties" class="flex flex-1 items-center justify-center gap-2 border-0 py-2 text-xs aria-[current=true]:bg-selected aria-[current=true]:text-accent" aria-label="Properties panel">${icon('sliders')}Properties</button>
    </nav>
    <div class="workspace grid min-h-0 flex-1 grid-cols-1 lg:grid-cols-[220px_minmax(0,1fr)_272px] xl:grid-cols-[240px_minmax(0,1fr)_288px]">
      <aside class="browser hidden min-h-0 min-w-0 flex-col border-r border-line bg-surface group-data-[pane=scene]:flex lg:flex" aria-label="Scene tree">
        <div class="flex h-11 shrink-0 items-center px-4 text-xs font-semibold">Scene<span id="count" class="sr-only">0</span></div>
        <div class="px-3 pb-3"><input id="search" type="search" placeholder="Search members" aria-label="Find a member" class="h-8 w-full text-xs"/></div>
        <div id="members" role="tree" aria-multiselectable="true" aria-label="Model members" class="relative min-h-0 flex-1 select-none overflow-y-auto overscroll-contain"></div>
        <p id="scene-empty" class="px-4 py-5 text-xs text-muted">Add a member or open a demo to start.</p>
      </aside>
      <main class="relative hidden min-h-0 min-w-0 flex-col overflow-hidden bg-canvas group-data-[pane=model]:flex lg:flex">
        <div class="absolute inset-x-0 top-0 z-10 flex items-start gap-1 p-2 pointer-events-none">
          <div class="pointer-events-auto ml-auto flex flex-col items-end gap-1">
            <div id="view-cube" role="group" aria-label="Camera orientation - drag to orbit, arrows to rotate, Home to reset" tabindex="0" class="size-[104px] touch-none rounded-xl outline-none"></div>
          </div>
        </div>
        <div id="viewport" aria-label="3D model viewport" tabindex="0" class="min-h-0 flex-1 touch-none outline-none data-[mode=pan]:cursor-grab data-[mode=orbit]:cursor-grab data-[mode=select]:cursor-default data-[mode=create]:cursor-crosshair"></div>
      </main>
      <aside class="inspector hidden min-h-0 min-w-0 flex-col overflow-y-auto border-l border-line bg-surface group-data-[pane=properties]:flex lg:flex" aria-label="Member properties">
        <div id="member-inspector">
        <div id="empty" class="flex flex-col items-center gap-3 px-6 py-16 text-center text-xs leading-5 text-muted">${icon('select')}Select a member to edit its properties.</div>
        <form id="properties" hidden class="flex min-w-0 flex-col">
          <div id="fields" class="grid grid-cols-2 gap-x-3 gap-y-4 px-4 py-4"></div>
        </form>
        </div>
      </aside>
    </div>
    <div id="save-error" role="alert" hidden class="flex shrink-0 items-center gap-2 border-t border-danger bg-surface px-3 py-2 text-xs text-danger"><span id="save-error-text" class="min-w-0 flex-1"></span>${tool('retry-save', 'Retry saving', 'retry')}</div>
        <div id="status" role="status" hidden class="pointer-events-none fixed z-50 bottom-4 left-4 right-4 w-fit max-w-[calc(100%-2rem)] rounded-lg border border-line bg-surface px-3 py-2 text-xs shadow-sm">Starting…</div>
    <dialog id="component-dialog" aria-labelledby="component-title" class="m-auto max-h-[85dvh] w-[min(480px,calc(100vw-32px))] overflow-y-auto rounded-xl border border-line bg-surface p-5 text-ink shadow-xl backdrop:bg-black/30"></dialog>
    <dialog id="help-dialog" class="m-auto max-h-[85dvh] w-[min(440px,calc(100vw-32px))] overflow-y-auto rounded-xl border border-line bg-surface p-5 text-ink shadow-xl backdrop:bg-black/30">
      <div class="mb-4 flex items-center justify-between"><h2 class="text-sm font-semibold">Navigation & shortcuts</h2>${tool('close-help', 'Close help', 'close')}</div>
      <dl class="grid grid-cols-[1fr_auto] gap-x-4 gap-y-3 text-xs">${EditorCommands.map((entry) => `<dt>${entry.label}</dt><dd>${entry.shortcut}</dd>`).join('')}<dt>Rename tree element</dt><dd>F2</dd><dt>Orbit</dt><dd>Option / Alt + left drag / Middle drag</dd><dt>Pan by dragging</dt><dd>Option / Alt + Shift + left drag / Space + left drag</dd><dt>Pan</dt><dd>Scroll or swipe with two fingers</dd><dt>Zoom</dt><dd>Ctrl / Cmd + scroll or pinch</dd><dt>Select / Pan / Orbit tool</dt><dd>V / H / O</dd><dt>Box / Cylinder</dt><dd>B / C</dd><dt>Front / Right / Top / Perspective</dt><dd>1 / 3 / 7 / 0</dd><dt>Toggle selection</dt><dd>Mod + click / Shift + click</dd><dt>Move members</dt><dd>Left drag a member in Select</dd><dt>Box select</dt><dd>Drag empty space (Shift / Mod adds)</dd><dt>Cycle overlapping members</dt><dd>Hover, Tab, then click</dd><dt>Tree range</dt><dd>Shift + click</dd><dt>Clear selection</dt><dd>Escape</dd></dl>
      <p class="mt-4 text-xs leading-5 text-muted">Mod means Command on Mac or Control on Windows. Completed edits save automatically in this browser. Choose Box or Cylinder, then click for the default shape or drag to resize. BIM component icons open a parameter dialog; confirmation creates one component at the entered coordinates. Creation returns to Select. Escape cancels incomplete work without adding an Undo entry. The view cube uses perspective views.</p>
      <details class="mt-5 border-t border-line pt-4 text-xs leading-5 text-muted"><summary class="cursor-pointer font-medium text-ink">Reconstruction sources</summary><p class="mt-3">Exterior reconstructions, not as-built models. Unverified profiles and anchors are estimates.</p><a href="${LandmarkSources.taipei.url}" target="_blank" rel="noopener noreferrer" class="text-accent underline">Taipei 101</a><p>${LandmarkSources.taipei.known} ${LandmarkSources.taipei.estimated}</p><a href="${LandmarkSources.bridge.url}" target="_blank" rel="noopener noreferrer" class="text-accent underline">Danjiang Bridge</a><p>${LandmarkSources.bridge.known} ${LandmarkSources.bridge.estimated}</p></details>
    </dialog>
  </div>`
}
