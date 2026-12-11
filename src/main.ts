import { Application } from './core/application'
import { loadPersonal } from './storage/local'
import { defaults, normalize, studioPagesUrl } from './storage/config'
import './ui/styles.css'

const root = document.querySelector<HTMLElement>('#app')!
const mode = document.querySelector<HTMLMetaElement>('meta[name="christmas-studio"]')?.content as 'live' | 'preview' | undefined
const unavailable = '暂时无法载入发布内容，请稍后刷新。'

function startupStatus(message: string, role: 'status' | 'alert') {
  const status = document.createElement('p')
  status.className = 'startup-error'
  status.setAttribute('role', role)
  status.textContent = message
  root.replaceChildren(status)
  return status
}

async function pagesPersonal() {
  const origin = new URL(studioPagesUrl)
  const local = origin.protocol === 'http:' && ['127.0.0.1', 'localhost'].includes(origin.hostname)
  if (origin.protocol !== 'https:' && !local) throw new Error('Studio 发布服务必须使用 HTTPS。')
  if (origin.username || origin.password || origin.pathname !== '/' || origin.search || origin.hash) {
    throw new Error('Studio 发布服务地址配置无效。')
  }
  startupStatus('正在读取发布内容…', 'status')
  const response = await fetch(new URL('/api/pages/config', origin), {
    cache: 'no-store', credentials: 'omit', redirect: 'error', signal: AbortSignal.timeout(25000),
  }).catch(() => { throw new Error(unavailable) })
  if (response.status === 401) {
    const status = startupStatus('此作品需要访问密码。', 'status')
    const link = document.createElement('a')
    link.href = new URL('/access', origin).href
    link.textContent = '验证密码并打开作品'
    status.append(' ', link)
    return
  }
  if (!response.ok) throw new Error(unavailable)
  const content = await response.json().catch(() => { throw new Error(unavailable) })
  const personal = normalize(content)
  if (!personal.studio?.release) throw new Error(unavailable)
  return personal
}

async function start() {
  const personal = mode
    ? normalize(await fetch(mode === 'preview' ? '/api/preview/config' : '/api/public/config', { cache: 'no-store' })
      .then(response => {
        if (!response.ok) throw new Error(response.status === 401 ? '请先验证访问权限，再打开星愿。' : '暂时无法载入星愿，请稍后重新打开。')
        return response.json()
      }))
    : studioPagesUrl ? await pagesPersonal() : await loadPersonal().catch(defaults)
  if (!personal) return
  const app = new Application(root, personal, mode || (studioPagesUrl ? 'live' : undefined))
  window.addEventListener('pagehide', (event) => { if (!event.persisted) app.dispose() })
  if (import.meta.hot) import.meta.hot.dispose(() => app.dispose())
}

await start().catch(reason => startupStatus(reason instanceof Error ? reason.message : '无法启动星愿。', 'alert'))
