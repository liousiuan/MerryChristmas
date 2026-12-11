import { clamp, damp, Spring } from './math.ts'
import type { ThemeIndex } from './themes.ts'

export type Focus = 'ALBUM' | 'WISH' | 'GIFT' | 'HEART'
export type SceneState = 'TREE' | 'SCATTER' | 'GATHERING' | 'TRANSITION' | Focus
type Transition = 'expand' | 'paint' | 'return'

export class WorldState {
  private spreadSpring = new Spring()
  private heartSpring = new Spring()
  private phase: Transition | null = null
  private phaseTime = 0
  focus: Focus | null = null
  wantsScatter = false
  theme: ThemeIndex
  nextTheme: ThemeIndex
  weights: [number, number, number] = [0, 0, 0]
  quiet = 0
  album = 0
  gift = 0
  time = 0
  age = 0
  timing = { gather: 1, scatter: 1, theme: 1, damping: 1, motion: 1 }

  constructor(theme: ThemeIndex) {
    this.theme = this.nextTheme = theme
    this.weights[theme] = 1
  }

  get spread() { return clamp(this.spreadSpring.value) }
  get heart() { return clamp(this.heartSpring.value) }
  get switching() { return this.phase !== null }

  get mode(): SceneState {
    if (this.focus) return this.focus
    if (this.phase) return 'TRANSITION'
    if (this.wantsScatter) return 'SCATTER'
    return this.spread > 0.025 ? 'GATHERING' : 'TREE'
  }

  switchTheme(next: ThemeIndex) {
    if (next === this.nextTheme) return
    this.nextTheme = next
    this.phase = this.phase === 'paint' ? 'paint' : 'expand'
    this.phaseTime = 0
  }

  tick(dt: number, speed: number, reduced: boolean) {
    this.age += dt
    const step = dt * speed * (reduced ? 1.55 : 1)
    if (!reduced) this.time += dt * speed * this.timing.motion
    const ritual = this.focus === 'WISH' || this.focus === 'GIFT'
    const desiredSpread = this.wantsScatter && !ritual && this.focus !== 'HEART' ? 1 : 0
    const changing = this.phase === 'expand' || this.phase === 'paint'
    const span = changing ? this.timing.theme : desiredSpread ? this.timing.scatter : this.timing.gather
    this.spreadSpring.step(changing ? (reduced ? .65 : 1) : desiredSpread, 5.1 * this.timing.damping, step / span)
    this.heartSpring.step(this.focus === 'HEART' ? 1 : 0, 3.4, step)
    this.quiet = damp(this.quiet, this.focus === 'WISH' ? 1 : 0, 2.9, step)
    this.album = damp(this.album, this.focus === 'ALBUM' ? 1 : 0, 5, step)
    this.gift = damp(this.gift, this.focus === 'GIFT' ? 1 : 0, 2.7, step)
    this.phaseTime += step / this.timing.theme
    if (this.phase === 'expand' && this.phaseTime > 0.59) {
      this.phase = 'paint'
      this.phaseTime = 0
    }
    if (this.phase === 'paint') {
      for (let i = 0; i < 3; i++) {
        this.weights[i] = damp(this.weights[i], i === this.nextTheme ? 1 : 0, 6, step / this.timing.theme)
      }
      if (this.phaseTime > 0.94) {
        this.theme = this.nextTheme
        this.weights = this.weights.map((_, i) => Number(i === this.theme)) as typeof this.weights
        this.phase = 'return'
      }
    }
    if (this.phase === 'return' && Math.abs(desiredSpread - this.spread) < 0.027) this.phase = null
  }
}
