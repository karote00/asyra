// @vitest-environment node
import core from '@asyra/core'
import { expect, it } from 'vitest'
import { registerSpatialMesh, SPATIAL_MESH_COMPONENT } from '../spatial.js'

it('declares independent spatial pose and content owners instead of a full descriptor property', () => {
  const release = registerSpatialMesh(core)

  try {
    const relations = core.getComponentPropertyRelations(SPATIAL_MESH_COMPONENT)
    const properties = relations.map(({ propertyName }) => propertyName)

    expect(properties).toEqual([
      'spatialPosition',
      'spatialRotation',
      'spatialScale',
      'spatialGeometry',
      'spatialAppearance',
      'spatialSelectable'
    ])
    expect(new Set(relations.map(({ property }) => property.type)).size).toBe(
      properties.length
    )
  } finally {
    release()
  }
})
