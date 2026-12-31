export const blogEntry = '/blog/Asyra'
export const blogFeed = '/blog/rss.xml'

// Only articles have canonical routes. The standalone demo stays out of discovery.
export const blogArticles = [
  {
    route: blogEntry,
    title: 'Asyra',
    description:
      'Why rebuild the same feature for every app? Asa Tsai explores how Asyra enables people to build features independently, share them across products, and combine them into different applications.',
    artwork: 'foundation',
    source: 'brand/asyra-foundation-green-v1.png',
    alt: 'Connected green modules support an illustrated house.',
    playground: false
  },
  {
    route: '/blog/How-Much-Asyra',
    playground: true,
    pixi: true,
    title: 'How much Asyra do you need?',
    artwork: 'toolbox',
    alt: 'A hand picks a gear from a fitted toolbox.'
  },
  {
    route: '/blog/Q031',
    playground: true,
    title: 'Who gets the drag?',
    artwork: 'letterpress',
    alt: 'Tweezers lift one letter from rows of movable type.'
  },
  {
    route: '/blog/Move-in-Parallel',
    playground: true,
    title:
      'Why should I wait for you to finish your feature before I can start mine?',
    artwork: 'bridge',
    alt: 'Two crews build a bridge from opposite sides of a river gorge.'
  },
  {
    route: '/blog/Input-Bindings',
    playground: true,
    title: 'Can I change Undo halfway through an edit?',
    artwork: 'ginkgo',
    alt: 'A hand uses a brush to finish a pencil drawing of a ginkgo leaf.'
  }
]

export const blogPreviewSize = { width: 1200, height: 630 }
