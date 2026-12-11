import { AudioMixer } from '../audio/mixer'
import { cameraStartupMessage } from '../gestures/camera-errors'
import type { CameraStartupStage } from '../gestures/camera-errors'
import { GestureController } from '../gestures/controller'
import type { GestureFrame } from '../gestures/controller'
import { POSE_NAMES } from '../gestures/recognizer'
import type { Point } from '../gestures/recognizer'
import type { HandTracker } from '../gestures/tracker'
import { CanvasStage } from '../scene/fallback'
import type { Stage } from '../scene/interface'
import { WebGLStage } from '../scene/webgl'
import type { Gesture, Memory, Personal } from '../storage/config'
import { mediaUrl, normalize, themeNumber } from '../storage/config'
import type { ViewerStudio } from '../studio/model'
import { savePersonal } from '../storage/local'
import { Album } from '../ui/album'
import { element } from '../ui/dom'
import { icon } from '../ui/icons'
import { giftPanel, helpPanel, wishPanel } from '../ui/ritual'
import { Settings } from '../ui/settings'
import { mountShell, Panels, revealTheme } from '../ui/shell'
import { clamp } from './math'
import { WorldState } from './state'
import type { Focus } from './state'
import { themeIndex, THEMES } from './themes'
import type { ThemeIndex } from './themes'

type Drag = { x: number; y: number; length: number; picked: string; multi: boolean }
type Egg = ViewerStudio['gifts'][number]

export class Application {
  private ui: ReturnType<typeof mountShell>
  private stage: Stage
  private state: WorldState
  private audio: AudioMixer
  private panels: Panels
  private album: Album
  private settings: Settings
  private gestures: GestureController
  private tracker?: HandTracker
  private cameraEpoch = 0
  private cameraState: 'off' | 'loading' | 'on' = 'off'
  private mode = matchMedia('(prefers-reduced-motion: reduce)')
  private toastTimer = 0
  private idleTimer = 0
  private eventTimer = 0
  private raf = 0
  private last = 0
  private giftStage: 'sealed' | 'opening' | 'open' = 'sealed'
  private pinch?: { point: Point; start: Point; id: string; scope: Focus | null; moved: boolean }
  private gestureHud: HTMLElement
  private panelGestureHud: HTMLElement
  private gesturePointer: HTMLElement
  private pointers = new Map<number, Drag>()
  private pinchDistance = 0
  private immersive = false
  private destroyed = false
  private studioLayout = false
  private activeEgg?: Egg
  private heard = new Set<string>()
  private plays = new Map<string, number>()
  private cueTimers = new Set<number>()
  private inCue = false
  private telemetryAt = 0
  private letterFrame = 0
  private fontUrl = ''
  private letterFont?: FontFace
  private backdrop = new AbortController()

  constructor(app: HTMLElement, private config: Personal, private managed?: 'live' | 'preview') {
    this.ui = mountShell(app)
    this.gestureHud = element(this.ui.view, '#gesture-hud')
    this.panelGestureHud = element(this.ui.dialog, '#panel-gesture-hud')
    this.gesturePointer = element(this.ui.view, '#gesture-pointer')
    const initial = themeIndex(config.theme)
    this.state = new WorldState(initial)
    this.audio = new AudioMixer(config, initial)
    this.panels = new Panels(this.ui.dialog, this.ui.content, () => void this.exit())
    try {
      this.stage = new WebGLStage(this.ui.canvas, config, initial, (lost) => {
        if (lost) this.notify('图形上下文暂时断开，正在等待恢复。')
      })
    } catch {
      const canvas = this.ui.canvas.cloneNode() as HTMLCanvasElement
      this.ui.canvas.replaceWith(canvas)
      this.ui.canvas = canvas
      this.stage = new CanvasStage(canvas, config)
    }
    this.ui.view.dataset.renderer = this.stage.kind
    this.album = new Album(this.panels, element(app, '#photo-files'), () => this.stage,
      () => this.photosFor(this.state.nextTheme), (photos) => this.updateMemories(photos), this.notify, () => this.reduced)
    this.settings = new Settings(this.panels, () => this.config, (next) => this.applySettings(next), this.notify,
      () => this.stage.actualQuality, element(app, '#config-file'), element(app, '#gift-file'), element(app, '#music-file'),
      () => this.openAlbum(undefined, true))
    this.gestures = new GestureController({
      pose: (gesture, point) => this.gesture(gesture, point),
      rotate: (delta) => { if (!this.panels.kind && !this.state.focus) this.stage.rotate(delta) },
      zoom: (delta) => { if (!this.panels.kind && !this.state.focus) this.stage.zoom(delta) },
      swipe: (delta) => { if (this.panels.kind === 'album' && !this.album.isEditing) this.album.flip(delta) },
      pinchMove: (point) => this.movePinch(point),
      pinchEnd: (cancel) => this.endPinch(cancel),
    })
    this.gestures.sensitivity = config.sensitivity
    this.gestures.configure(config.studio?.gestures)
    revealTheme(this.ui.view, initial)
    this.applyStudioLook(initial)
    this.installInputs()
    this.wake()
    this.firstVisit()
    if (config.studio?.copy.showAt === 'concept') this.notify(config.studio.copy.letter)
    this.raf = requestAnimationFrame(this.tick)
    if (managed === 'preview' && window.parent !== window) {
      window.parent.postMessage({ type: 'studio:ready' }, location.origin)
    }
  }

