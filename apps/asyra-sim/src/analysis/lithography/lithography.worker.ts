import { solveLithography } from './process'
self.onmessage = ({ data }) => {
  try {
    self.postMessage({ run: solveLithography(data.source, data.id) })
  } catch (error) {
    self.postMessage({
      error: error instanceof Error ? error.message : 'Optical solver failed'
    })
  }
}
