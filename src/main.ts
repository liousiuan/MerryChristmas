import { Application } from './core/application'
import { loadPersonal } from './storage/local'
import { defaults, normalize } from './storage/config'
import './ui/styles.css'

const root = document.querySelector<HTMLElement>('#app')!
const mode = document.querySelector<HTMLMetaElement>('meta[name="christmas-studio"]')?.content as 'live' | 'preview' | undefined

async function start() {
  const personal = mode
    ? normalize(await fetch(mode === 'preview' ? '/api/preview/config' : '/api/public/config', { cache: 'no-store' })
      .then(response => {
        if (!response.ok) throw new Error(response.status === 401 ? '请先验证访问权限，再打开星愿。' : '暂时无法载入星愿，请稍后重新打开。')
        return response.json()
      }))
    : await loadPersonal().catch(defaults)
  const app = new Application(root, personal, mode)
  window.addEventListener('pagehide', (event) => { if (!event.persisted) app.dispose() })
  if (import.meta.hot) import.meta.hot.dispose(() => app.dispose())
}

await start().catch(reason => {
  const status = document.createElement('p')
  status.className = 'startup-error'
  status.setAttribute('role', 'alert')
  status.textContent = reason instanceof Error ? reason.message : '无法启动星愿。'
  root.replaceChildren(status)
})