  private get reduced() { return this.mode.matches || this.config.reducedMotion }

  private photosFor(theme: ThemeIndex) {
    const id = THEMES[theme].id
    return this.config.photos.filter(photo => !photo.themes?.length || photo.themes.includes(id))
  }

  private applyStudioLook(theme: ThemeIndex) {
    const id = THEMES[theme].id
    this.stage.memories(this.photosFor(theme).filter(photo => photo.onTree !== false))
    this.state.timing = {
      gather: themeNumber(this.config, id, 'gatherDuration', 1),
      scatter: themeNumber(this.config, id, 'scatterDuration', 1),
      theme: themeNumber(this.config, id, 'themeDuration', 1),
      damping: themeNumber(this.config, id, 'damping', 1),
      motion: themeNumber(this.config, id, 'motion', 1),
    }
    const copy = this.config.studio?.copy
    if (copy?.title) element(this.ui.view, '#theme-name').textContent = copy.title
    if (copy?.subtitle) element(this.ui.view, '#theme-english').textContent = copy.subtitle
    if (copy?.fontUrl !== this.fontUrl) {
      this.fontUrl = copy?.fontUrl || ''
      if (this.letterFont) document.fonts.delete(this.letterFont)
      if (this.fontUrl) {
        const face = new FontFace('StudioLetter', 'url("' + mediaUrl(this.fontUrl) + '")')
        this.letterFont = face
        void face.load().then(font => {
          if (!this.destroyed && this.letterFont === font) document.fonts.add(font)
        }).catch(() => {})
      }
    }
    if (this.config.studio) this.ui.view.dataset.release = this.config.studio.release
    this.ui.view.dataset.mirror = this.config.studio?.gestures.mirror === false ? 'false' : 'true'
  }

  private studioMessage = (event: MessageEvent) => {
    if (event.origin !== location.origin || event.source !== window.parent || !event.data || window.parent === window) return
    if (event.data.type === 'studio:render') {
      const previousHands = this.config.studio?.gestures
      this.config = normalize(event.data.config)
      if (event.data.gesturePreview) this.config.cameraPreview = true
      this.studioLayout = event.data.layout === true
      this.stage.apply(this.config)
      this.audio.configure(this.config)
      this.gestures.sensitivity = this.config.sensitivity
      this.gestures.configure(this.config.studio?.gestures)
      const next = themeIndex(this.config.theme)
      if (next !== this.state.nextTheme) this.setTheme(next)
      else {
        revealTheme(this.ui.view, next)
        this.applyStudioLook(next)
      }
      if (JSON.stringify(previousHands) !== JSON.stringify(this.config.studio?.gestures) && this.cameraState !== 'off') {
        this.stopCamera('手势参数已更新，可以重新开启摄像头。')
      }
      this.showPreview()
    } else if (event.data.type === 'studio:test-gift') {
      const gift = this.config.studio?.gifts.find(item => item.id === event.data.id)
      if (gift) this.playEgg(gift)
    } else if (event.data.type === 'studio:camera') {
      void this.camera()
    }
  }

  private firstVisit() {
    try {
      if (!localStorage.getItem('christmas-wonderland-tour')) {
        localStorage.setItem('christmas-wonderland-tour', '1')
        const tip = element(this.ui.view, '#tour-tip')
        tip.hidden = false
        this.ui.view.classList.add('first-visit')
        window.setTimeout(() => {
          tip.hidden = true
          this.ui.view.classList.remove('first-visit')
        }, 8500)
      }
    } catch { /* the guide remains accessible from the dock */ }
  }

  private tick = (time: number) => {
    if (this.destroyed) return
    this.raf = requestAnimationFrame(this.tick)
    if (document.hidden) { this.last = time; return }
    const dt = this.last ? clamp((time - this.last) / 1000, .001, .18) : .016
    this.last = time
    this.state.tick(dt, this.config.speed, this.reduced)
    const { view } = this.ui
    if (view.dataset.state !== this.state.mode) view.dataset.state = this.state.mode
    if (view.dataset.quality !== this.stage.actualQuality) view.dataset.quality = this.stage.actualQuality
    if (this.reduced !== (view.dataset.motion === 'reduced')) view.dataset.motion = this.reduced ? 'reduced' : 'full'
    this.stage.tick(this.state, dt, this.audio.tick(this.state.quiet), this.reduced)
  }

