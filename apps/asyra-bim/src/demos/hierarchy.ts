import type { Member } from '../domain/member.js'

/** Author organizational paths once when a demo is inserted, never on reload. */
export function landmarkGroups(
  members: readonly Member[],
  landmark: 'taipei' | 'bridge'
): readonly (readonly string[])[] {
  return members.map(({ name, role }) => {
    if (landmark === 'taipei') {
      const tier = name.match(/^Tier \d+/)?.[0]
      let section = 'Crown and spire'

      if (tier) {
        section = 'Tower tiers'
      } else if (/podium|mall|entrance|canopy/i.test(name)) {
        section = 'Podium'
      } else if (/lower tower|orientation/i.test(name)) {
        section = 'Lower tower'
      }

      const path = ['Taipei 101', section]

      if (tier) {
        path.push(tier)
      } else if (section === 'Crown and spire') {
        const part = name.split(' - ')[0]

        path.push(part)
      }

      const level = name.match(/\blevel (\d+)/)?.[1]

      if (level) {
        path.push(`Level ${level} within section`)
      }

      path.push(role)

      return path
    }

    let section = 'Bridge deck'

    if (/stay|socket|anchor/.test(role)) {
      section = 'Stay cables'
    } else if (/pylon|tower/.test(role) || /^P130/.test(name)) {
      section = 'Main tower'
    } else if (/pier|bearing|foundation/.test(role)) {
      section = 'Piers and foundations'
    }

    return ['Danjiang Bridge', section, role]
  })
}
