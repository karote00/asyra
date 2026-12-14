import type { observeOwnerChanges } from './fixtures/owner-changes.js'
import { test, expect as baseExpect } from './render-test.js'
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
  const results = await page.evaluate(async (fixtureUrl) => {
    const { observeOwnerChanges: observe } = (await import(
      /* @vite-ignore */ fixtureUrl
    )) as { observeOwnerChanges: typeof observeOwnerChanges }
    const r = window.modelStudio
    const [id, initialRow] = [...r.model.rows][0]
    const initial = { member: { ...initialRow.member } }
    const [siblingId, sibling] = [...r.model.rows][1]
    const fields: MemberPropertyField[] = [
      'position',
      'rotation',
      'scale',
      'geometry',
      'fill',
      'role'
    ]
    const owners = observe(id)

    r.actions.selectMany([id])
    const uiReads = Object.fromEntries(fields.map((key) => [key, 0])) as Record<
      MemberPropertyField,
      number
    >
    const uiKeys: Record<MemberPropertyField, string> = {
      position: 'model.inspector.position-0',
      rotation: 'model.inspector.rotation-1',
      scale: 'model.inspector-extents',
      geometry: 'model.inspector-geometry',
      fill: 'model.inspector.fill-color',
      role: 'model.inspector.role'
    }
    const releases = fields.map((key) =>
      r.core.onUIPropertyChange(uiKeys[key], () => uiReads[key]++)
    )
    const { render } = r.core.getPresetDependencies()
    const update = render.updateElement.bind(render)
    let rendered: { key: string; argumentCount: number }[] = []

    const batch = render.updateElementFields.bind(render)

    render.updateElementFields = (...args) => {
      const accepted = batch(...args)

      if (accepted && args[0] === id) {
        for (const { key } of args[1]) {
          rendered.push({ key, argumentCount: args.length })
        }
      }

      return accepted
    }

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
        owners.reset()
        fields.forEach((field) => {
          uiReads[field] = 0
        })
        rendered = []
        const shape = r.model.rows.get(id)?.shape
        const builds = r.model.preparation.builds
        const renderUpdates = window.renderCounters.elementUpdates

        r.actions.edit(id, { [key]: values[key] } as Partial<Member>)
        const changed = { ...r.model.rows.get(id)?.member }
        const measured = {
          key,
          owners: owners.counts(),
          uiReads: { ...uiReads },
          rendered: [...rendered],
          renderUpdates: window.renderCounters.elementUpdates - renderUpdates,
          builds: r.model.preparation.builds - builds,
          sameShape: shape === r.model.rows.get(id)?.shape,
          stableSibling: sibling === r.model.rows.get(siblingId)
        }

        r.actions.edit(id, { [key]: values[key] } as Partial<Member>)
        const repeated = {
          owners: owners.counts(),
          uiReads: { ...uiReads },
          rendered: [...rendered],
          renderUpdates: window.renderCounters.elementUpdates - renderUpdates,
          builds: r.model.preparation.builds - builds
        }

        const siblingBefore = JSON.stringify(
          r.model.rows.get(siblingId)?.member
        )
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
          JSON.stringify(r.model.rows.get(id)?.member) ===
            JSON.stringify(changed) &&
          JSON.stringify(r.model.rows.get(siblingId)?.member) ===
            siblingBefore &&
          r.model.rows.get(siblingId) === sibling

        r.actions.endEdit()
        await r.actions.undo()
        const undone = { ...r.model.rows.get(id)?.member }

        await r.actions.redo()
        const redone = { ...r.model.rows.get(id)?.member }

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
      owners.dispose()
      releases.forEach((release) => release())
      render.updateElementFields = batch
      render.updateElement = update
    }
  }, '/e2e/fixtures/owner-changes.ts')

  for (const result of results) {
    const fields = result.key === 'position' ? ['x', 'y', 'z'] : [result.key]

    for (const owner of result.owners) {
      expect.soft(owner, result.key).toMatchObject({
        snapshots: 0,
        projections: 0,
        writes: fields.filter((key) => owner.keys.includes(key)).length
      })
    }

    expect
      .soft(
        result.owners
          .filter((owner) => owner.writes)
          .flatMap((owner) => owner.keys)
      )
      .toEqual(fields)
    expect.soft(result.owners, result.key).toHaveLength(6)
    expect
      .soft(result.uiReads)
      .toEqual(
        Object.fromEntries(
          results.map(({ key }) => [key, key === result.key ? 1 : 0])
        )
      )
    expect.soft(result.rendered).toEqual(
      fields.map((key) => ({
        key,
        argumentCount: result.key === 'position' ? 3 : 4
      }))
    )
    expect.soft(result.renderUpdates).toBe(1)
    expect.soft(result.stableSibling).toBe(true)
    expect.soft(result.repeated).toEqual({
      owners: result.owners,
      uiReads: result.uiReads,
      rendered: result.rendered,
      renderUpdates: result.renderUpdates,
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
  const results = await page.evaluate(async (fixtureUrl) => {
    const { observeOwnerChanges: observe } = (await import(
      /* @vite-ignore */ fixtureUrl
    )) as { observeOwnerChanges: typeof observeOwnerChanges }
    const r = window.modelStudio
    const [id, row] = [...r.model.rows][0]
    const initial = { ...row.member }
    const owners = observe(id)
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
        owners.reset()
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

        const changed = { ...r.model.rows.get(id)?.member }
        const counts = owners.counts()

        r.actions.endEdit()
        if (sample.name !== 'navigation') {
          await r.actions.undo()
        }

        const undone = { ...r.model.rows.get(id)?.member }

        results.push({
          name: sample.name,
          keys: sample.keys,
          counts,
          changed,
          undone,
          initial
        })
      }

      return results
    } finally {
      r.actions.endEdit()
      owners.dispose()
    }
  }, '/e2e/fixtures/owner-changes.ts')

  for (const result of results) {
    const fields = result.keys.flatMap((key) =>
      key === 'position' ? ['x', 'y', 'z'] : [key]
    )

    for (const owner of result.counts) {
      expect(owner).toMatchObject({
        snapshots: 0,
        projections: 0,
        writes: fields.filter((key) => owner.keys.includes(key)).length
      })
    }

    expect(
      result.counts
        .filter(({ writes }) => writes)
        .flatMap(({ keys }) => keys)
        .sort(),
      result.name
    ).toEqual(fields.sort())
    expect(result.undone).toEqual(result.initial)
    for (const key of result.keys) {
      expect(result.changed?.[key as MemberPropertyField]).not.toEqual(
        result.initial[key as MemberPropertyField]
      )
    }
  }
})