  private installInputs() {
    const listen = { signal: this.backdrop.signal }
    if (this.managed === 'preview') window.addEventListener('message', this.studioMessage, listen)
    const { canvas, view, dialog } = this.ui
    view.addEventListener('click', event => {
      const button = (event.target as Element).closest<HTMLButtonElement>('button')
      if (!button) return
      const theme = button.dataset.themeChoice
      if (theme !== undefined) this.setTheme(Number(theme) as ThemeIndex)
      if (button.dataset.action) this.action(button.dataset.action)
      if (button.dataset.panelAction) this.panelAction(button.dataset.panelAction)
    }, listen)
    dialog.addEventListener('submit', event => {
      if ((event.target as HTMLFormElement).id === 'wish-form') {
        event.preventDefault()
        this.releaseWish()
      }
    }, listen)
    document.addEventListener('keydown', this.key, listen)
    document.addEventListener('visibilitychange', () => {
      this.last = 0
      this.audio.visibility(document.hidden)
    }, listen)
    document.addEventListener('fullscreenchange', () => {
      this.button('fullscreen').setAttribute('aria-pressed', String(Boolean(document.fullscreenElement)))
      this.stage.resize()
    }, listen)
    window.addEventListener('resize', () => this.stage.resize(), listen)
    view.addEventListener('pointermove', this.wake, { passive: true, ...listen })
    view.addEventListener('pointerdown', this.wake, { passive: true, ...listen })
    canvas.addEventListener('wheel', event => {
      if (this.panels.kind || this.state.focus) return
      event.preventDefault()
      this.stage.zoom(clamp(event.deltaY * .00115, -.22, .22))
    }, { passive: false, ...listen })
    canvas.addEventListener('pointerdown', this.pointerDown, listen)
    canvas.addEventListener('pointermove', this.pointerMove, listen)
    canvas.addEventListener('pointerup', event => this.pointerEnd(event, false), listen)
    canvas.addEventListener('pointercancel', event => this.pointerEnd(event, true), listen)
    canvas.addEventListener('lostpointercapture', event => this.pointerEnd(event, true), listen)
    canvas.addEventListener('dblclick', () => {
      if (!this.panels.kind) this.scatter(!this.state.wantsScatter)
    }, listen)
  }

  private button(action: string) { return element<HTMLButtonElement>(this.ui.view, `[data-action="${action}"]`) }

  private wake = () => {
    this.ui.view.dataset.idle = 'false'
    window.clearTimeout(this.idleTimer)
    this.idleTimer = window.setTimeout(() => {
      if (!this.panels.kind && !this.state.focus && !this.cameraState.startsWith('load')) this.ui.view.dataset.idle = 'true'
    }, 14500)
  }

  private notify = (message: string) => {
    const status = element(this.ui.view, this.ui.dialog.open ? '#dialog-status' : '#toast')
    const other = element(this.ui.view, this.ui.dialog.open ? '#toast' : '#dialog-status')
    other.classList.remove('visible')
    other.textContent = ''
    status.textContent = message
    status.classList.add('visible')
    window.clearTimeout(this.toastTimer)
    this.toastTimer = window.setTimeout(() => {
      status.classList.remove('visible')
      status.textContent = ''
    }, 4700)
  }

  private action(action: string) {
    this.wake()
    switch (action) {
      case 'scatter': this.scatter(!this.state.wantsScatter); break
      case 'album': this.openAlbum(); break
      case 'wish': this.openWish(); break
      case 'heart': this.heart(false); break
      case 'gift': this.openGift(); break
      case 'help': this.clearFocus(); helpPanel(this.panels); break
      case 'settings': this.clearFocus(); this.settings.open(); break
      case 'music': {
        const on = this.audio.toggle()
        const button = this.button('music')
        button.setAttribute('aria-pressed', String(on))
        button.setAttribute('aria-label', on ? '暂停音乐' : '开启音乐')
        button.title = on ? '暂停音乐（M）' : '开启音乐（M）'
        break
      }
      case 'fullscreen': void this.fullscreen(); break
      case 'immersion': this.setImmersion(!this.immersive); break
      case 'camera': void this.camera(); break
    }
  }

  private panelAction(action: string) {
    if (action === 'close') { void this.exit(); return }
    if (this.panels.kind === 'album') this.album.action(action)
    if (this.panels.kind === 'settings') this.settings.action(action)
    if (this.panels.kind === 'gift' && action === 'unwrap') this.openRibbon()
    // Wish confirmation is handled by the form so Enter works as well.
  }

