import { groundLoss, phase, start } from './district'

export const scenes = [
  { capture: start, delivery: start },
  { capture: 18, delivery: 26 },
  { capture: 58, delivery: 67 },
  { capture: 100, delivery: 108 },
  { capture: 145, delivery: 153 }
] as const

const relayStart = 12
export const events: { time: number; label: string; terminal?: boolean }[] = [
  { time: start, label: 'Before' },
  { time: 0, label: 'Main shock' },
  { time: groundLoss, label: 'Ground outage' },
  { time: relayStart, terminal: true, label: 'Relay window' },
  { time: scenes[1].delivery, terminal: true, label: 'First image' },
  { time: 52, label: 'Aftershock' },
  { time: scenes[2].delivery, terminal: true, label: 'Second image' },
  { time: scenes[3].delivery, terminal: true, label: 'Third image' },
  { time: scenes[4].delivery, terminal: true, label: 'Fourth image' }
]

// The relay carries local sensor packets. An orbital scene has its own
// acquisition and delivery times. Disabling the terminal reruns the scenario.
export function linkAt(time: number, terminal: boolean) {
  const ground = time < groundLoss
  const windowOpen =
    time >= relayStart &&
    !(time >= 43 && time < 63) &&
    !(time >= 81 && time < 101)
  const linked = terminal && windowOpen
  let image = 0

  if (terminal) {
    for (let i = 1; i < scenes.length; i++) {
      if (scenes[i].delivery <= time) {
        image = i
      }
    }
  }

  const pending = scenes[image + 1]
  let state = terminal ? 'waiting' : 'offline'

  if (ground) {
    state = 'ground'
  } else if (linked) {
    state = 'satellite'
  }

  const sample = Math.floor(time)
  let received = sample

  if (!ground) {
    if (!terminal || time < relayStart) {
      received = groundLoss - 1
    } else if (time < 43) {
      received = Math.max(groundLoss - 1, sample - 2)
    } else if (time < 63) {
      received = 40
    } else if (time < 81) {
      received = sample - 2
    } else if (time < 101) {
      received = 78
    } else {
      received = sample - 2
    }
  }

  const scene = scenes[image]

  return {
    state,
    linked,
    ground,
    received,
    queued: sample - received,
    image,
    scene,
    deliveredStage: phase(scene.capture),
    inFlight: !!(terminal && pending && time >= pending.capture),
    age: Math.floor(time - scene.capture)
  }
}
