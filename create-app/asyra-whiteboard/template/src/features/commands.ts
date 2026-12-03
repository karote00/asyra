import { defineFeature } from '@asyra/core'
import { BOARD_FEATURE } from '../domain/model'
import type { BoardCommands } from '../common-apis/board'

export const registerBoardFeatures = (api: BoardCommands) =>
  defineFeature<BoardCommands>(BOARD_FEATURE, undefined, {
    api,
    priority: 10,
    exclusive: true
  })
