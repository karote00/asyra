import { BatcherPipe, type Batch, type Shader } from 'pixi.js'
import { expect, it, vi } from 'vitest'
import {
  MeshMaterialBatcher,
  MeshMaterialBatchPipe
} from '../mesh-material-batch.js'

it('binds at group starts and shader changes, retaining same-program continuations', () => {
  const actions: string[] = []
  const execute = vi
    .spyOn(BatcherPipe.prototype, 'execute')
    .mockImplementation((batch) => {
      actions.push(batch.action)
    })
  const pipe = Object.create(
    MeshMaterialBatchPipe.prototype
  ) as MeshMaterialBatchPipe
  const batcher = Object.create(
    MeshMaterialBatcher.prototype
  ) as MeshMaterialBatcher
  const ordinary = {} as Shader
  const analytic = {} as Shader

  batcher.shader = ordinary

  const submit = (action: Batch['action'], shader: Shader) => {
    batcher.selectShader = () => {
      batcher.shader = shader
    }

    const batch = { batcher, action } as Batch

    pipe.execute(batch)
    expect(batch.action).toBe(action)
  }

  try {
    submit('startBatch', ordinary)
    submit('renderBatch', ordinary)
    submit('renderBatch', analytic)
    submit('renderBatch', analytic)
    submit('renderBatch', ordinary)
    submit('startBatch', ordinary)
    expect(actions).toEqual([
      'startBatch',
      'renderBatch',
      'startBatch',
      'renderBatch',
      'startBatch',
      'startBatch'
    ])
  } finally {
    execute.mockRestore()
  }
})
