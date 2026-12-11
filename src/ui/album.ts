import { clamp } from '../core/math'
import type { Stage } from '../scene/interface'
import { MAX_PHOTOS, mediaUrl, memory } from '../storage/config'
import type { Memory } from '../storage/config'
import { photoContents } from '../storage/local'
import { html, optionalText } from './dom'
import { icon } from './icons'
import { closeButton, Panels } from './shell'

const btn = (id: string, text: string, classes = 'text-button') =>
  `<button type="button" class="${classes}" data-panel-action="${id}">${text}</button>`

export class Album {
  index = 0
  private zoomed = false
  private editable = false
  private playTimer = 0
  private drag = [0, 0]
  private start?: { x: number; y: number; dx: number; dy: number; touch: boolean }
  private revision = 0
  private backdropFlight?: Animation
  private uploadBusy = false

  constructor(private panel: Panels, private input: HTMLInputElement, private stage: () => Stage,
    private photos: () => Memory[], private updated: (photos: Memory[]) => Promise<void>,
    private notify: (text: string) => void, private reduced: () => boolean) {
    input.addEventListener('change', () => {
      const files = [...input.files ?? []]
      input.value = ''
      if (files.length) void this.acceptFiles(files)
    })
  }

  get focused() { return this.photos()[this.index] }
  get isEditing() { return this.editable }
  get isZoomed() { return this.zoomed }

  open(id?: string, edit = false) {
    const requested = id ? this.photos().findIndex(entry => entry.id === id) : this.index
    this.index = clamp(Math.max(0, requested), 0, Math.max(0, this.photos().length - 1))
    this.editable = edit
    const flight = this.focused && this.stage().photoRect(this.focused.id)
    this.render(true)
    if (!this.reduced() && !edit && flight && flight.width > 0 && flight.right >= 0 && flight.left < innerWidth) this.fly(flight, false)
  }

  flip(delta: number) {
    const size = this.photos().length
    if (size < 2) return
    this.index = (this.index + delta + size) % size
    this.render(true)
  }

  action(action: string) {
    switch (action) {
      case 'previous': this.flip(-1); break
      case 'next': this.flip(1); break
      case 'zoom-photo': this.zoomed = !this.zoomed; this.drag = [0, 0]; this.applyTransform(); break
      case 'play-album': this.togglePlay(); break
      case 'edit-album': this.stop(); this.editable = !this.editable; this.render(true); break
      case 'add-photos': this.chooseFiles(true); break
      case 'replace-photo': this.chooseFiles(false); break
      case 'delete-photo': void this.deletePhoto(); break
      case 'move-earlier': void this.move(-1); break
      case 'move-later': void this.move(1); break
      case 'save-photo': void this.savePhoto(); break
      default:
        if (action.startsWith('visit-')) {
          this.index = Number(action.slice(6))
          this.render(true)
        }
    }
  }

  confirm() {
    if (!this.editable && this.focused) this.action('zoom-photo')
  }

  pan(dx: number, dy: number) {
    this.drag[0] = clamp(this.drag[0] + dx, -innerWidth * .32, innerWidth * .32)
    this.drag[1] = clamp(this.drag[1] + dy, -innerHeight * .28, innerHeight * .28)
    this.applyTransform()
  }

  private chooseFiles(multiple: boolean) {
    if (this.uploadBusy) return
    if (multiple && this.photos().length >= MAX_PHOTOS) { this.notify('相册已有 12 张照片，可以替换当前照片。'); return }
    this.input.dataset.mode = multiple ? 'add' : 'replace'
    this.input.dataset.memory = this.focused?.id ?? ''
    this.input.multiple = multiple
    this.input.click()
  }

  private async acceptFiles(files: File[]) {
    const mode = this.input.dataset.mode, id = this.input.dataset.memory
    this.uploadBusy = true
    try {
      const available = MAX_PHOTOS - this.photos().length
      const chosen = mode === 'replace' ? files.slice(0,1) : files.slice(0, available)
      if (!chosen.length) { this.notify('相册已满。'); return }
      const images = await Promise.all(chosen.map(photoContents))
      const photos = [...this.photos()]
      if (mode === 'replace') {
        const at = photos.findIndex(entry => entry.id === id)
        if (at < 0) return
        photos[at] = { ...photos[at], src: images[0] }
        this.index = at
      } else {
        const appended = images.slice(0, MAX_PHOTOS - photos.length)
        this.index = photos.length
        appended.forEach((src, i) => photos.push({
          ...memory(src), title: chosen[i].name.replace(/\.[^.]+$/, '').slice(0, 70) || '新的回忆',
        }))
      }
      await this.updated(photos)
      if (this.panel.kind === 'album') this.render(true)
      this.notify(mode === 'replace' ? '照片已替换' : `已导入 ${images.length} 张照片`)
    } catch (error) {
      this.notify(error instanceof Error ? error.message : '读取图片失败，请选择常用图片格式。')
    } finally { this.uploadBusy = false }
  }

