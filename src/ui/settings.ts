import { THEMES } from '../core/themes'
import type { ThemeId } from '../core/themes'
import { checkedImport, normalize, QUALITY, safeMedia } from '../storage/config'
import type { Gesture, GestureAction, Personal, Quality } from '../storage/config'
import { fileContents, photoContents } from '../storage/local'
import { html } from './dom'
import { closeButton, Panels } from './shell'

const gestures: Record<Gesture, string> = {
  open: '张开手掌', fist: '握拳', rock: '摇滚手势', point: '举起食指',
  pinch: '拇指食指捏合', thumb: '竖起拇指', heart: '双手比心',
}
const actions: Record<GestureAction, string> = {
  scatter: '散开粒子', gather: '聚合圣诞树', theme: '循环切换主题', album: '回忆相册',
  confirm: '选中或确认', wish: '许愿与确认', heart: '播放爱心', gift: '唤出礼盒', none: '关闭触发',
}
const giftTypes = { globe: '雪花水晶球', crystal: '冰晶', ring: '戒指', necklace: '项链', image: '自定义图片', video: '祝福视频', letter: '情书' }
const tabs = ['祝福与礼物', '场景', '音乐', '手势']

const options = (current: string, values: Record<string, string>) => Object.entries(values).map(([value, text]) =>
  `<option value="${html(value)}"${value === current ? ' selected' : ''}>${html(text)}</option>`).join('')
const textInput = (key: string, label: string, value: string, max = 160, type = 'text') =>
  `<label>${label}<input data-config="${key}" type="${type}" maxlength="${max}" value="${html(value)}"></label>`
const textarea = (key: string, label: string, value: string, max = 600) =>
  `<label>${label}<textarea data-config="${key}" maxlength="${max}" rows="3">${html(value)}</textarea></label>`
const select = (key: string, label: string, current: string, values: Record<string, string>) =>
  `<label>${label}<select data-config="${key}">${options(current, values)}</select></label>`
const check = (key: string, label: string, current: boolean) =>
  `<label class="toggle-label"><span>${label}</span><input type="checkbox" data-config="${key}"${current ? ' checked' : ''}></label>`
const range = (key: string, label: string, current: number, min: number, max: number, step: number) =>
  `<label class="range-label"><span>${label}<output>${html(current)}</output></span><input type="range" data-config="${key}" min="${min}" max="${max}" step="${step}" value="${current}"></label>`
const button = (action: string, text: string, cls = 'text-button') =>
  `<button type="button" class="${cls}" data-panel-action="${action}">${text}</button>`

export class Settings {
  private draft: Personal
  private tab = 0
  private revision = 0
  private saving = false

  constructor(private panel: Panels, private getConfig: () => Personal,
    private save: (personal: Personal) => Promise<void>, private notify: (text: string) => void,
    private getQuality: () => Quality, private configFile: HTMLInputElement, private giftFile: HTMLInputElement,
    private musicFile: HTMLInputElement, private openAlbum: () => void) {
    this.draft = structuredClone(getConfig())
    configFile.addEventListener('change', () => void this.importJSON())
    giftFile.addEventListener('change', () => void this.importGift())
    musicFile.addEventListener('change', () => void this.importMusic())
  }

  open() { this.draft = structuredClone(this.getConfig()); this.revision++; this.render() }
  close() { this.revision++ }

