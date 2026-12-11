import { clamp, mix, randomSource, smoothstep } from '../core/math'
import type { WorldState } from '../core/state'
import { mediaUrl } from '../storage/config'
import type { Memory, Personal } from '../storage/config'
import type { Hit, Stage } from './interface'
import { STAR_HEIGHT, treeBuffers } from './shape'

interface Card { id: string; photo: HTMLImageElement; rect: DOMRect; offset: [number, number]; layout?: Memory['layout'] }

export class CanvasStage implements Stage {
  readonly kind = 'canvas'
  readonly actualQuality = 'low'
  private ctx: CanvasRenderingContext2D
  private width = 1
  private height = 1
  private turn = -.21
  private scale = 1
  private buffers = treeBuffers(5200)
  private remembered: Card[] = []
  private chosen = ''
  private opening = false
  private star = 0
  private giftRect = new DOMRect()
  private grabInfo?: { entry: Card; dx: number; dy: number }
  private seeds = Array.from({ length: 80 }, randomSource(5791))

  constructor(private canvas: HTMLCanvasElement, private config: Personal) {
    this.ctx = canvas.getContext('2d', { alpha: true })!
    this.resize()
  }

  apply(config: Personal) { this.config = config }
  memories(entries: Memory[]) {
    this.remembered = entries.map(({ id, src, layout }) => {
      const photo = new Image()
      photo.crossOrigin = 'anonymous'
      photo.src = mediaUrl(src)
      return { id, photo, rect: new DOMRect(), offset: [0, 0], layout }
    })
  }

  resize() {
    this.width = this.canvas.width = Math.max(1, this.canvas.clientWidth)
    this.height = this.canvas.height = Math.max(1, this.canvas.clientHeight)
  }

  tick(state: WorldState, dt: number, beat: number, reduced: boolean) {
    const c = this.ctx
    c.clearRect(0, 0, this.width, this.height)
    if (!state.focus && !reduced) this.turn += dt * this.config.rotation
    const spread = state.spread
    const amount = Math.min(this.height / 9.5, this.width / 5.7) * this.scale * this.config.treeSize
    const midX = this.width * (this.width / this.height > 1.05 ? .565 : .5)
    const midY = this.height * .50
    const sine = Math.sin(this.turn), cosine = Math.cos(this.turn)
    const theme = state.weights.indexOf(Math.max(...state.weights))
    const palette = [['#ec94bc', '#ffdfef', '#c965af'], ['#47a6df', '#c6fbff', '#54e7be'], ['#2f9a5b', '#ffe4a3', '#8fc389']][theme]
    for (let i = 0; i < this.seeds.length - 2; i += 3) {
      c.fillStyle = palette[1]
      c.globalAlpha = .22 + .24 * this.seeds[i + 1]
      const x = this.seeds[i] * this.width
      const y = (this.seeds[i + 1] * this.height + state.time * (7 + this.seeds[i + 2] * 11)) % this.height
      c.fillRect(x, y, 1.3 + this.seeds[i + 2], 1.3 + this.seeds[i + 2])
    }
    const { position, seed, kind } = this.buffers
    for (let i = 0; i < kind.length; i++) {
      const n = i * 3, r = i * 4
      const h = position[n + 1], x = position[n] * cosine - position[n + 2] * sine
      const z = position[n] * sine + position[n + 2] * cosine
      const depth = 1 + z * .046
      const a = seed[r + 2] * Math.PI * 2
      const drift = Math.sin(state.time * .58 + a)
      const tx = seed[r] * 1.12 - .05, ty = seed[r + 1]
      const t = smoothstep(seed[r] * .23, .78 + seed[r + 1] * .20, spread)
      let px = mix(midX + x * amount * depth, this.width * tx + drift * 35, t)
      let py = mix(midY - h * amount * depth, this.height * ty + drift * 21, t)
      if (state.heart > .01) {
        const volume = seed[r + 1] ** .40
        px = mix(px, midX + 2.55 * Math.sin(a) ** 3 * volume * amount, state.heart)
        py = mix(py, midY - .167 * (13*Math.cos(a)-5*Math.cos(2*a)-2*Math.cos(3*a)-Math.cos(4*a)) * volume * amount, state.heart)
      }
      const size = clamp((.66 + seed[r + 3] * 1.05 + kind[i] * .47) * depth * (1 + .18 * beat), .65, 3.8)
      c.globalAlpha = (.26 + .46 * seed[r + 3]) * (1 - state.quiet * .54)
      c.fillStyle = state.heart > .4 ? '#ff99ab' : kind[i] > 0 ? (this.config.ribbon || palette[1]) : palette[i % 3 ? 0 : 2]
      c.fillRect(px - size * .5, py - size * .5, size, size)
    }
    c.globalAlpha = 1 - clamp(spread + state.heart)
    const starY = midY - STAR_HEIGHT * amount
    const glow = c.createRadialGradient(midX, starY, 0, midX, starY, amount * .74)
    glow.addColorStop(0, palette[1])
    glow.addColorStop(1, '#ffffcc00')
    c.fillStyle = glow
    c.fillRect(midX - amount, starY - amount, amount * 2, amount * 2)
    c.fillStyle = '#fff1bf'
    c.beginPath()
    for (let i = 0; i < 10; i++) {
      const a = -Math.PI * .5 + i * Math.PI / 5, radius = amount * (i % 2 ? .13 : .28)
      c.lineTo(midX + Math.cos(a) * radius, starY + Math.sin(a) * radius)
    }
    c.fill()
    c.globalAlpha = 1
    this.cards(state, midX, midY, amount)
    this.drawGift(state, midX, midY, amount)
    if (this.star > 0) {
      this.star = Math.max(0, this.star - dt * .68)
      const x = mix(this.width * .085, this.width * .9, this.star)
      const y = mix(this.height * .38, this.height * .13, this.star)
      c.strokeStyle = '#fff1b6'
      c.globalAlpha = Math.sin(this.star * Math.PI)
      c.lineWidth = 2
      c.beginPath()
      c.moveTo(x, y)
      c.lineTo(x + this.width * .11, y - this.height * .034)
      c.stroke()
      c.globalAlpha = 1
    }
  }

