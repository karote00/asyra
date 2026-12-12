import { createRoot } from 'react-dom/client'
import './styles.css'
import { Operations } from './ui/Operations'
import { registerOperations } from './work/operations'

const host = document.getElementById('root')

if (!host) {
  throw new Error('Missing application root')
}

createRoot(host).render(<Operations feed={registerOperations()} />)
