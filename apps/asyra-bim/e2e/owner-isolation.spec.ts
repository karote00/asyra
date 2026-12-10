import { resolve } from 'node:path'
import { test, expect as baseExpect } from '@playwright/test'
import type { Member, MemberPropertyField } from '../src/domain/member.js'
import { createColumn } from './member-input.js'

const expect = baseExpect.configure({ timeout: 0 })

test.describe.configure({ timeout: 0 })

test('every semantic edit touches only its property owner and dependent projections', async ({
  page
}) => {
  await page.goto('/')
  await expect(page.locator('#status')).toContainText('Ready')
  await createColumn(page)
  await createColumn(page)
  const results = await page.evaluate(
    async (coreUrl) => {
      const { getPropertyComponentAccessor } = await import(
        /* @vite-ignore */ coreUrl
      )
      const r = window.modelStudio
      const [id, initial] = [...r.model.rows][0]
      const [siblingId, sibling] = [...r.model.rows][1]
      const fields: MemberPropertyField[] = [
        'position',
        'rotation',
        'scale',
        'geometry',
        'fill',
        'role'
      ]
      const targets = r.core.readElementPropertyTargets(
        r.core
          .getComponentPropertyRelations('model-member')
          .map(({ propertyName }) => ({
            elementId: id,
            propertyName,
            path: []
          }))
      )
      const counters = targets.map(({ propertyId }) => {
        const component =
          getPropertyComponentAccessor().getPropertyById(propertyId)

        if (!component) {
          throw new Error('Missing property owner')
        }

        const save = component.save.bind(component)
        const value = component.getValue.bind(component)
        const count = {
          keys: Object.keys(value()),
          snapshots: 0,
          projections: 0
        }

        component.save = () => {
          count.snapshots++

          return save()
        }

        component.getValue = () => {
          count.projections++

          return value()
        }

        return {
          count,

          release: () => {
            component.save = save
            component.getValue = value
          }
        }
      })

      r.actions.selectMany([id])
      const uiReads = Object.fromEntries(
        fields.map((key) => [key, 0])
      ) as Record<MemberPropertyField, number>
      const releases = fields.map((key) =>
        r.ui.observeField(
          `owner-probe.${key}`,
          new Set([key]),
          (member) => {
            uiReads[key]++

            return JSON.stringify(member[key])
          },
          () => undefined
        )
      )
      const { render } = r.core.getPresetDependencies()
      const update = render.updateElement.bind(render)
      let rendered: { key: string; argumentCount: number }[] = []

      render.updateElement = (...args) => {
        if (args[0] === id) {
          rendered.push({ key: args[1], argumentCount: args.length })
        }

        return update(...args)
      }

      const values: Record<MemberPropertyField, unknown> = {
        position: [initial.member.position[0] + 1, 2, 3],
        rotation: [0, Math.sin(0.1), 0, Math.cos(0.1)],
        scale: [1.5, 0.75, 1.2],
        geometry: {
          ...initial.member.geometry,
          height:
            ('height' in initial.member.geometry
              ? initial.member.geometry.height
              : 0) + 0.5
        },
        fill: { ...initial.member.fill, color: '#123456' },
        role: 'reviewed-column'
      }
      const result = []
      const invalidValues: Record<MemberPropertyField, unknown> = {
        position: [Infinity, 0, 0],
        rotation: [0, 0, 0, 0],
        scale: Array(3).fill(0),
        geometry: { kind: 'invalid' },
        fill: { kind: 'solid', color: '#123456', opacity: -1 },
        role: ''
      }

      try {
        for (const key of fields) {
          r.actions.beginEdit()
          counters.forEach(({ count }) => {
            count.snapshots = 0
            count.projections = 0
          })
          fields.forEach((field) => {
            uiReads[field] = 0
          })
          rendered = []
          const shape = r.model.rows.get(id)?.shape
          const builds = r.model.preparation.builds
          const reads = r.model.reads

          r.actions.edit(id, { [key]: values[key] } as Partial<Member>)
          const changed = r.model.rows.get(id)?.member
          const measured = {
            key,
            owners: counters.map(({ count }) => ({ ...count })),
            uiReads: { ...uiReads },
            rendered: [...rendered],
            reads: r.model.reads - reads,
            builds: r.model.preparation.builds - builds,
            sameShape: shape === r.model.rows.get(id)?.shape,
            stableSibling: sibling === r.model.rows.get(siblingId)
          }

          r.actions.edit(id, { [key]: values[key] } as Partial<Member>)
          const repeated = {
            owners: counters.map(({ count }) => ({ ...count })),
            uiReads: { ...uiReads },
            rendered: [...rendered],
            reads: r.model.reads - reads,
            builds: r.model.preparation.builds - builds
          }

          let rejected = false

          try {
            r.actions.editMany([
              { id: siblingId, values: { position: [3, 4, 5] } },
              { id, values: { [key]: invalidValues[key] } as Partial<Member> }
            ])
          } catch {
            rejected = true
          }

          const unchangedOnRejection =
            r.model.rows.get(id)?.member === changed &&
            r.model.rows.get(siblingId) === sibling

          r.actions.endEdit()
          await r.actions.undo()
          const undone = r.model.rows.get(id)?.member

          await r.actions.redo()
          const redone = r.model.rows.get(id)?.member

          await r.actions.undo()
          result.push({
            ...measured,
            initial: initial.member,
            changed,
            undone,
            redone,
            repeated,
            rejected,
            unchangedOnRejection
          })
        }

        return result
      } finally {
        r.actions.endEdit()
        counters.forEach(({ release }) => release())
        releases.forEach((release) => release())
        render.updateElement = update
      }
    },
    '/@fs' + resolve('../../packages/core/dist/index.js')
  )

  for (const result of results) {
    const touched = result.owners.filter(
      ({ snapshots, projections }) => snapshots || projections
    )

    expect
      .soft(
        touched.map(({ keys }) => keys),
        result.key
      )
      .toEqual([[result.key]])
    expect.soft(result.owners, result.key).toHaveLength(6)
    expect
      .soft(result.uiReads)
      .toEqual(
        Object.fromEntries(
          results.map(({ key }) => [key, key === result.key ? 1 : 0])
        )
      )
    expect
      .soft(result.rendered)
      .toEqual([{ key: result.key, argumentCount: 4 }])
    expect.soft(result.reads).toBe(1)
    expect.soft(result.stableSibling).toBe(true)
    expect.soft(result.repeated).toEqual({
      // Dedupe reads the one authored owner; it must not reproject or write it.
      owners: result.owners.map((owner) => ({
        ...owner,
        snapshots: owner.snapshots + (owner.keys.includes(result.key) ? 1 : 0)
      })),
      uiReads: result.uiReads,
      rendered: result.rendered,
      reads: result.reads,
      builds: result.builds
    })
    expect.soft(result.rejected && result.unchangedOnRejection).toBe(true)
    if (result.key !== 'geometry') {
      expect.soft(result.builds).toBe(0)
      expect.soft(result.sameShape).toBe(true)
    }

    expect
      .soft(result.changed?.[result.key])
      .not.toEqual(result.initial[result.key])
    expect.soft(result.undone).toEqual(result.initial)
    expect.soft(result.redone).toEqual(result.changed)
  }
})

