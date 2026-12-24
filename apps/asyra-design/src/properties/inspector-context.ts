import { createContext } from 'react'
import type { InspectorItemSource, InspectorRowId } from './inspector-contract'

export const InspectorTemplates = createContext<
  Readonly<Record<InspectorRowId, InspectorItemSource>> | undefined
>(undefined)
