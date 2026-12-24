import { act, cleanup, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  position: vi.fn(),
  fills: vi.fn(),
  strokes: vi.fn(),
  listeners: new Set<() => void>(),
  selected: new Set(['selected']),
  data: {} as Record<string, { type: string }>
}))

vi.mock('../../providers', async () => {
  const { useSyncExternalStore } = await import('react')

  const { UIContext } = await import('@asyra/ui-context')
  const { initSelectionInspector } =
    await import('../../init/derived-state/selection-inspector')
  const ui = new UIContext()

  initSelectionInspector(ui.registerProperty.bind(ui), () => mocks.data)
  const updates = ui.observeSelection((selectedIds) => ({
    selectedIds,
    elements: [],

    getComputed: () => ({ get: () => undefined })
  }))
  let previousRows: typeof mocks.data | undefined
  let previousSelection: typeof mocks.selected | undefined

  const snapshot = () => {
    if (previousRows !== mocks.data || previousSelection !== mocks.selected) {
      previousRows = mocks.data
      previousSelection = mocks.selected
      updates.select(mocks.selected)
    }

    return ui.get('selectionInspector')
  }

  const subscribe = (notify: () => void) => {
    mocks.listeners.add(notify)

    return () => {
      mocks.listeners.delete(notify)
    }
  }

  return {
    useSelectionInspector: () => useSyncExternalStore(subscribe, snapshot),

    usePathEditingVectorId: () => null,

    useSelectedVectorPoint: () => null
  }
})
vi.mock('../text', () => ({ default: () => <div>Typography</div> }))
vi.mock('../position', () => ({
  default: () => {
    mocks.position()

    return <div>Position</div>
  }
}))
vi.mock('../dimension', () => ({ default: () => <div>Dimension</div> }))
vi.mock('../rotation', () => ({ default: () => <div>Rotation</div> }))
vi.mock('../fills', () => ({
  default: () => {
    mocks.fills()

    return <div>Fills</div>
  }
}))
vi.mock('../strokes', () => ({
  default: () => {
    mocks.strokes()

    return <div>Strokes</div>
  }
}))
import Properties from '../index'

afterEach(() => {
  cleanup()
  mocks.selected = new Set(['selected'])
  mocks.data = {}
})

it('updates the live inspector policy without redispatching unchanged geometry controls', () => {
  mocks.data = {
    selected: { type: 'rect' },
    next: { type: 'rect' },
    fixed: { type: 'frame' }
  }
  mocks.position.mockClear()
  render(<Properties />)

  const select = (...ids: string[]) =>
    act(() => {
      mocks.selected = new Set(ids)
      for (const notify of mocks.listeners) {
        notify()
      }
    })

  expect(screen.getByText('Rectangle')).toBeTruthy()
  select('selected', 'next')
  expect(screen.getByText('Dimension')).toBeTruthy()
  select('fixed')
  expect(screen.getByText('Frame')).toBeTruthy()
  expect(screen.queryByText('Dimension')).toBeNull()
  expect(mocks.position).toHaveBeenCalledOnce()
  select()
  expect(screen.getByText('No selection')).toBeTruthy()
  expect(screen.getByText('Position').closest('[hidden][inert]')).toBeTruthy()
})

it('keeps appearance controls mounted across membership changes with the same policy', () => {
  mocks.data = {
    selected: { type: 'rect' },
    next: { type: 'oval' },
    label: { type: 'text' }
  }
  render(<Properties />)

  const select = (...ids: string[]) =>
    act(() => {
      mocks.selected = new Set(ids)
      for (const notify of mocks.listeners) {
        notify()
      }
    })

  mocks.fills.mockClear()
  mocks.strokes.mockClear()
  select('next')
  expect(screen.getByText('Oval')).toBeTruthy()
  select('selected', 'next')
  expect(screen.getByText('Selection')).toBeTruthy()
  expect(mocks.fills).not.toHaveBeenCalled()
  expect(mocks.strokes).not.toHaveBeenCalled()
  select('label')
  expect(screen.queryByText('Strokes')).toBeNull()
  expect(screen.getByText('Fills')).toBeTruthy()
  select('label', 'next')
  expect(screen.getByText('Strokes')).toBeTruthy()
  select()
  expect(screen.queryByText('Fills')).toBeNull()
})

