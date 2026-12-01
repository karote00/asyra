import { PropertyTypes as FrameworkProperties } from '@asyra/utils'
import { isPlainRecord } from '../domain/records'
import {
  opticalId,
  headIds,
  sectionId,
  ComponentTypes,
  PropertyFields,
  PropertyNames,
  PropertyTypes
} from '../constants'
import {
  validOpticalRecipe,
  validSettings,
  validEmitter
} from '../analysis/lithography/model'
import {
  validOpticalRun,
  type OpticalRun
} from '../analysis/lithography/process'
import {
  transferOpening,
  validTransfer
} from '../analysis/lithography/transfer'

type Records = Readonly<Record<string, unknown>>

export function inspectOpticalEvidence(elements: Records, props: Records) {
  const root = elements[opticalId],
    runs = new Map<string, OpticalRun>()
  const members = new Set<string>()
  const opticalTypes = new Set<string>([
    ComponentTypes.OPTICAL,
    ComponentTypes.OPTICAL_HEAD,
    ComponentTypes.OPTICAL_RESULT
  ])
  const incompatible = new Set<string>([
    ComponentTypes.BODY,
    ComponentTypes.CANDIDATE,
    ComponentTypes.EXPERIMENT,
    ComponentTypes.ETCHING
  ])

  const property = (el: Records, name: string, type: string) => {
    const id = isPlainRecord(el.props) && el.props[name]
    const value = typeof id === 'string' && props[id]

    if (!isPlainRecord(value) || value.type !== type) {
      throw Error('Invalid optical property reference')
    }

    return value
  }

  for (const [id, el] of Object.entries(elements)) {
    if (!isPlainRecord(el)) {
      continue
    }

    if (root && incompatible.has(String(el.type))) {
      throw Error('Mixed optical and incompatible process project')
    }

    if (!opticalTypes.has(String(el.type))) {
      continue
    }

    if (
      !root ||
      id !== el.id ||
      (id !== opticalId && el.parentId !== opticalId)
    ) {
      throw Error('Invalid optical element membership')
    }

    if (id === opticalId) {
      continue
    }

    members.add(id)
    if (headIds.some((head) => head === id)) {
      if (el.type !== ComponentTypes.OPTICAL_HEAD) {
        throw Error('Invalid projection head type')
      }
    } else {
      const value = property(
        el,
        PropertyNames.OPTICAL_RESULT,
        PropertyTypes.OPTICAL_RESULT
      )[PropertyFields.OPTICAL_RESULT]

      if (
        el.type !== ComponentTypes.OPTICAL_RESULT ||
        !validOpticalRun(value) ||
        value.id !== id
      ) {
        throw Error('Invalid saved lithography result')
      }

      runs.set(id, value)
    }
  }

  if (root !== undefined) {
    if (
      !isPlainRecord(root) ||
      root.type !== ComponentTypes.OPTICAL ||
      root.id !== opticalId ||
      Object.hasOwn(elements, sectionId) ||
      !Array.isArray(root.children) ||
      root.children.length !== members.size ||
      new Set(root.children).size !== members.size ||
      !root.children.every((k) => members.has(k))
    ) {
      throw Error('Invalid optical project membership')
    }

    const settings = property(
      root,
      PropertyNames.OPTICAL,
      PropertyTypes.OPTICAL
    )[PropertyFields.OPTICAL]
    const heads = headIds.map((id) => {
      const el = elements[id]

      if (!isPlainRecord(el)) {
        throw Error('Missing projection head')
      }

      const pos = property(
        el,
        FrameworkProperties.POSITION,
        FrameworkProperties.POSITION
      )
      const emitter = property(
        el,
        PropertyNames.OPTICAL_HEAD,
        PropertyTypes.OPTICAL_HEAD
      )[PropertyFields.OPTICAL_HEAD]

      if (
        !validEmitter(emitter) ||
        typeof pos.y !== 'number' ||
        typeof pos.rotation !== 'number'
      ) {
        throw Error('Invalid optical head settings')
      }

      return {
        x: pos.x,
        height: -pos.y,
        angle: -pos.rotation,
        irradiance: emitter.irradiance
      }
    })

    if (
      !validSettings(settings) ||
      !validOpticalRecipe({ ...settings, heads })
    ) {
      throw Error('Invalid saved illumination or source track')
    }
  }

  const verifyOrigin = (recipe: unknown) => {
    if (!isPlainRecord(recipe) || !Object.hasOwn(recipe, 'opticalTransfer')) {
      return
    }

    const source = recipe.opticalTransfer

    if (!validTransfer(source)) {
      throw Error('Invalid optical transfer')
    }

    const origin = runs.get(source.runId)

    if (!origin) {
      throw Error('Missing source lithography run')
    }

    const transfer = transferOpening(origin)

    if (transfer.left !== source.left || transfer.right !== source.right) {
      throw Error('Wafer mask differs from developed opening')
    }
  }

  for (const p of Object.values(props)) {
    if (!isPlainRecord(p)) {
      continue
    }

    if (p.type === PropertyTypes.WAFER) {
      verifyOrigin(p[PropertyFields.WAFER])
    }

    if (p.type === PropertyTypes.WAFER_RESULT) {
      const value = p[PropertyFields.WAFER_RESULT]

      if (isPlainRecord(value)) {
        verifyOrigin(value.source)
      }
    }
  }

  return runs.size
}
