import { solveWafer } from './process'
self.onmessage = ({ data }) => {
  try {
    self.postMessage({ run: solveWafer(data.source, data.id) })
  } catch (reason) {
    self.postMessage({
      error: reason instanceof Error ? reason.message : 'Wafer process failed'
    })
  }
}