  private async write(photos: Memory[], notice: string) {
    try {
      await this.updated(photos)
      if (this.panel.kind === 'album') this.render(true)
      this.notify(notice)
    } catch {
      this.notify('保存失败。请检查浏览器的本地存储空间。')
    }
  }

  private async deletePhoto() {
    const photos = this.photos().filter(entry => entry.id !== this.focused?.id)
    this.index = Math.min(this.index, Math.max(0, photos.length - 1))
    await this.write(photos, '已移除这张照片')
  }

  private async move(delta: number) {
    const photos = [...this.photos()]
    const index = this.index + delta
    if (index < 0 || index >= photos.length) return
    const [photo] = photos.splice(this.index, 1)
    photos.splice(index, 0, photo)
    this.index = index
    await this.write(photos, '照片顺序已保存')
  }

  private async savePhoto() {
    const form = this.panel.root.querySelector<HTMLFormElement>('#memory-form')
    if (!form || !this.focused || !form.reportValidity()) return
    const data = new FormData(form)
    const get = (key: string) => String(data.get(key) ?? '').trim()
    const photos = this.photos().map((entry, i) => i === this.index ? {
      ...entry, title: get('title') || '一张回忆', date: get('date'), place: get('place'),
      note: get('note'), blessing: get('blessing'),
    } : entry)
    await this.write(photos, '回忆文字已保存')
  }

  private togglePlay() {
    if (this.playTimer) this.stop()
    else if (this.photos().length > 1) this.playTimer = window.setInterval(() => {
      if (!document.hidden) this.flip(1)
    }, 4200)
    this.updatePlayButton()
  }

  private stop() { window.clearInterval(this.playTimer); this.playTimer = 0 }

  private updatePlayButton() {
    const play = this.panel.root.querySelector<HTMLButtonElement>('[data-panel-action="play-album"]')
    if (play) {
      play.setAttribute('aria-label', this.playTimer ? '暂停自动播放' : '自动播放')
      play.setAttribute('title', this.playTimer ? '暂停自动播放' : '自动播放')
      play.innerHTML = this.playTimer ? icon('pause', 17) : icon('play', 17)
    }
  }

  private render(reset: boolean) {
    this.revision++
    this.backdropFlight?.cancel()
    if (reset) { this.zoomed = false; this.drag = [0, 0] }
    const entry = this.focused
    const entries = this.photos()
    this.stage().selected(entry?.id ?? '')
    const counter = `${String(this.index + 1).padStart(2, '0')} / ${String(entries.length).padStart(2, '0')}`
    this.panel.show('album', `<section class="panel-card album-panel">
      ${closeButton}
      <header class="panel-heading"><h2 tabindex="-1" id="panel-title">回忆相册</h2>${entry ? `<span class="count">${counter}</span>` : ''}</header>
      ${entry ? `<div class="album-layout">
        <div class="polaroid-area">
          <figure id="polaroid" class="polaroid">
            <img src="${html(mediaUrl(entry.src))}" alt="${html(entry.title)}" draggable="false">
            <figcaption>${html(entry.title)}${entry.date ? `<span>${html(entry.date)}</span>` : ''}</figcaption>
          </figure>
          ${this.editable ? '' : `<button type="button" class="photo-zoom tool" title="放大照片" aria-label="放大照片" data-panel-action="zoom-photo">${icon('zoom', 18)}</button>`}
        </div>
        <div class="memory-info">
          ${this.editable ? this.editor(entry) : `
            <h3>${html(entry.title)}</h3>
            ${optionalText([entry.date, entry.place].filter(Boolean).join(' · '), 'memory-meta')}
            ${optionalText(entry.note, 'memory-note')}
            ${optionalText(entry.blessing, 'memory-blessing', 'blockquote')}
          `}
          <div class="album-buttons">
            ${btn('previous', '上一张')}
            <button type="button" class="text-button icon-button" data-panel-action="play-album"></button>
            ${btn('next', '下一张')}
          </div>
          ${btn('edit-album', this.editable ? '返回浏览' : '编辑相册', 'quiet-button')}
        </div>
      </div>
      <nav class="photo-strip" aria-label="选择照片">
        ${entries.map((photo, i) => `<button type="button" data-panel-action="visit-${i}" aria-label="${html(photo.title)}" aria-current="${i === this.index ? 'true' : 'false'}" title="${html(photo.title)}"><img loading="lazy" src="${html(mediaUrl(photo.src))}" alt=""></button>`).join('')}
        ${entries.length < MAX_PHOTOS ? '<button type="button" class="strip-add" data-panel-action="add-photos" aria-label="导入照片" title="导入照片">+</button>' : ''}
      </nav>` : `
        <div class="album-empty">${icon('album', 34)}<p>把你的冬日回忆挂在树上。</p>${btn('add-photos', '导入照片', 'primary-button')}</div>
      `}
    </section>`)
    this.updatePlayButton()
    this.panel.root.querySelector('form')?.addEventListener('submit', (event) => { event.preventDefault(); void this.savePhoto() })
    this.bindDrag()
  }