test('resize and mixed edits isolate affected owners while metadata and navigation touch none', async ({
  page
}) => {
  await page.goto('/')
  await expect(page.locator('#status')).toContainText('Ready')
  await createColumn(page)
  const results = await page.evaluate(
    async (coreUrl) => {
      const { getPropertyComponentAccessor } = await import(
        /* @vite-ignore */ coreUrl
      )
      const r = window.modelStudio
      const [id, row] = [...r.model.rows][0]
      const ownerCounts = r.core
        .readElementPropertyTargets(
          r.core
            .getComponentPropertyRelations('model-member')
            .map(({ propertyName }) => ({
              elementId: id,
              propertyName,
              path: []
            }))
        )
        .map(({ propertyId }) => {
          const owner =
            getPropertyComponentAccessor().getPropertyById(propertyId)

          if (!owner) {
            throw new Error('Missing property owner')
          }

          const save = owner.save.bind(owner),
            value = owner.getValue.bind(owner)
          const count = {
            keys: Object.keys(value()),
            snapshots: 0,
            projections: 0
          }

          owner.save = () => {
            count.snapshots++

            return save()
          }

          owner.getValue = () => {
            count.projections++

            return value()
          }

          return {
            count,

            release: () => {
              owner.save = save
              owner.getValue = value
            }
          }
        })
      const cases = [
        {
          name: 'resize',
          keys: ['position', 'scale'],
          values: {
            position: [2, 3, 4],
            scale: [2, 3, 0.5]
          }
        },
        {
          name: 'mixed',
          keys: ['geometry', 'fill', 'role'],
          values: {
            geometry: {
              ...row.member.geometry,
              height:
                ('height' in row.member.geometry
                  ? row.member.geometry.height
                  : 0) + 1
            },
            fill: { ...row.member.fill, color: '#fedcba' },
            role: 'changed-role'
          }
        },
        { name: 'metadata', keys: [], values: {} },
        { name: 'navigation', keys: [], values: {} }
      ]
      const results = []

      try {
        for (const sample of cases) {
          r.actions.beginEdit()
          ownerCounts.forEach(({ count }) => {
            count.snapshots = 0
            count.projections = 0
          })
          if (sample.name === 'metadata') {
            r.actions.metadata(id, {
              name: 'Renamed member',
              visible: false,
              lock: true
            })
          } else if (sample.name === 'navigation') {
            r.actions.selectMany([])
            r.actions.selectMany([id])
            r.actions.hover(id)
            r.actions.orbit(0.05, 0.02)
          } else {
            r.actions.edit(id, sample.values as Partial<Member>)
          }

          const changed = r.model.rows.get(id)?.member
          const counts = ownerCounts.map(({ count }) => ({ ...count }))

          r.actions.endEdit()
          if (sample.name !== 'navigation') {
            await r.actions.undo()
          }

          const undone = r.model.rows.get(id)?.member

          results.push({
            name: sample.name,
            keys: sample.keys,
            counts,
            changed,
            undone,
            initial: row.member
          })
        }

        return results
      } finally {
        r.actions.endEdit()
        ownerCounts.forEach(({ release }) => release())
      }
    },
    '/@fs' + resolve('../../packages/core/dist/index.js')
  )

  for (const result of results) {
    expect(
      result.counts
        .filter(({ snapshots, projections }) => snapshots || projections)
        .flatMap(({ keys }) => keys)
        .sort(),
      result.name
    ).toEqual(result.keys.sort())
    expect(result.undone).toEqual(result.initial)
    for (const key of result.keys) {
      expect(result.changed?.[key as MemberPropertyField]).not.toEqual(
        result.initial[key as MemberPropertyField]
      )
    }
  }
})
