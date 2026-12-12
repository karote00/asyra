import type { SourceMeshPart } from '@asyra/fieldscope/source-occupancy'
import type { Dyadic } from '@asyra/fieldscope/scalar-arithmetic'
import { type SourcePatch } from '@asyra/fieldscope/source-occupancy'
import {
  type WalkingRobotSource,
  type WalkingRobotPart,
  type WalkingRobotBody
} from './walking-robot-source'
import type { WalkingEvidence } from './walking-robot-definition'

type ExactVector = readonly [Dyadic, Dyadic, Dyadic]
interface Dimensions {
  readonly width: number
  readonly length: number
  readonly height: number
}
export interface WalkingMountedCrateRequest {
  readonly format: 'walking-mounted-crate-request/1'
  readonly dimensions: Dimensions
  readonly minimumClearance: Readonly<{
    metres: number
    evidence: WalkingEvidence
  }>
  readonly retention: WalkingEvidence
  readonly massIdentity: string
}
interface CrateGeometry {
  readonly cavity: Readonly<{
    min: ExactVector
    max: ExactVector
    upwardOpen: true
  }>
  readonly dimensions: Dimensions
  readonly parts: readonly Readonly<SourceMeshPart>[]
  readonly bottomPart: Readonly<SourceMeshPart>
  readonly bottomPatch: SourcePatch
  readonly bounds: Readonly<{ min: ExactVector; max: ExactVector }>
}
export interface WalkingMountedCrate {
  readonly format: 'walking-mounted-crate/1'
  readonly source: WalkingRobotSource
  readonly request: WalkingMountedCrateRequest
  readonly geometry: CrateGeometry
  readonly base: WalkingRobotBody
  readonly tray: WalkingRobotPart
  readonly trayPatch: SourcePatch
  readonly placement: Readonly<{
    rotation: readonly [0, 0, 0, 1]
    translation: ExactVector
  }>
  readonly bounds: Readonly<{ min: ExactVector; max: ExactVector }>
  readonly railOuterZ: Dyadic
  readonly contact: Readonly<{
    planeY: Dyadic
    minX: Dyadic
    maxX: Dyadic
    minZ: Dyadic
    maxZ: Dyadic
    area: Dyadic
    partial: boolean
  }>
  readonly massIdentity: string
}

/** A payload can be consumed only when its provider confirms the original receipt. */
export interface WalkingMountedCrateOwner {
  read(
    source: WalkingRobotSource,
    product: WalkingMountedCrate
  ): WalkingMountedCrate | undefined
}
