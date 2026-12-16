import { build } from 'vite'
import { createProductionBundles } from './bundle-cache.mjs'

export const productionBundle = createProductionBundles(build)
