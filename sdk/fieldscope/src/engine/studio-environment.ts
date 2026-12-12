import { PMREMGenerator, type WebGLRenderer } from 'three'
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js'

export function usesSoftwareGraphics(renderer: WebGLRenderer) {
  const gl = renderer.getContext()
  const ext = gl.getExtension('WEBGL_debug_renderer_info')

  return Boolean(
    ext &&
    /swiftshader|llvmpipe|softpipe|software rasterizer/i.test(
      gl.getParameter(ext.UNMASKED_RENDERER_WEBGL)
    )
  )
}

export function createStudioEnvironment(
  renderer: WebGLRenderer,
  software: boolean
) {
  const studio = new RoomEnvironment()
  const generator = new PMREMGenerator(renderer)

  try {
    return generator.fromScene(studio, 0, 0.1, 100, {
      size: software ? 32 : 256
    })
  } finally {
    generator.dispose()
    studio.dispose()
  }
}
