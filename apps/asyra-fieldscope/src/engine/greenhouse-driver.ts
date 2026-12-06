import {
  ACESFilmicToneMapping,
  Mesh,
  PCFSoftShadowMap,
  WebGLRenderer,
  type Group
} from 'three'

/** Install the articulated machine in the greenhouse's perspective pass. */
export function createGreenhouseDriver(installation: Group) {
  const renderer = new WebGLRenderer({ antialias: true, alpha: false })

  renderer.toneMapping = ACESFilmicToneMapping
  renderer.shadowMap.enabled = true
  renderer.shadowMap.type = PCFSoftShadowMap

  const draw = renderer.render.bind(renderer)

  renderer.render = (scene, camera) => {
    if (camera.type !== 'PerspectiveCamera') {
      draw(scene, camera)

      return
    }

    if (!installation.visible && installation.parent) {
      installation.removeFromParent()
      renderer.domElement.removeAttribute('role')
    } else if (
      installation.visible &&
      installation.parent !== scene &&
      installation.children.length > 0
    ) {
      const chassis = installation
        .getObjectByName('chassis')
        ?.getObjectByProperty('isMesh', true)

      if (!(chassis instanceof Mesh)) {
        throw new Error('Missing harvester chassis')
      }

      chassis.onAfterRender = () => {
        renderer.domElement.setAttribute('role', 'img')
        delete (chassis as Partial<Mesh>).onAfterRender
      }

      scene.add(installation)
    }

    // This branch is owned by the App driver, outside Preset's retained records.
    if (installation.parent === scene) {
      installation.updateMatrixWorld(true)
    }

    draw(scene, camera)
  }

  return renderer
}