  private key = (event: KeyboardEvent) => {
    if (event.defaultPrevented || event.ctrlKey || event.metaKey || event.altKey || event.isComposing) return
    if (event.key === 'Escape') {
      if (this.panels.kind || this.state.focus || this.immersive) { event.preventDefault(); void this.exit() }
      return
    }
    const target = event.target as HTMLElement | null
    if (target?.closest('input,textarea,select,[contenteditable],video,audio')) return
    if (target instanceof HTMLButtonElement && (event.code === 'Space' || event.key === 'Enter')) return
    if (this.panels.kind === 'settings' || this.panels.kind === 'help') return
    if (this.panels.kind === 'album' && (event.key === 'ArrowLeft' || event.key === 'ArrowRight')) {
      event.preventDefault()
      this.album.flip(event.key === 'ArrowRight' ? 1 : -1)
      return
    }
    if (this.panels.kind || event.repeat) return
    if (this.triggerEgg('keyboard', event.key.toLowerCase())) { event.preventDefault(); return }
    if (/^[123]$/.test(event.key)) { event.preventDefault(); this.setTheme((Number(event.key) - 1) as ThemeIndex); return }
    const action = event.code === 'Space' ? 'scatter' :
      ({ a: 'album', w: 'wish', h: 'heart', g: 'gift', f: 'fullscreen', m: 'music' })[event.key.toLowerCase()]
    if (action) { event.preventDefault(); this.action(action) }
  }

  private pointerDown = (event: PointerEvent) => {
    if (event.button !== 0 || this.panels.kind || this.state.focus) return
    const { clientX: x, clientY: y } = event
    const hit = this.pointers.size === 0 ? this.stage.hit(x, y) : undefined
    const drag: Drag = { x, y, length: 0, picked: hit?.type === 'memory' ? hit.id : '', multi: this.pointers.size > 0 }
    this.pointers.set(event.pointerId, drag)
    this.ui.canvas.setPointerCapture(event.pointerId)
    if (this.pointers.size === 2) {
      this.stage.releasePhoto()
      this.pointers.forEach(pointer => pointer.multi = true)
      this.pinchDistance = this.pointerDistance()
    }
  }

  private pointerDistance() {
    const [a, b] = this.pointers.values()
    return a && b ? Math.hypot(a.x - b.x, a.y - b.y) : 0
  }

  private pointerMove = (event: PointerEvent) => {
    const drag = this.pointers.get(event.pointerId)
    const { clientX: x, clientY: y } = event
    if (!drag) {
      if (event.pointerType === 'mouse' && !this.panels.kind && !this.state.focus) this.ui.canvas.style.cursor = this.stage.hit(x, y) ? 'pointer' : 'grab'
      return
    }
    const dx = x - drag.x, dy = y - drag.y
    const moved = Math.hypot(dx, dy)
    if (drag.picked && !drag.multi && drag.length < 6 && drag.length + moved >= 6) this.stage.grab(drag.picked, drag.x, drag.y)
    drag.length += moved
    drag.x = x
    drag.y = y
    if (this.pointers.size > 1) {
      const distance = this.pointerDistance()
      if (distance > 6 && this.pinchDistance > 6) this.stage.zoom(clamp(Math.log(this.pinchDistance / distance), -.18, .18))
      this.pinchDistance = distance
    } else if (drag.picked && !drag.multi && drag.length >= 6) this.stage.dragPhoto(x, y)
    else this.stage.rotate(dx * .0083, dy * .0028)
  }

  private pointerEnd(event: PointerEvent, canceled: boolean) {
    const drag = this.pointers.get(event.pointerId)
    if (!drag) return
    this.pointers.delete(event.pointerId)
    if (this.studioLayout && !canceled && drag.picked && drag.length >= 6) {
      const placement = this.stage.placement?.()
      if (placement) window.parent.postMessage({ type: 'studio:placement', ...placement }, location.origin)
    }
    this.stage.releasePhoto()
    if (canceled || drag.multi || drag.length >= 6 || this.panels.kind) return
    const hit = this.stage.hit(event.clientX, event.clientY)
    if (hit?.type === 'memory' && !this.triggerEgg('photo')) this.openAlbum(hit.id)
    if (hit?.type === 'gift') this.openGift()
  }

  private scatter(on: boolean) {
    if (this.state.wantsScatter === on && !this.state.focus) return
    this.clearFocus()
    this.state.wantsScatter = on
    this.audio.sound(on ? 'scatter' : 'gather')
    const button = this.button('scatter')
    element(button, '.action-icon').innerHTML = icon(on ? 'gather' : 'scatter', 19)
    button.lastElementChild!.textContent = on ? '聚合' : '散开'
    button.title = on ? '聚合（Space）' : '散开（Space）'
  }

  private setTheme(theme: ThemeIndex) {
    if (theme === this.state.nextTheme) return
    this.clearFocus()
    this.state.switchTheme(theme)
    revealTheme(this.ui.view, theme)
    this.applyStudioLook(theme)
    this.audio.changeTheme(theme)
    this.audio.sound('theme')
  }

