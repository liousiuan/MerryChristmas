import { THEMES } from '../core/themes'
import type { ThemeIndex } from '../core/themes'
import { element } from './dom'
import { icon } from './icons'
import type { Icon } from './icons'

function tool(action: string, label: string, glyph: Icon, toggle = false) {
  return `<button type="button" class="tool" data-action="${action}" aria-label="${label}" title="${label}"${toggle ? ' aria-pressed="false"' : ''}>${icon(glyph, 20)}</button>`
}

function action(id: string, text: string, glyph: Icon, key: string) {
  return `<button type="button" class="scene-action" data-action="${id}" title="${text}（${key}）">
    <span class="action-icon">${icon(glyph, 19)}</span><span>${text}</span>
  </button>`
}

export function mountShell(app: HTMLElement) {
  app.innerHTML = `
    <div class="viewport" id="viewport" data-theme="starry">
      <div class="art-fallback" aria-hidden="true"></div>
      <canvas id="scene" aria-label="可旋转的三维圣诞树场景"></canvas>
      <div class="edge-shade" aria-hidden="true"></div>
      <div class="view-frame" aria-hidden="true"></div>
      <header class="masthead chrome" aria-label="星愿">
        <div class="brand">
          <span class="brand-mark">${icon('star', 27)}</span>
          <div><strong>星愿</strong><span>Christmas Wonderland</span></div>
        </div>
        <nav class="tools" aria-label="场景选项">
          ${tool('music', '开启音乐', 'music', true)}
          ${tool('camera', '开启摄像头', 'camera', true)}
          ${tool('fullscreen', '全屏', 'fullscreen', true)}
          ${tool('immersion', '沉浸模式', 'immersion', true)}
          <span class="tool-rule" aria-hidden="true"></span>
          ${tool('settings', '个性化设置', 'setting')}
        </nav>
      </header>
      <div class="scene-title chrome">
        <div class="title-ornament" aria-hidden="true">${icon('star', 16)}<span></span></div>
        <h1 id="theme-name">星月夜</h1>
        <p id="theme-english" lang="en">Starry Christmas</p>
        <div class="scene-hint" id="scene-hint">${icon('mouse', 15)}<span>拖动旋转 · 滚轮缩放</span></div>
        <p class="tour-tip" id="tour-tip" hidden>点击树上的照片，翻开冬日回忆。</p>
      </div>
      <footer class="dock chrome">
        <nav class="theme-picker" aria-label="艺术主题">
          ${THEMES.map((theme, i) => `<button type="button" class="theme-button" data-theme-choice="${i}" style="--theme-dot:${theme.dot}" aria-pressed="${i === 2}" title="${theme.name}（${i + 1}）"><i aria-hidden="true"></i><span>${theme.name}</span></button>`).join('')}
        </nav>
        <nav class="scene-actions" aria-label="互动体验">
          ${action('scatter', '散开', 'scatter', 'Space')}
          ${action('album', '相册', 'album', 'A')}
          ${action('wish', '许愿', 'wish', 'W')}
          ${action('heart', '爱心', 'heart', 'H')}
        </nav>
        <button type="button" class="help-link" data-action="help">${icon('help', 20)}<span>操作指南</span></button>
      </footer>
      <button type="button" class="restore tool" data-action="immersion" title="退出沉浸模式（Esc）" aria-label="退出沉浸模式">${icon('immersion', 20)}</button>
      <div id="camera-panel" class="camera-panel" hidden>
        <video id="video" muted playsinline aria-label="本地摄像头预览"></video>
        <canvas id="skeleton" width="240" height="180"></canvas>
        <span id="gesture-readout">等待手部入镜</span>
      </div>
      <div class="gesture-hud" id="gesture-hud" hidden><i aria-hidden="true"></i><span>等待手部入镜</span></div>
      <div class="gesture-pointer" id="gesture-pointer" aria-hidden="true" hidden></div>
      <div id="heart-note" class="heart-note" hidden aria-live="polite"></div>
      <div id="toast" class="toast" role="status" aria-live="polite"></div>
      <dialog id="panel" class="modal" aria-labelledby="panel-title">
        <div id="panel-content"></div>
        <div class="gesture-hud panel-gesture-hud" id="panel-gesture-hud" hidden><i aria-hidden="true"></i><span></span></div>
        <div class="dialog-status" id="dialog-status" role="status" aria-live="polite"></div>
      </dialog>
      <input id="photo-files" type="file" accept="image/*" hidden>
      <input id="config-file" type="file" accept=".json,application/json" hidden>
      <input id="gift-file" type="file" hidden>
      <input id="music-file" type="file" accept="audio/*" hidden>
    </div>`
  const touch = matchMedia('(pointer: coarse)').matches
  if (touch) element(app, '#scene-hint').innerHTML = `${icon('mouse', 15)}<span>拖动旋转 · 双指缩放</span>`
  return {
    view: element<HTMLElement>(app, '#viewport'),
    canvas: element<HTMLCanvasElement>(app, '#scene'),
    dialog: element<HTMLDialogElement>(app, '#panel'),
    content: element<HTMLElement>(app, '#panel-content'),
    video: element<HTMLVideoElement>(app, '#video'),
    debug: element<HTMLCanvasElement>(app, '#skeleton'),
    gesture: element<HTMLElement>(app, '#gesture-readout'),
    preview: element<HTMLElement>(app, '#camera-panel'),
  }
}

