export const legacyGeometry = {
  kind: 'prism',
  width: 2,
  depth: 4,
  height: 3,
  topWidth: 1,
  topDepth: 2
}
export const legacyRotation = [0, Math.sin(0.3), 0, Math.cos(0.3)] as const
export const legacyPosition = [11, 13, 17] as const

export function legacyTransformDocument(
  deformation: readonly number[],
  geometry: unknown = legacyGeometry
) {
  return JSON.stringify({
    version: '7.0.0',
    geometryTable: [geometry],
    core: {
      version: '1.0.0',
      sceneTree: {
        workspace: 'w',
        workspaceList: ['w'],
        elements: {
          w: {
            id: 'w',
            type: 'workspace',
            name: 'Model',
            parentId: '',
            visible: true,
            lock: false,
            children: ['a']
          },
          a: {
            id: 'a',
            type: 'model-member',
            name: 'Preserved member',
            parentId: 'w',
            visible: true,
            lock: false,
            props: { memberData: 'pa' }
          }
        }
      },
      props: {
        pa: {
          id: 'pa',
          type: 'model-member-data',
          role: 'column',
          geometry: 0,
          position: legacyPosition,
          rotation: legacyRotation,
          fill: { kind: 'solid', color: '#aabbcc', opacity: 1 },
          deformation
        }
      }
    }
  })
}