it('reads selected types once for the inspector title and size policy and refreshes after a replacement', () => {
  const read = vi.fn((id: string) => ({
    type: id === 'last' ? 'frame' : 'rect'
  }))

  mocks.selected = new Set(['one', 'two', 'last'])
  for (const id of mocks.selected) {
    Object.defineProperty(mocks.data, id, { get: () => read(id) })
  }

  const { rerender } = render(<Properties />)

  expect(screen.getByText('Selection')).toBeTruthy()
  expect(screen.queryByText('Dimension')).toBeNull()
  expect(read.mock.calls.flat()).toEqual(['one', 'two', 'last'])
  mocks.data = {
    one: { type: 'rect' },
    two: { type: 'rect' },
    last: { type: 'rect' }
  }
  rerender(<Properties />)
  expect(screen.getByText('Rectangle')).toBeTruthy()
  expect(screen.getByText('Dimension')).toBeTruthy()
})
describe('Text appearance ownership', () => {
  it('uses the complete shared Fill panel for Text and omits strokes', () => {
    mocks.data = { selected: { type: 'text' } }
    render(<Properties />)
    expect(screen.getByText('Position')).toBeTruthy()
    expect(screen.getByText('Typography')).toBeTruthy()
    expect(screen.getByText('Fills')).toBeTruthy()
    expect(screen.queryByText('Strokes')).toBeNull()
  })

  it.each(['rect', 'custom-label'])(
    'preserves appearance panels for %s',
    (type) => {
      mocks.data = { selected: { type } }
      render(<Properties />)
      expect(screen.getByText('Fills')).toBeTruthy()
      expect(screen.getByText('Strokes')).toBeTruthy()
    }
  )
})

it('explains unavailable size edits while keeping position available', () => {
  mocks.data = { selected: { type: 'frame' } }
  render(<Properties />)
  expect(screen.queryByText('Dimension')).toBeNull()
  expect(
    screen.getByText('Size editing is unavailable for this selection.')
  ).toBeTruthy()
  expect(screen.getByText('Position')).toBeTruthy()
})

it('keeps the native geometry controls stable from empty through selection and clearing', () => {
  mocks.selected = new Set()
  mocks.data = { a: { type: 'rect' }, b: { type: 'oval' } }

  const select = (...ids: string[]) =>
    act(() => {
      mocks.selected = new Set(ids)
      for (const notify of mocks.listeners) {
        notify()
      }
    })

  render(<Properties />)
  const position = screen.getByText('Position')

  expect(position.closest('[hidden]')).toBeTruthy()
  select('a')
  expect(screen.getByText('Position')).toBe(position)
  expect(position.closest('[hidden]')).toBeNull()
  select('a', 'b')
  expect(screen.getByText('Position')).toBe(position)
  select()
  expect(screen.getByText('Position')).toBe(position)
  expect(position.closest('[hidden]')).toBeTruthy()
  expect(screen.getByText('No selection')).toBeTruthy()
})

it('preserves host row attachment only for the active selection', () => {
  mocks.selected = new Set()
  mocks.data = { a: { type: 'rect' } }
  const positionRow = vi.fn()

  render(<Properties inspectorRefs={{ positionRow }} />)
  expect(positionRow).not.toHaveBeenCalled()

  const select = (...ids: string[]) =>
    act(() => {
      mocks.selected = new Set(ids)
      for (const notify of mocks.listeners) {
        notify()
      }
    })

  select('a')
  expect(positionRow).toHaveBeenCalledWith(expect.any(HTMLDivElement))
  select()
  expect(positionRow.mock.calls.at(-1)?.[0]).toBeNull()
})