export function revealTheme(view: HTMLElement, index: ThemeIndex) {
  const theme = THEMES[index]
  view.dataset.theme = theme.id
  view.style.setProperty('--accent', theme.color)
  const chinese = element(view, '#theme-name'), english = element(view, '#theme-english')
  chinese.textContent = theme.name
  english.textContent = theme.english
  view.querySelectorAll<HTMLButtonElement>('[data-theme-choice]').forEach((item) => {
    item.setAttribute('aria-pressed', String(Number(item.dataset.themeChoice) === index))
  })
}

export class Panels {
  kind = ''
  private title = 0
  private before?: HTMLElement

  constructor(readonly dialog: HTMLDialogElement, readonly root: HTMLElement, private requestClose: () => void) {
    dialog.addEventListener('cancel', event => { event.preventDefault(); this.requestClose() })
    dialog.addEventListener('click', event => {
      if (event.target === this.dialog && !['gift', 'wish'].includes(this.kind)) this.requestClose()
    })
  }

  show(kind: string, markup: string, focus?: string) {
    const oldAction = (document.activeElement as HTMLElement | null)?.dataset.panelAction
    const newPanel = this.kind !== kind
    this.kind = kind
    this.dialog.dataset.panel = kind
    this.root.innerHTML = markup
    this.title++
    this.dialog.dataset.revision = String(this.title)
    if (!this.dialog.open) {
      this.before = document.activeElement instanceof HTMLElement ? document.activeElement : undefined
      this.dialog.showModal()
    }
    if (focus) this.root.querySelector<HTMLElement>(focus)?.focus({ preventScroll: true })
    else if (!newPanel && oldAction) {
      [...this.root.querySelectorAll<HTMLElement>('[data-panel-action]')].find(el => el.dataset.panelAction === oldAction)?.focus({ preventScroll: true })
    } else if (newPanel) {
      this.root.querySelector<HTMLElement>('h2')?.focus({ preventScroll: true })
    }
  }

  close() {
    this.kind = ''
    if (!this.dialog.open) return
    this.dialog.close()
    this.root.replaceChildren()
    this.before?.focus({ preventScroll: true })
    this.before = undefined
  }
}

export const closeButton = `<button type="button" class="modal-close tool" data-panel-action="close" aria-label="关闭" title="关闭（Esc）">${icon('close', 20)}</button>`