  private clearFocus() {
    window.clearTimeout(this.eventTimer)
    cancelAnimationFrame(this.letterFrame)
    if (!this.inCue) this.stopCues()
    if (this.panels.kind === 'album') void this.album.close(false)
    if (this.panels.kind === 'settings') this.settings.close()
    if (this.state.focus === 'GIFT') {
      this.stage.unwrap(false)
      this.stage.giftModel?.(this.config.gift.type)
    }
    element(this.ui.view, '#heart-note').hidden = true
    this.ui.dialog.classList.remove('returning')
    this.state.focus = null
    this.activeEgg = undefined
    this.panels.close()
  }

  private async exit() {
    const was = this.panels.kind
    if (was === 'album') {
      if (!await this.album.close(true) || this.panels.kind !== was) return
    }
    if (was || this.state.focus) this.clearFocus()
    else if (this.immersive) this.setImmersion(false)
    this.wake()
  }

  private openAlbum(id?: string, edit = false) {
    this.clearFocus()
    this.state.focus = 'ALBUM'
    this.heard.add('album')
    this.audio.sound('album')
    this.album.open(id, edit)
  }

  private openWish() {
    if (this.state.focus === 'WISH') { this.releaseWish(); return }
    this.clearFocus()
    this.state.focus = 'WISH'
    wishPanel(this.panels, this.config)
  }

  private releaseWish() {
    if (this.state.focus !== 'WISH') return
    const wish = element<HTMLTextAreaElement>(this.ui.content, '#wish-text').value.trim()
    this.clearFocus()
    this.stage.meteor()
    this.audio.sound('meteor')
    this.heard.add('wish')
    if (wish) {
      const written = document.createElement('div')
      written.className = 'wish-trail'
      written.textContent = wish
      this.ui.view.append(written)
      window.setTimeout(() => written.remove(), 2350)
    }
    this.eventTimer = window.setTimeout(() => {
      if (!this.triggerEgg('wish')) this.notify(this.config.studio?.copy.wishDone || this.config.blessing || '愿你的愿望随星光抵达。')
    }, this.reduced ? 650 : 1400)
  }

  private heart(continueGift: boolean, egg?: Egg) {
    this.scatter(false)
    this.clearFocus()
    this.state.focus = 'HEART'
    this.heard.add('heart')
    this.audio.sound('heart')
    const note = element(this.ui.view, '#heart-note')
    const copy = this.config.studio?.copy
    note.textContent = egg?.text || (copy?.showAt === 'afterHeart' ? copy.letter : this.config.heartText)
    note.hidden = !note.textContent
    this.eventTimer = window.setTimeout(() => {
      if (egg) this.finishEgg(egg, true)
      else if (this.triggerEgg('heart')) return
      else if (continueGift && !this.config.studio) this.openGift()
      else { this.clearFocus(); this.wake() }
    }, egg?.duration ? egg.duration * 1000 : this.reduced ? 3050 : 5200 / this.config.speed)
  }

  private openGift() {
    if (this.config.studio) {
      if (this.triggerEgg('manual')) return
      const fallback = this.config.studio.gifts.find(gift => gift.trigger === 'heart' && gift.kind === 'box' && this.eligible(gift))
      if (fallback) this.playEgg(fallback)
      else this.notify('这份作品没有可直接打开的礼盒。')
      return
    }
    this.openBox()
  }

  private openBox(egg?: Egg) {
    if (this.state.focus === 'GIFT' && !egg) return
    this.clearFocus()
    this.state.focus = 'GIFT'
    this.activeEgg = egg
    const detail = this.giftDetails()
    this.stage.giftModel?.(detail.gift.type, egg?.modelUrl)
    if (egg?.kind === 'letter' || egg?.kind === 'video' || egg?.kind === 'model') {
      this.stage.unwrap(true)
      this.showOpenGift()
    } else {
      this.giftStage = 'sealed'
      giftPanel(this.panels, detail, 'sealed')
    }
  }

  private giftDetails(): Personal {
    const egg = this.activeEgg
    if (!egg) return this.config
    return {
      ...this.config, gift: {
        ...this.config.gift,
        title: egg.title || this.config.studio?.copy.giftTitle || this.config.gift.title,
        letter: egg.text || this.config.studio?.copy.letter || this.config.gift.letter,
        type: egg.video ? 'video' : egg.image ? 'image' : egg.kind === 'letter' ? 'letter' : egg.model,
        media: egg.video || egg.image,
      },
    }
  }

  private openRibbon() {
    if (this.state.focus !== 'GIFT' || this.giftStage !== 'sealed') return
    this.giftStage = 'opening'
    this.audio.sound('gift')
    this.stage.unwrap(true)
    giftPanel(this.panels, this.giftDetails(), 'opening')
    this.eventTimer = window.setTimeout(() => this.showOpenGift(),
      this.activeEgg?.duration ? this.activeEgg.duration * 1000 : this.reduced ? 700 : 1580 / this.config.speed)
  }