  private get content() {
    const draft = this.draft
    switch (this.tab) {
      case 0: return `
        <div class="form-pair">${textInput('recipient', '收礼人', draft.recipient)}${textInput('sender', '赠送人', draft.sender)}</div>
        ${textInput('date', '纪念日期', draft.date, 30, 'date')}
        ${textarea('blessing', '圣诞祝福', draft.blessing)}
        ${textInput('heartText', '爱心动画文字', draft.heartText, 500)}
        <div class="form-pair">
          ${select('gift.type', '礼物内容', draft.gift.type, giftTypes)}
          ${select('gift.trigger', '礼盒触发', draft.gift.trigger, { heart: '双手比心后揭晓', pinch: '捏合触发', manual: '点击树下礼盒或按 G' })}
        </div>
        ${['image', 'video'].includes(draft.gift.type) ? `<div class="file-row"><span>${draft.gift.media ? '已选择祝福媒体' : '选择祝福媒体'}</span>${button('upload-gift', '从设备导入')}</div>` : ''}
        ${textInput('gift.title', '礼物标题', draft.gift.title)}
        ${textarea('gift.letter', '最终情书', draft.gift.letter, 3500)}
        ${button('settings-album', '管理照片与回忆')}
      `
      case 1: return `
        <div class="form-pair">
          ${select('theme', '默认艺术主题', draft.theme, Object.fromEntries(THEMES.map(item => [item.id, item.name])))}
          ${select('quality', '渲染画质', draft.quality, { auto: `自动 · 当前${QUALITY[this.getQuality()].name}`, low: '低', medium: '中', high: '高', ultra: '极致' })}
        </div>
        <label>粒子数量<input data-config="particleCount" type="number" min="0" max="150000" step="1" value="${draft.particleCount}"><small>输入 0 随画质调节，或输入 30,000 至 150,000。</small></label>
        ${range('treeSize', '圣诞树尺寸', draft.treeSize, .75, 1.25, .01)}
        ${range('speed', '动画速度', draft.speed, .5, 1.6, .01)}
        ${range('rotation', '自动旋转速度', draft.rotation, 0, 1, .01)}
        <label class="file-row">自定义灯带颜色<input type="color" data-config="ribbon" value="${html(draft.ribbon || '#ffbf61')}"></label>
        ${button('reset-ribbon', '恢复主题灯色', 'quiet-button')}
        ${check('reducedMotion', '减少动画与高亮闪烁', draft.reducedMotion)}
      `
      case 2: return `
        ${range('volume', '音量', draft.volume, 0, 1, .01)}
        ${check('soundEffects', '交互音效', draft.soundEffects)}
        ${THEMES.map(theme => `<div class="file-row">
          <div>${theme.name}<small>${draft.music[theme.id] ? '已导入音乐' : '使用内置旋律'}</small></div>
          <div>${button(`music-${theme.id}`, '导入音乐')}${draft.music[theme.id] ? button(`clear-music-${theme.id}`, '清除', 'quiet-button') : ''}</div>
        </div>`).join('')}
      `
      case 3: return `
        ${range('sensitivity', '识别灵敏度', draft.sensitivity, 0, 1, .01)}
        ${check('cameraPreview', '显示摄像头与手部骨架', draft.cameraPreview)}
        <p class="panel-secondary">摄像头仅在主动开启后运行，视频帧在此设备上处理。</p>
        <div class="form-pair">${Object.entries(gestures).map(([key, title]) => select(`gestures.${key}`, title, draft.gestures[key as Gesture], actions)).join('')}</div>
      `
    }
  }

  private render() {
    this.panel.show('settings', `<section class="panel-card settings-panel">
      ${closeButton}
      <header class="panel-heading"><h2 tabindex="-1" id="panel-title">个性化设置</h2></header>
      <nav class="settings-tabs" aria-label="设置分类">${tabs.map((name, i) =>
        `<button type="button" data-panel-action="settings-tab-${i}" aria-pressed="${this.tab === i}">${name}</button>`).join('')}</nav>
      <form id="settings-form" class="settings-fields">${this.content}</form>
      <div class="settings-footer">
        ${button('import-settings', '导入配置')}${button('export-settings', '导出配置')}${button('save-settings', '应用并保存', 'primary-button')}
      </div>
    </section>`)
    const form = this.panel.root.querySelector('#settings-form')!
    form.addEventListener('submit', (event) => { event.preventDefault(); void this.commit() })
    form.addEventListener('input', this.updateDraft)
  }

  private updateDraft = (event: Event) => {
    const control = event.target
    if (!(control instanceof HTMLInputElement || control instanceof HTMLTextAreaElement || control instanceof HTMLSelectElement) || !control.dataset.config) return
    const path = control.dataset.config.split('.')
    const root = this.draft as unknown as Record<string, unknown>
    const holder = path.length === 1 ? root : root[path[0]] as Record<string, unknown>
    let value: string | boolean | number = control.value
    if (control instanceof HTMLInputElement) {
      if (control.type === 'checkbox') value = control.checked
      if (control.type === 'number' || control.type === 'range') value = Number(control.value)
    }
    holder[path.at(-1)!] = value
    const output = control.parentElement?.querySelector('output')
    if (output) output.value = String(value)
    if (control.dataset.config === 'gift.type') {
      this.draft.gift.media = ''
      this.render()
      this.panel.root.querySelector<HTMLElement>('[data-config="gift.type"]')?.focus()
    }
  }

