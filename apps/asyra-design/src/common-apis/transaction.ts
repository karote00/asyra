/**
 * Transaction APIs - for data modifications
 * Used in: create-element, selection, and many future features
 */

import {
  type FactoryMutationDeliverySequence,
  type HistoryGroupHandle
} from '@asyra/factory'
import {
  startTransaction,
  endTransaction,
  rollbackTransaction,
  updateTransaction
} from '@asyra/reactive-events'
import core from '../contexts'

const configureSharedDeliverySequence = (
  sequence: FactoryMutationDeliverySequence
): void => {
  core.configureSharedDeliverySequence(sequence)
}

export const transactionApis = {
  startTransaction,
  endTransaction,
  rollbackTransaction,

  runTransaction: <T>(
    callback: () => T,
    options?: Parameters<typeof core.runTransaction>[1]
  ) => core.runTransaction(callback, options),

  updateTransaction,
  configureSharedDeliverySequence,

  isTransactionBoundaryIdle: () => core.isTransactionBoundaryIdle(),

  startHistoryGroup: (...args: Parameters<typeof core.startHistoryGroup>) =>
    core.startHistoryGroup(...args),

  updateHistoryGroup: <T>(handle: HistoryGroupHandle, mutate: () => T): T =>
    core.updateHistoryGroup(handle, mutate),

  endHistoryGroup: (...args: Parameters<typeof core.endHistoryGroup>) =>
    core.endHistoryGroup(...args),

  subscribeToTransactionStatus: (
    ...args: Parameters<typeof core.subscribeToTransactionStatus>
  ) => core.subscribeToTransactionStatus(...args)
}
