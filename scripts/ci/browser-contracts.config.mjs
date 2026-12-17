import {
  browserTests,
  discoveryRunners,
  discoveryRunner
} from './browser-inputs.mjs'

export default {
  test: {
    include: [...browserTests].filter(
      (file) => discoveryRunner(file) === discoveryRunners.vitest
    ),
    environment: 'node',
    reporters: [['json', { stdout: true }]],
    fileParallelism: false,
    testTimeout: 0,
    hookTimeout: 0
  }
}
