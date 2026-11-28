import { blenderUpholstery } from './blender-upholstery'

/** The pillow has one authoring owner: background Blender. */
export function throwPillow() {
  return blenderUpholstery('throw-pillow')[0]
}