  action(action: string) {
    if (action.startsWith('settings-tab-')) {
      this.tab = Number(action.slice(13))
      this.render()
    } else if (action === 'import-settings') this.configFile.click()
    else if (action === 'export-settings') this.exportJSON()
    else if (action === 'save-settings') void this.commit()
    else if (action === 'reset-ribbon') { this.draft.ribbon = ''; this.render() }
    else if (action === 'settings-album') this.openAlbum()
    else if (action === 'upload-gift') {
      this.giftFile.accept = this.draft.gift.type === 'video' ? 'video/mp4,video/webm,video/ogg,video/quicktime' : 'image/*'
      this.giftFile.click()
    } else if (action.startsWith('clear-music-')) {
      this.draft.music[action.slice(12) as ThemeId] = ''
      this.render()
    } else if (action.startsWith('music-')) {
      this.musicFile.dataset.theme = action.slice(6)
      this.musicFile.click()
    }
  }

  private async commit() {
    if (this.saving) return
    const field = this.panel.root.querySelector<HTMLFormElement>('#settings-form')
    if (field && !field.reportValidity()) return
    this.saving = true
    const save = this.panel.root.querySelector<HTMLButtonElement>('[data-panel-action="save-settings"]')
    if (save) save.disabled = true
    const draft = normalize(this.draft)
    try { await this.save(draft); this.notify('设置已保存到此设备') }
    catch { this.notify('设置保存失败，请检查设备存储空间。') }
    finally { this.saving = false; if (save) save.disabled = false }
  }

  private exportJSON() {
    const data = JSON.stringify(normalize(this.draft), null, 2)
    const url = URL.createObjectURL(new Blob([data], { type: 'application/json' }))
    const link = document.createElement('a')
    link.href = url
    link.download = 'christmas-wonderland.json'
    link.click()
    window.setTimeout(() => URL.revokeObjectURL(url), 2000)
  }

  private async importJSON() {
    const file = this.configFile.files?.[0]
    this.configFile.value = ''
    if (!file) return
    const revision = this.revision
    try {
      if (file.size > 61 * 1024 * 1024) throw new Error('配置文件超过 61 MB。')
      const personal = checkedImport(await file.text())
      if (this.revision !== revision) return
      this.draft = personal
      this.render()
      this.notify('已读入配置，选择「应用并保存」生效。')
    } catch (error) {
      this.notify(error instanceof SyntaxError ? '这份文件无法解析为 JSON。' : error instanceof Error ? error.message : '无法导入配置。')
    }
  }

  private async importGift() {
    const file = this.giftFile.files?.[0]
    this.giftFile.value = ''
    if (!file) return
    const revision = this.revision
    const type = this.draft.gift.type
    try {
      if (type === 'video' && file.size > 12 * 1024 * 1024) throw new Error('请选择不超过 12 MB 的祝福视频。')
      const data = type === 'video' ? await fileContents(file) : await photoContents(file)
      const media = safeMedia(data, type === 'video' ? 'video' : 'image')
      if (!media) throw new Error('请选择浏览器支持的图片或视频格式。')
      if (this.revision !== revision || type !== this.draft.gift.type) return
      this.draft.gift.media = media
      this.render()
    } catch (err) { this.notify(err instanceof Error ? err.message : '无法读取礼物媒体。') }
  }

  private async importMusic() {
    const file = this.musicFile.files?.[0]
    this.musicFile.value = ''
    if (!file) return
    const revision = this.revision
    const theme = this.musicFile.dataset.theme as ThemeId
    try {
      if (file.size > 8 * 1024 * 1024) throw new Error('请选择不超过 8 MB 的音乐。')
      const source = safeMedia(await fileContents(file), 'audio')
      if (!source) throw new Error('请选择 MP3、M4A、WAV、WebM 或 Ogg 等音频格式。')
      if (this.revision !== revision) return
      this.draft.music[theme] = source
      this.render()
    } catch (err) { this.notify(err instanceof Error ? err.message : '无法读取音乐。') }
  }
}
