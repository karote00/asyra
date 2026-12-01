import type { WaferRecipe, MaskOpening } from '../../analysis/wafer/process'

export const transferMask = {
  label: 'Transfer mask',
  surface: '#c4cfda',
  wall: '#91a3b5',
  highlight: '#e5edf3',
  edge: '#627489'
}
const photoresist = {
  label: 'Photoresist',
  surface: '#e5ad61',
  wall: '#c58d46',
  highlight: '#ffe1a3',
  edge: '#956d3e'
}

export function waferMaskMaterial(recipe: WaferRecipe) {
  return recipe.opticalTransfer ? transferMask : photoresist
}

export function openingSizeLabel({ w, h }: MaskOpening) {
  return Number(w.toFixed(2)) + ' × ' + Number(h.toFixed(2)) + ' µm'
}
