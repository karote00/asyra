import { useState } from 'react'
import { createRoot } from 'react-dom/client'
import type { ReviewAsset } from './preview/vegetation-controller'
import { OfficeScene } from './ui/OfficeScene'
import { AttentionButton, Operations } from './ui/Operations'
import { registerOperations, type Feed } from './work/operations'
import './styles.css'
import './ui/office.css'

const host = document.getElementById('root')

if (!host) {
  throw new Error('Missing application root')
}

function Office({ feed }: { feed: Feed }) {
  const [open, setOpen] = useState(false)

  return (
    <>
      <OfficeScene
        attention={<AttentionButton feed={feed} open={() => setOpen(true)} />}
      />
      {open && <Operations feed={feed} close={() => setOpen(false)} />}
    </>
  )
}

const review = new URLSearchParams(location.search).get('review')
let content

if (review) {
  const [{ AssetPreview }, { REVIEW_ASSETS }] = await Promise.all([
    import('./preview/AssetPreview'),
    import('./preview/vegetation-controller')
  ])

  if (review === 'wall') {
    content = <AssetPreview />
  } else if (Object.hasOwn(REVIEW_ASSETS, review)) {
    content = <AssetPreview asset={review as ReviewAsset} />
  }
}

if (!content) {
  content = <Office feed={registerOperations()} />
}

createRoot(host).render(content)
