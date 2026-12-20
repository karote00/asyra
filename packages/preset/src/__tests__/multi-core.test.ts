// @vitest-environment node
import { it, expect } from 'vitest'
import { Core } from '@asyra/core'
import { Factory } from '@asyra/factory'
import { InputSystem } from '@asyra/input-system'
import { PropsManager } from '@asyra/props-manager'
import { Render } from '@asyra/render'
import { SceneTree } from '@asyra/scene-tree'
import { SelectionManager } from '@asyra/selection'
import { SystemContext } from '@asyra/system-context'
import { applyPreset } from '../preset.js'
import { PresetProfiles, PresetDefaults } from '../constants.js'
import { PresetSystemPropertyKeys } from '../system-property-keys.js'

function create() {
  const props = new PropsManager()
  const factory = new Factory()
  const core = new Core({
    props,
    factory,
    sceneTree: new SceneTree(props),
    selection: new SelectionManager(),
    systemContext: new SystemContext(),
    inputSystem: new InputSystem(),
    render: new Render()
  })

  return { core, factory }
}

it('installs the same input and selection defaults in two Cores without crossing lifetimes', async () => {
  const a = create()
  const b = create()
  const options = {
    profile: PresetProfiles.CUSTOM,
    defaults: [PresetDefaults.INPUT, PresetDefaults.SELECTION]
  }

  applyPreset(a.core, options)
  applyPreset(b.core, options)
  const tool = PresetSystemPropertyKeys.PRIMARY_TOOL

  a.core.setSystemProperty(tool, 'rectangle')
  b.core.setSystemProperty(tool, 'ellipse')
  expect(a.core.getUIProperty(tool)).toBe('rectangle')
  expect(b.core.getUIProperty(tool)).toBe('ellipse')
  a.core.selectElements(['first'])
  b.core.selectElements(['second'])
  expect(a.core.getSelectedElementIds()).toEqual(['first'])
  expect(b.core.getSelectedElementIds()).toEqual(['second'])
  a.factory.undo()
  expect(a.core.getSelectedElementIds()).toEqual([])
  expect(b.core.getSelectedElementIds()).toEqual(['second'])
  const next = await a.core.resetRuntime()

  applyPreset(next, options)
  expect(b.core.getUIProperty(tool)).toBe('ellipse')
  expect(next.getSelectedElementIds()).toEqual([])
  await b.core.resetRuntime()
  await next.resetRuntime()
})
