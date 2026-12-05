export { member, block, between } from './members.js'
export { taipei101 } from './taipei.js'
export { danjiangBridge } from './danjiang.js'

export const LandmarkSources = Object.freeze({
  taipei: {
    title: 'Taipei 101',
    url: 'https://ws.moi.gov.tw/001/Upload/OldFile_Abri_Gov/research/68/14479297661.pdf',
    known:
      'ABRI Figure 3.3c: RF 448 m, summit 508 m, standard floor spacing 4.2 m; eight 33.6 m modules from level 26 to 90.',
    estimated:
      'Exterior reconstruction: facade widths, grid, ornaments, podium and section contours are estimates. Sourced elevations are recorded separately. No interior or as-built geometry is asserted.'
  },
  bridge: {
    title: 'Danjiang Bridge',
    url: 'https://www.thb.gov.tw/FileResource.axd?path=html%2Fdoc%2F%E5%87%BA%E7%89%88%E5%93%81-%E5%8F%B0%E7%81%A3%E5%85%AC%E8%B7%AF%E5%B7%A5%E7%A8%8B%2F4711-12WEB.pdf',
    known:
      '920 m total; spans 75/75/450/175/75/70 m; tower EL -11.4 to +200 m; 27 and 20 stay pairs.',
    estimated:
      'Tower contour, road grade, section interpolation, anchor stations and street furniture are reconstructions. Engineering sources and geometric approximation bounds are recorded in landmark-sources.md.'
  }
})
