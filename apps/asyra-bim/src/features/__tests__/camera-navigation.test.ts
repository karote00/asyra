import { describe, expect, it, vi } from 'vitest'
import type { Core } from '@asyra/core'
import { readSpatialCamera, spatialCameraDistance } from '@asyra/preset/spatial'
import { cameraNavigation } from '../../common-apis/camera-navigation.js'
import { MemberKeys } from '../../domain/member.js'
import { wheelNavigation } from '../wheel-navigation.js'

describe('camera navigation reference ownership', () => {
  const fixture = () => {
    let camera = readSpatialCamera({
      kind: 'camera',
      position: [0, 0, 10],
      target: [0, 0, 9],
      up: [0, 1, 0],
      fov: 40,
      near: 0.000001,
      far: 10000
    })
    const raycast = vi.fn(() => [{ point: [0, 0, 0] }])
    const core = { raycastSpatial: raycast } as unknown as Core
    const host = {
      clientHeight: 600,

      getBoundingClientRect: () => ({
        left: 0,
        top: 0,
        width: 800,
        height: 600
      })
    } as unknown as HTMLElement
    const navigation = cameraNavigation(
      core,
      host,
      () => camera,
      (next) => {
        camera = next
      }
    )

    return {
      navigation,
      raycast,

      read: () => camera
    }
  }

  it('acquires one reference per gesture and releases it on cancellation and restart', () => {
    const { navigation, raycast, read } = fixture()

    navigation.beginNavigation({ x: 400, y: 300 })
    for (let i = 0; i < 24; i++) {
      navigation.pan(1, 0)
    }

    expect(raycast).toHaveBeenCalledTimes(1)
    const first = read().position[0]

    expect(first).toBeCloseTo((-24 * 20 * Math.tan(Math.PI / 9)) / 600, 8)
    navigation.endNavigation()
    raycast.mockReturnValue([{ point: [0, 0, -10] }])
    navigation.beginNavigation({ x: 400, y: 300 })
    navigation.pan(24, 0)
    expect(raycast).toHaveBeenCalledTimes(2)
    expect(read().position[0] - first).toBeCloseTo(first * 2, 8)
  })

  it('successive zoom commands use the pending camera without requiring a rendered frame', () => {
    const { navigation, raycast, read } = fixture()

    navigation.zoom(0.5)
    navigation.zoom(0.5)
    expect(read().position).toEqual([0, 0, 2.5])
    expect(read().target).toEqual([0, 0, 0])
    expect(raycast.mock.calls).toHaveLength(2)
  })

  it('applies the same pinch scale over many small samples and keeps wheel zoom separate', () => {
    const { navigation, raycast, read } = fixture()
    const defineFeature = vi.fn()

    wheelNavigation({ defineFeature }, navigation)
    const zoom = defineFeature.mock.calls.find(
      ([name]) => name === MemberKeys.wheelZoom
    )?.[2].execution

    const send = (y: number, deltaMode: number, ctrl: boolean) =>
      zoom({
        detail: {
          wheel: {
            point: { x: 400, y: 300 },
            delta: { x: 0, y },
            deltaMode,
            modifiers: { ctrl, meta: !ctrl }
          }
        }
      })

    for (let i = 0; i < 20; i++) {
      send((-100 * Math.log(2)) / 20, 0, true)
    }

    expect(read().position[2]).toBeCloseTo(5, 8)
    expect(raycast).toHaveBeenCalledTimes(20)
    send(80, 1, true)
    expect(read().position[2]).toBeCloseTo(5 * Math.exp(0.16), 8)
    send(-80, 0, false)
    expect(read().position[2]).toBeCloseTo(5, 8)
  })

  it('empty space preserves the current target plane and rejects invalid zoom factors', () => {
    const { navigation, raycast, read } = fixture()

    raycast.mockReturnValue([])
    navigation.zoom(0.5)
    expect(spatialCameraDistance(read())).toBeCloseTo(0.5)
    expect(read().target).toEqual([0, 0, 9])
    for (const value of [0, -1, NaN, Infinity]) {
      expect(() => navigation.zoom(value)).toThrow('Invalid camera zoom')
    }
  })
})
