import prepared from './generated/lounge-upholstery.json'
import type { AssetPart } from './catalog'

export type UpholsteryAsset = keyof typeof prepared.assets

/** Load completed Blender geometry; no procedural fallback or runtime remeshing. */
export function blenderUpholstery(id: UpholsteryAsset): AssetPart[] {
  return structuredClone(prepared.assets[id]) as AssetPart[]
}
