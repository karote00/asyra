import { expect, it } from 'vitest'
import { landmarkGroups } from '../hierarchy.js'
import { defaultMember } from '../../domain/member.js'

it('authors nested tower tiers and local facade levels without inferring storey numbers', () => {
  const members = [
    {
      ...defaultMember,
      name: 'Tier 3 - envelope - edge 2 level 4 transom 1',
      role: 'transom'
    },
    { ...defaultMember, name: 'Podium - pier 2', role: 'column' },
    { ...defaultMember, name: 'Spire - gallery ring 2', role: 'spire-gallery' }
  ]

  expect(landmarkGroups(members, 'taipei')).toEqual([
    [
      'Taipei 101',
      'Tower tiers',
      'Tier 3',
      'Level 4 within section',
      'transom'
    ],
    ['Taipei 101', 'Podium', 'column'],
    ['Taipei 101', 'Crown and spire', 'Spire', 'spire-gallery']
  ])
})

it('organizes bridge members by structural assembly', () => {
  const members = ['tower-leg', 'deck', 'bearing', 'stay'].map((role) => ({
    ...defaultMember,
    role
  }))

  expect(landmarkGroups(members, 'bridge').map((path) => path[1])).toEqual([
    'Main tower',
    'Bridge deck',
    'Piers and foundations',
    'Stay cables'
  ])
})