  private showOpenGift() {
    this.giftStage = 'open'
    giftPanel(this.panels, this.giftDetails(), 'open')
    const letter = this.ui.content.querySelector<HTMLElement>('.studio-letter')
    const card = this.ui.content.querySelector<HTMLElement>('.gift-card')
    const copy = this.config.studio?.copy
    if (letter && card && copy && !this.reduced && (copy.typing || copy.autoScroll)) {
      const walker = document.createTreeWalker(letter, NodeFilter.SHOW_TEXT)
      const segments: { node: Node; text: string }[] = []
      while (walker.nextNode()) segments.push({ node: walker.currentNode, text: walker.currentNode.textContent || '' })
      const total = segments.reduce((length, part) => length + part.text.length, 0)
      const started = performance.now()
      const draw = (now: number) => {
        const elapsed = now - started
        let visible = copy.typing ? Math.floor(elapsed / copy.typing) : total
        const finished = visible >= total
        for (const { node, text } of segments) {
          node.textContent = text.slice(0, Math.max(0, visible))
          visible -= text.length
        }
        if (copy.autoScroll) card.scrollTop = Math.min(card.scrollHeight - card.clientHeight, elapsed / 42)
        if (!finished || copy.autoScroll && card.scrollTop < card.scrollHeight - card.clientHeight - 1) {
          this.letterFrame = requestAnimationFrame(draw)
        }
      }
      this.letterFrame = requestAnimationFrame(draw)
    }
    const egg = this.activeEgg
    if (egg && egg.after !== 'stay') this.eventTimer = window.setTimeout(() => this.finishEgg(egg, true), 4500)
  }

  private eligible(egg: Egg) {
    return egg.enabled && (egg.condition === 'none' || this.heard.has(egg.condition))
      && (!egg.limit || (this.plays.get(egg.id) ?? 0) < egg.limit)
  }

  private triggerEgg(trigger: Egg['trigger'], key?: string) {
    const egg = this.config.studio?.gifts.find(item => item.trigger === trigger && this.eligible(item)
      && (trigger !== 'gesture' || item.gesture === key) && (trigger !== 'keyboard' || item.shortcut === key))
    if (!egg) return false
    this.playEgg(egg)
    return true
  }

  private playEgg(egg: Egg) {
    this.plays.set(egg.id, (this.plays.get(egg.id) ?? 0) + 1)
    if (egg.kind === 'heart') this.heart(false, egg)
    else if (egg.kind === 'meteor') {
      this.clearFocus()
      this.stage.meteor()
      this.audio.sound('meteor')
      if (egg.text) this.notify(egg.text)
      this.eventTimer = window.setTimeout(() => this.finishEgg(egg, false), (egg.duration || 2.4) * 1000)
    } else if (egg.kind === 'album') {
      this.openAlbum()
      if (egg.text) this.notify(egg.text)
      if (egg.after !== 'stay') this.eventTimer = window.setTimeout(() => this.finishEgg(egg, true), (egg.duration || 4) * 1000)
    } else this.openBox(egg)
    if (egg.audio && !egg.timeline.some(cue => cue.kind === 'music')) this.audio.playClip(egg.audio)
    for (const cue of egg.timeline) {
      this.cueTimers.add(window.setTimeout(() => {
        this.inCue = true
        try {
          switch (cue.kind) {
            case 'text': if (cue.text) this.notify(cue.text); break
            case 'music': if (egg.audio) this.audio.playClip(egg.audio); break
            case 'camera': this.stage.zoom(cue.zoom); break
            case 'heart': this.heart(false, egg); break
            case 'meteor': this.stage.meteor(); this.audio.sound('meteor'); break
            case 'tree': this.scatter(false); break
            case 'scatter': this.scatter(true); break
          }
        } finally { this.inCue = false }
      }, cue.at * 1000))
    }
  }

  private stopCues() {
    this.cueTimers.forEach(timer => clearTimeout(timer))
    this.cueTimers.clear()
  }

  private finishEgg(egg: Egg, close: boolean) {
    if (close) this.clearFocus()
    if (egg.after !== 'stay') this.scatter(egg.after === 'scatter')
    const ending = this.config.studio?.copy.ending
    if (ending) this.notify(ending)
  }

  private async updateMemories(photos: Memory[]) {
    const previous = this.config
    const updated = { ...previous, photos }
    this.config = updated
    this.applyStudioLook(this.state.nextTheme)
    try {
      if (!this.managed) await savePersonal(updated)
    } catch (error) {
      if (this.config === updated) {
        this.config = previous
        this.applyStudioLook(this.state.nextTheme)
      }
      throw error
    }
  }

