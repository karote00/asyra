import {
  browserTests,
  discoveryRunners,
  discoveryRunner
} from './pull-request-policy.cjs'

export default {
  test: {
    include: [...browserTests].filter(
      (file) => discoveryRunner(file) === discoveryRunners.vitest
    ),
    environment: 'node',
    fileParallelism: false,
    testTimeout: 0,
    hookTimeout: 0
  }
}
