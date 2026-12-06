import { mountStudio } from './ui/studio.js'
import './ui/style.css'
const host = document.querySelector<HTMLElement>('#app')

if (!host) {
  throw new Error('Missing studio host')
}

mountStudio(host).catch((error) => {
  host.textContent = `Unable to start model: ${String(error)}`
})
