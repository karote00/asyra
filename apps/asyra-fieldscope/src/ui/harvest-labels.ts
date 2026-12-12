import type { MessageKey } from './i18n/messages'
export const movingParts: Record<string, MessageKey> = {
  Shoulder: 'bench.shoulder',
  Elbow: 'bench.elbow',
  Forearm: 'bench.forearm',
  Wrist_roll: 'bench.wrist',
  Gripper: 'bench.gripper',
  Blade_pivot: 'bench.shears',
  Detachable_shears: 'bench.shears'
}
export const cropParts: Record<string, MessageKey> = {
  stems: 'machine.stems',
  foliage: 'machine.foliage',
  veins: 'machine.foliage',
  green: 'machine.cropFruit',
  turning: 'machine.cropFruit',
  ripe: 'machine.cropFruit',
  flowers: 'machine.flowers'
}
