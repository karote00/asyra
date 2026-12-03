import { createElement, StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { Demo } from './examples/ReactComposition'

const root = createRoot(globalThis.document.body)

globalThis.closeDemo = () => root.unmount()
root.render(createElement(StrictMode, null, createElement(Demo)))