  private async applySettings(next: Personal) {
    if (!this.managed) await savePersonal(next)
    this.config = next
    this.stage.apply(next)
    this.applyStudioLook(this.state.nextTheme)
    this.audio.configure(next)
    this.gestures.sensitivity = next.sensitivity
    this.gestures.configure(next.studio?.gestures)
    this.showPreview()
    this.clearFocus()
    this.setTheme(themeIndex(next.theme))
    this.wake()
  }

  private setImmersion(on: boolean) {
    this.immersive = on
    this.ui.view.dataset.immersive = String(on)
    this.button('immersion').setAttribute('aria-pressed', String(on))
    this.showPreview()
    this.wake()
    if (on) element(this.ui.view, '.restore').focus({ preventScroll: true })
    else this.button('immersion').focus({ preventScroll: true })
  }

  private async fullscreen() {
    try {
      if (document.fullscreenElement) await document.exitFullscreen()
      else if (this.ui.view.requestFullscreen) await this.ui.view.requestFullscreen()
      else throw new Error('unavailable')
    } catch {
      this.notify('此浏览器无法进入全屏。可以使用沉浸模式隐藏界面。')
    }
  }

  private showPreview() {
    const on = this.cameraState === 'on' && this.config.cameraPreview && !this.immersive
    this.ui.preview.hidden = !on
    this.tracker?.setPreview(on)
    if (this.cameraState !== 'on' || this.immersive) {
      this.gestureHud.hidden = this.panelGestureHud.hidden = this.gesturePointer.hidden = true
    }
  }

  private showCameraStatus() {
    const node = this.button('camera')
    node.setAttribute('aria-pressed', String(this.cameraState === 'on'))
    const label = this.cameraState === 'loading' ? '取消开启摄像头' : this.cameraState === 'on' ? '关闭摄像头' : '开启摄像头'
    node.classList.toggle('working', this.cameraState === 'loading')
    node.setAttribute('aria-label', label)
    node.title = label
    this.ui.view.dataset.camera = this.cameraState
    this.showPreview()
  }

  private stopCamera(message?: string) {
    this.cameraEpoch++
    this.cameraState = 'off'
    this.tracker?.stop()
    this.showCameraStatus()
    if (message) this.notify(message)
  }

  private async camera() {
    if (this.cameraState !== 'off') { this.stopCamera(); return }
    if (this.config.studio?.gestures.enabled === false) {
      this.notify('当前作品已停用手势，仍可通过鼠标、触屏和键盘操作。')
      return
    }
    if (!window.isSecureContext) {
      this.notify('请在 HTTPS 或本机预览地址中开启摄像头。')
      return
    }
    if (!navigator.mediaDevices?.getUserMedia) {
      this.notify('当前浏览器未提供摄像头访问。请用 Chrome 或 Edge 打开同一地址。')
      return
    }
    const token = ++this.cameraEpoch
    let stage: CameraStartupStage = 'script'
    this.cameraState = 'loading'
    this.showCameraStatus()
    this.audio.prime()
    try {
      const { HandTracker: Tracker } = await import('../gestures/tracker')
      if (token !== this.cameraEpoch) return
      this.tracker ??= new Tracker(this.ui.video, this.ui.debug, this.ui.gesture, this.gestures,
        (frame) => this.gestureFeedback(frame), (message) => this.stopCamera(message))
      this.tracker.configure(this.config.studio?.gestures)
      const running = await this.tracker.start((step) => { stage = step })
      if (token !== this.cameraEpoch || !running) return
      this.cameraState = 'on'
      this.showCameraStatus()
      this.notify('手势已开启 · 张开手掌散开星光')
    } catch (error) {
      if (token !== this.cameraEpoch) return
      this.stopCamera(cameraStartupMessage(stage, error))
      if (stage === 'script' || stage === 'model') console.warn(`手势启动失败（${stage}）`, error)
    }
  }

  private photoAtHand(point: Point) {
    return this.stage.photoAt(point.x * innerWidth, point.y * innerHeight, clamp(Math.min(innerWidth, innerHeight) * .044, 24, 46))
  }

