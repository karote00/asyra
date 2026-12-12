import type { Group } from 'three'
import type { Session, Point } from '../domain/harvester-session'
import type { HarvestStation } from './harvester-field'

/** Surveyed soil-lane pose. The field owner must still admit it for the active layout. */
export const continuousOrigin: Point = [25.43, 0, 17.02]

export function mountedStation(
  station: HarvestStation,
  machine: Group,
  pose: Session
) {
  if (
    !station.paired ||
    !station.fixedStance ||
    pose.phase !== 0 ||
    pose.legs.length !== 4 ||
    pose.arms.length !== 4 ||
    pose.arms[0].tool !== 'gripper' ||
    pose.arms[1].tool !== 'shears'
  ) {
    return false
  }

  let legs = 0,
    arms = 0

  machine.traverse((part) => {
    if (/^leg-\d+$/.test(part.name)) {
      legs++
    }

    if (/^arm-\d+$/.test(part.name)) {
      arms++
    }
  })

  return (
    legs === 4 &&
    arms === 4 &&
    pose.arms.every((arm, i) => {
      const root = machine.getObjectByName('arm-' + i)
      const socket = root?.getObjectByName('Tool_socket')

      return (
        !!machine.getObjectByName('leg-' + i) &&
        !!socket &&
        arm.tool !== 'empty' &&
        !!socket.getObjectByName(
          arm.tool === 'gripper' ? 'Gripper' : 'Detachable_shears'
        )?.visible
      )
    })
  )
}

export function searchLimit(
  eligible: number,
  required: number,
  examined: number,
  contacts: number
): 'insufficient' | 'obstructed' | 'unverified' {
  if (eligible < required) {
    return 'insufficient'
  }

  if (examined === eligible && contacts === eligible) {
    return 'obstructed'
  }

  return 'unverified'
}
