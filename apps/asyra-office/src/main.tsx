import { useState } from 'react'
import { createRoot } from 'react-dom/client'
import { AssetPreview } from './preview/AssetPreview'
import {
  REVIEW_ASSETS,
  type ReviewAsset
} from './preview/vegetation-controller'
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

if (review === 'wall') {
  content = <AssetPreview />
} else if (review && Object.hasOwn(REVIEW_ASSETS, review)) {
  content = <AssetPreview asset={review as ReviewAsset} />
} else {
  content = <Office feed={registerOperations()} />
}

createRoot(host).render(content)