  private cards(state: WorldState, midX: number, midY: number, amount: number) {
    this.remembered.forEach((card, index) => {
      const manual = card.layout?.mode === 'manual' ? card.layout : undefined
      const phase = index * 2.39996 + this.turn + (card.layout?.angle ?? 0) * Math.PI / 180
      const front = Math.sin(phase)
      const count = this.remembered.length
      const tier = (index + .5) / count
      const radius = count <= 12 ? 1.88 - index * .1 : 1.85 - tier * 1.55
      const height = count <= 12 ? 2.16 - index * .38 : 2.3 - tier * 4.8
      const treeX = manual
        ? midX + (manual.x * Math.cos(this.turn) - manual.z * Math.sin(this.turn)) * amount
        : midX + Math.cos(phase) * amount * (radius + (card.layout?.radius ?? 0))
      const treeY = midY + (manual ? -manual.y : height) * amount - (card.layout?.height ?? 0) * amount
      const x = mix(treeX, midX + Math.cos(phase - this.turn) * this.width * .36, state.spread)
      const y = mix(treeY, midY + Math.sin(index * 2.39996) * this.height * .31, state.spread)
      const w = Math.max(20, amount * (.4 + front * .07) * (card.layout?.scale ?? 1))
      card.rect = new DOMRect(x - w / 2 + card.offset[0], y - w / 2 + card.offset[1], w, w * 1.22)
      if (this.chosen === card.id || state.heart > .5) return
      const { x: left, y: top } = card.rect
      const c = this.ctx
      c.globalAlpha = mix(.40 + front * .20, .92, state.spread)
      c.fillStyle = '#f7ead4'
      c.fillRect(left, top, w, w * 1.22)
      if (card.photo.complete && card.photo.naturalWidth) c.drawImage(card.photo, left + 2, top + 2, w - 4, w - 4)
      c.globalAlpha = 1
    })
  }

  private drawGift(state: WorldState, midX: number, midY: number, amount: number) {
    const c = this.ctx
    const x = mix(midX + amount * 1.47, this.width * .44, state.gift)
    const y = mix(midY + amount * 2.58, this.height * .48, state.gift)
    const w = amount * (.54 + state.gift * 1.23)
    this.giftRect = new DOMRect(x - w / 2, y - w, w, w)
    c.globalAlpha = 1 - state.heart
    if (this.opening && state.gift > .2) {
      const glow = c.createRadialGradient(x, y - w * .8, .1, x, y - w * .8, w * 1.5)
      glow.addColorStop(0, '#ffeab8')
      glow.addColorStop(1, '#ffd78200')
      c.fillStyle = glow
      c.fillRect(x - w * 2, y - w * 2.5, w * 4, w * 3.3)
    }
    c.fillStyle = '#872d40'
    c.fillRect(x - w * .5, y - w * .64, w, w * .64)
    c.fillStyle = '#bb5460'
    c.fillRect(x - w * .55, y - w * (this.opening ? .98 : .79), w * 1.1, w * .17)
    c.fillStyle = '#d9ac60'
    c.fillRect(x - w * .07, y - w * .69, w * .14, w * .69)
    c.globalAlpha = 1
  }

  rotate(horizontal: number) { this.turn += horizontal }
  zoom(delta: number) { this.scale = clamp(this.scale * Math.exp(-delta), .6, 1.5) }
  hit(x: number, y: number): Hit | undefined {
    const contains = (r: DOMRect) => x >= r.left && x <= r.right && y >= r.top && y <= r.bottom
    if (contains(this.giftRect)) return { type: 'gift' }
    const id = this.photoAt(x, y, 0)
    if (id) return { type: 'memory', id }
  }
  photoAt(x: number, y: number, radius: number) {
    let nearest: string | undefined
    for (const { id, rect } of this.remembered) {
      if (id === this.chosen || !rect.width) continue
      const distance = Math.hypot(Math.max(rect.left - x, x - rect.right, 0), Math.max(rect.top - y, y - rect.bottom, 0))
      if (distance === 0) return id
      if (distance < radius) { nearest = id; radius = distance }
    }
    return nearest
  }
  photoRect(id: string) { return this.remembered.find(card => card.id === id)?.rect }
  selected(id: string) { this.chosen = id }
  grab(id: string, x: number, y: number) {
    const entry = this.remembered.find(card => card.id === id)
    if (!entry) return false
    this.grabInfo = { entry, dx: x - entry.offset[0], dy: y - entry.offset[1] }
    return true
  }
  dragPhoto(x: number, y: number) {
    if (!this.grabInfo) return
    this.grabInfo.entry.offset = [x - this.grabInfo.dx, y - this.grabInfo.dy]
  }
  releasePhoto() { this.grabInfo = undefined }
  meteor() { this.star = .999 }
  unwrap(open: boolean) { this.opening = open }
  dispose() { this.remembered = []; this.ctx.clearRect(0, 0, this.width, this.height) }
}