  private gestureFeedback(frame: GestureFrame) {
    if (this.managed === 'preview' && performance.now() - this.telemetryAt > 150) {
      this.telemetryAt = performance.now()
      window.parent.postMessage({ type: 'studio:detection', pose: frame.pose, pending: frame.pending,
        hands: frame.hands.length, score: frame.hands[0]?.score ?? null }, location.origin)
    }
    const active = this.cameraState === 'on' && !this.immersive && !['settings', 'help'].includes(this.panels.kind)
    const inPanel = this.ui.dialog.open
    this.gestureHud.hidden = !active || inPanel
    this.panelGestureHud.hidden = !active || !inPanel
    const point = frame.cursor
    const aiming = active && point && !this.state.focus && !inPanel && this.config.gestures.pinch === 'confirm'
      && this.config.gift.trigger !== 'pinch'
    this.gesturePointer.hidden = !aiming
    let ready = false
    if (aiming) {
      ready = Boolean(this.pinch?.id || this.photoAtHand(point))
      this.gesturePointer.style.translate = `${point.x * 100}vw ${point.y * 100}vh`
      this.gesturePointer.classList.toggle('target', ready)
      this.gesturePointer.classList.toggle('gripped', Boolean(this.pinch?.id))
    }
    if (!active) return
    const hud = inPanel ? this.panelGestureHud : this.gestureHud
    let text = frame.hands.length ? POSE_NAMES[frame.pose] : '等待手部入镜'
    if (frame.pending) text = `${POSE_NAMES[frame.pending]} · 再保持一下`
    if (frame.rotating) text = '平移手掌 · 旋转'
    if (this.pinch?.id || this.pinch?.scope) text = this.pinch.moved ? '捏住移动 · 拖动' : '捏合 · 松开确认'
    else if (ready && !frame.pending) text = '已对准照片 · 捏合选中'
    const label = hud.lastElementChild!
    if (label.textContent !== text) label.textContent = text
    hud.classList.toggle('recognized', frame.pose !== 'idle' && !frame.pending)
  }

  private gesture(gesture: Gesture, point: Point) {
    if (this.panels.kind === 'settings' || this.panels.kind === 'help') return
    this.wake()
    const action = this.config.gestures[gesture]
    const egg = !this.state.focus && this.triggerEgg('gesture', gesture)
    if (this.managed === 'preview' && (egg || action !== 'none')) window.parent.postMessage({
      type: 'studio:trigger', gesture, action: egg ? '彩蛋' : action,
    }, location.origin)
    if (egg) return
    if (gesture === 'pinch' && action === 'confirm' && this.config.gift.trigger === 'pinch' && !this.state.focus) {
      this.openGift()
      return
    }
    switch (action) {
      case 'scatter': if (!this.state.focus) this.scatter(true); break
      case 'gather': if (!this.state.focus) this.scatter(false); break
      case 'theme': if (!this.state.focus) this.setTheme(((this.state.nextTheme + 1) % 3) as ThemeIndex); break
      case 'album': if (!this.state.focus) this.openAlbum(); break
      case 'wish': if (!this.state.focus || this.state.focus === 'WISH') this.openWish(); break
      case 'heart': if (!this.state.focus) this.heart(gesture === 'heart' && this.config.gift.trigger === 'heart'); break
      case 'gift': if (!this.state.focus) this.openGift(); break
      case 'confirm':
        if (gesture === 'pinch') this.beginPinch(point)
        else if (this.state.focus === 'WISH') this.releaseWish()
        else if (this.state.focus === 'GIFT') this.openRibbon()
        else if (this.state.focus === 'ALBUM') this.album.confirm()
        break
    }
  }

  private beginPinch(point: Point) {
    const scope = this.state.focus
    if (scope === 'HEART' || (scope === 'ALBUM' && this.album.isEditing)) return
    const id = scope ? '' : this.photoAtHand(point) ?? ''
    if (!scope && !id) return
    this.pinch = { point, start: point, id, scope, moved: false }
    if (id) this.stage.grab(id, point.x * innerWidth, point.y * innerHeight)
  }

  private movePinch(point: Point) {
    if (!this.pinch || this.pinch.scope !== this.state.focus || ['help', 'settings'].includes(this.panels.kind)) return
    const current = this.pinch
    if (!current.moved && Math.hypot(point.x - current.start.x, point.y - current.start.y) > .019) current.moved = true
    if (current.moved) {
      if (this.state.focus === 'ALBUM' && !this.album.isEditing) this.album.pan((point.x - current.point.x) * innerWidth, (point.y - current.point.y) * innerHeight)
      else if (!this.state.focus && current.id) this.stage.dragPhoto(point.x * innerWidth, point.y * innerHeight)
    }
    current.point = point
  }

  private endPinch(cancelled: boolean) {
    if (!this.pinch) return
    const { moved, id, scope } = this.pinch
    this.pinch = undefined
    this.stage.releasePhoto()
    if (cancelled || moved || this.state.focus !== scope || ['help', 'settings'].includes(this.panels.kind)) return
    if (scope === 'ALBUM') this.album.confirm()
    else if (scope === 'WISH') this.releaseWish()
    else if (scope === 'GIFT') this.openRibbon()
    else if (id) this.openAlbum(id)
  }

  dispose() {
    this.destroyed = true
    this.backdrop.abort()
    this.clearFocus()
    this.stopCamera()
    window.clearTimeout(this.toastTimer)
    window.clearTimeout(this.idleTimer)
    cancelAnimationFrame(this.raf)
    this.audio.dispose()
    if (this.letterFont) document.fonts.delete(this.letterFont)
    this.stage.dispose()
  }
}
