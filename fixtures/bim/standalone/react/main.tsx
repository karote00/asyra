import { useState } from 'react'
import { createRoot } from 'react-dom/client'
import {
  BimWorkspace,
  BimEditorProvider,
  useBimEditor,
  useBimValue
} from '@asyra/bim/react'
import { Icon } from './icons'
import { Inspector } from './inspector'
import { placePavilion } from './pavilion'
import './style.css'

function Toolbar() {
  const editor = useBimEditor()
  const tool = useBimValue('tool')

  return (
    <nav aria-label="Viewport tools">
      {(['select', 'orbit', 'pan'] as const).map((id) => (
        <button
          key={id}
          title={id}
          aria-label={id}
          aria-pressed={id === tool}
          onClick={() => editor?.setTool(id)}
        >
          <Icon name={id} />
        </button>
      ))}
      <i />
      <button
        title="Top view"
        aria-label="Top view"
        onClick={() => editor?.view('top')}
      >
        <Icon name="top" />
      </button>
      <button
        title="Frame model"
        aria-label="Frame model"
        onClick={() => editor?.fit()}
      >
        <Icon name="fit" />
      </button>
      <i />
      <button title="Undo" aria-label="Undo" onClick={() => editor?.undo()}>
        <Icon name="undo" />
      </button>
      <button title="Redo" aria-label="Redo" onClick={() => editor?.redo()}>
        <Icon name="redo" />
      </button>
    </nav>
  )
}

function Site() {
  const [full, setFull] = useState(false)
  const [dark, setDark] = useState(false)
  const [error, setError] = useState('')

  return (
    <main className={dark ? 'dark' : ''}>
      <header>
        <strong>
          <Icon name="logo" />
          Frame study
        </strong>
        <span>Courtyard pavilion</span>
        <button
          aria-pressed={dark}
          title="Dark theme"
          aria-label="Dark theme"
          onClick={() => setDark(!dark)}
        >
          <Icon name="moon" />
        </button>
        <button
          aria-pressed={full}
          title="Built-in editor"
          aria-label="Built-in editor"
          onClick={() => setFull(!full)}
        >
          <Icon name="full" />
        </button>
      </header>
      <div className="studio">
        <div className="viewport">
          <BimWorkspace
            hideUI={!full}
            theme={dark ? 'dark' : 'light'}
            style={{ height: '100%' }}
            onMount={placePavilion}
            onMountError={(e) => setError(String(e))}
          />
          {!full && <Toolbar />}
          {error && <p role="alert">{error}</p>}
        </div>
        {!full && <Inspector />}
      </div>
    </main>
  )
}

const site = document.getElementById('site')

if (!site) {
  throw new Error('Missing site container')
}

createRoot(site).render(
  <BimEditorProvider>
    <Site />
  </BimEditorProvider>
)
