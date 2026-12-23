import { createSelectionBounds } from '../../ui/selection-bounds.js'
import { PresetProfiles } from '../../constants.js'
import { registerUIContextProperties } from '../../ui/register-properties.js'
import type { PresetDefaultInstallContext } from '../types.js'
import {
  acquireBaseProperties,
  acquireFrameworkEvents,
  acquireUIContextProjection
} from '../installation.js'

export const installUIContextDefault = (
  context: PresetDefaultInstallContext
): void => {
  acquireBaseProperties(context)
  acquireFrameworkEvents(context)
  const bounds =
    context.profile === PresetProfiles['2D']
      ? createSelectionBounds()
      : undefined

  registerUIContextProperties(context.core, bounds?.property)
  acquireUIContextProjection(context, bounds?.bind)
}