  private editor(entry: Memory) {
    return `<form class="memory-form" id="memory-form">
      <label>标题<input name="title" type="text" maxlength="160" value="${html(entry.title)}"></label>
      <div class="form-pair">
        <label>日期<input name="date" type="date" value="${html(entry.date)}"></label>
        <label>地点<input name="place" type="text" maxlength="160" value="${html(entry.place)}"></label>
      </div>
      <label>回忆<textarea name="note" rows="2" maxlength="1200">${html(entry.note)}</textarea></label>
      <label>独立祝福<textarea name="blessing" rows="2" maxlength="500">${html(entry.blessing)}</textarea></label>
      <div class="edit-photo-actions">
        ${btn('save-photo', '保存文字', 'primary-button')}${btn('replace-photo', '替换照片')}
        ${btn('move-earlier', '前移')}${btn('move-later', '后移')}
        ${btn('delete-photo', '移除', 'quiet-button danger-button')}
        ${this.photos().length < MAX_PHOTOS ? btn('add-photos', '导入更多', 'quiet-button') : ''}
      </div>
    </form>`
  }

  private bindDrag() {
    const photo = this.panel.root.querySelector<HTMLElement>('#polaroid')
    if (!photo) return
    photo.addEventListener('pointerdown', event => {
      if (event.button !== 0 || this.editable) return
      this.start = { x: event.clientX, y: event.clientY, dx: this.drag[0], dy: this.drag[1], touch: event.pointerType === 'touch' }
      photo.setPointerCapture(event.pointerId)
    })
    photo.addEventListener('pointermove', event => {
      if (!this.start || !photo.hasPointerCapture(event.pointerId)) return
      if (this.start.touch && !this.zoomed) return
      this.drag = [
        clamp(this.start.dx + event.clientX - this.start.x, -innerWidth * .31, innerWidth * .31),
        clamp(this.start.dy + event.clientY - this.start.y, -innerHeight * .26, innerHeight * .26),
      ]
      this.applyTransform()
    })
    photo.addEventListener('pointerup', event => {
      if (!this.start) return
      const distance = event.clientX - this.start.x
      if (this.start.touch && !this.zoomed && Math.abs(distance) > 43) this.flip(-Math.sign(distance))
      this.start = undefined
    })
    photo.addEventListener('pointercancel', () => { this.start = undefined })
  }

  private applyTransform() {
    const photo = this.panel.root.querySelector<HTMLElement>('#polaroid')
    if (photo) {
      photo.style.setProperty('--drag-x', `${this.drag[0]}px`)
      photo.style.setProperty('--drag-y', `${this.drag[1]}px`)
      photo.classList.toggle('zoomed', this.zoomed)
    }
    const zoom = this.panel.root.querySelector('[data-panel-action="zoom-photo"]')
    const label = this.zoomed ? '恢复大小' : '放大照片'
    zoom?.setAttribute('aria-label', label)
    zoom?.setAttribute('title', label)
  }

  private fly(from: DOMRect, reverse: boolean) {
    const photo = this.panel.root.querySelector<HTMLElement>('#polaroid')
    if (!photo) return
    const to = photo.getBoundingClientRect()
    const origin = { transform: `translate(${from.x + from.width / 2 - to.x - to.width / 2}px, ${from.y + from.height / 2 - to.y - to.height / 2}px) scale(${from.width / to.width}) rotate(11deg)`, opacity: .45 }
    const target = { transform: getComputedStyle(photo).transform, opacity: 1 }
    this.backdropFlight = photo.animate(reverse ? [target, origin] : [origin, target], {
      duration: reverse ? 360 : 620, easing: 'cubic-bezier(.2,.74,.27,1)', fill: reverse ? 'forwards' : 'none',
    })
    return this.backdropFlight.finished.catch(() => {})
  }

  async close(animate: boolean) {
    this.stop()
    const revision = ++this.revision
    const rect = this.focused && this.stage().photoRect(this.focused.id)
    if (animate && rect && !this.editable && !this.reduced()) {
      this.panel.dialog.classList.add('returning')
      await this.fly(rect, true)
      this.panel.dialog.classList.remove('returning')
    }
    if (revision !== this.revision) return false
    this.stage().selected('')
    this.backdropFlight?.cancel()
    return true
  }
}
