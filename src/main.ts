import { Application } from './core/application'
import { loadPersonal } from './storage/local'
import { defaults } from './storage/config'
import './ui/styles.css'

const root = document.querySelector<HTMLElement>('#app')!
const personal = await loadPersonal().catch(defaults)
const app = new Application(root, personal)
window.addEventListener('pagehide', (event) => { if (!event.persisted) app.dispose() })
if (import.meta.hot) import.meta.hot.dispose(() => app.dispose())
