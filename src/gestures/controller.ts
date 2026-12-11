import { clamp, mix } from '../core/math.ts'
import type { Gesture } from '../storage/config.ts'
import { classify, HoldFilter, palmScale, pinchGap, twoHandPose, validLandmarks } from './recognizer.ts'
import type { Hand, Point, Pose } from './recognizer.ts'

interface InputCallbacks {
  pose: (gesture: Gesture, point: Point) => void
  rotate: (delta: number) => void
  zoom: (delta: number) => void
  swipe: (delta: number) => void
  pinchMove: (point: Point) => void
  pinchEnd: (cancel: boolean) => void
}

export interface GestureFrame {
  hands: Hand[]
  pose: Pose
  pending?: Pose
  cursor?: Point
  rotating: boolean
}

const LOSS_GRACE_MS = 235

const shift = (a: Point, b: Point, amount: number): Point => ({
  x: mix(a.x, b.x, amount), y: mix(a.y, b.y, amount), z: mix(a.z, b.z, amount),
})

export class GestureController {
  sensitivity = .55
  private callbacks: InputCallbacks
  private filter = new HoldFilter()
  private hands: Hand[] = []
  private previous?: Point
  private openAnchor?: Point
  private sweptOpen = false
  private swipeAnchor?: Point
  private swipeLatched = false
  private lastSwipe = -Infinity
  private zoomDistance?: number
  private pinchActive = false
  private separatedAt?: number
  private lastSeen = -Infinity

  constructor(callbacks: InputCallbacks) { this.callbacks = callbacks }
  configure(tuning?: HoldFilter['tuning']) { this.filter.tuning = tuning }

  frame(input: Hand[], aspect: number, now: number): GestureFrame {
    const accepted = input.filter(({ points }) => validLandmarks(points) && palmScale(points, aspect) > .042)
      .slice(0, 2).sort((a, b) => a.points[0].x - b.points[0].x)
    if (!accepted.length) {
      if (now - this.lastSeen > LOSS_GRACE_MS) this.clearTracking()
      this.previous = undefined
      this.zoomDistance = undefined
      return { hands: [], pose: 'idle', rotating: false }
    }

    const before = this.hands
    if (accepted.length !== before.length || now - this.lastSeen > LOSS_GRACE_MS
      || accepted.some((hand, index) => Math.abs(hand.points[0].x - before[index].points[0].x) > .29)) {
      this.clearTracking()
    }
    this.lastSeen = now
    this.hands = accepted.map(({ points, world, score }, index) => {
      const prior = this.hands[index]?.points
      if (!prior) return { points, world, score }
      const motion = Math.hypot(points[9].x - prior[9].x, points[9].y - prior[9].y)
      const amount = clamp(.41 + motion * 7, .41, .81)
      return { points: points.map((point, at) => shift(prior[at], point, amount)), world, score }
    })

    const first = this.hands[0].points
    const second = this.hands[1]?.points
    const next = accepted[1]
      ? twoHandPose(accepted[0].points, accepted[1].points, aspect, this.sensitivity, this.filter.current, [accepted[0].world, accepted[1].world])
      : classify(accepted[0].points, aspect, this.sensitivity, this.pinchActive ? 'pinch' : this.filter.current, accepted[0].world)
    const midpoint = shift(first[4], first[8], .5)
    const pointer = next === 'point' ? first[8] : next === 'pinch' ? midpoint : first[9]
    const screenPalm = palmScale(first, aspect) / aspect

    this.releasePinch(next, now)
    if (next === 'open') {
      this.openAnchor ??= first[9]
      const dx = first[9].x - this.openAnchor.x, dy = first[9].y - this.openAnchor.y
      this.sweptOpen ||= Math.abs(dx) > clamp(screenPalm * .26, .02, .045) && Math.abs(dx) > Math.abs(dy) * .8
    } else {
      this.openAnchor = undefined
      this.sweptOpen = false
    }

    const previousPose = this.filter.current
    const emit = this.filter.update(next, now, this.sensitivity)
    const pose = this.filter.current
    if (previousPose !== pose) {
      this.previous = undefined
      this.zoomDistance = undefined
      this.swipeAnchor = undefined
      this.swipeLatched = false
    }
    if (emit && emit !== 'idle' && emit !== 'zoom' && !(emit === 'open' && this.sweptOpen)) {
      this.pinchActive = emit === 'pinch'
      this.callbacks.pose(emit, pointer)
    }

    if (pose === 'zoom' && next === 'zoom' && second) this.zoom(first[9], second[9], aspect)
    else if (pose === 'open' && next === 'open') {
      const origin = this.previous ?? (this.sweptOpen ? this.openAnchor : undefined)
      const dx = pointer.x - (origin?.x ?? pointer.x)
      if (Math.abs(dx) >= .0016) this.callbacks.rotate(clamp(dx * 4.15, -.24, .24))
    } else if (pose === 'point' && next === 'point') this.swipe(pointer, clamp(screenPalm * .76, .065, .115), now)
    else if (next === 'pinch' && this.pinchActive) this.callbacks.pinchMove(pointer)

    this.previous = pose === next ? pointer : undefined
    const aiming = !second && (next === 'pinch' || next === 'idle' && pinchGap(first, aspect) < .67)
    return {
      hands: this.hands, pose,
      pending: pose !== next && next !== 'idle' ? next : undefined,
      cursor: aiming ? midpoint : undefined,
      rotating: next === 'open' && pose === 'open' && this.sweptOpen,
    }
  }

  private releasePinch(next: Pose, now: number) {
    if (!this.pinchActive || next === 'pinch') {
      this.separatedAt = undefined
      return
    }
    this.separatedAt ??= now
    if (now - this.separatedAt < 50) return
    this.pinchActive = false
    this.callbacks.pinchEnd(false)
    this.filter.release()
  }

  private swipe(point: Point, threshold: number, now: number) {
    this.swipeAnchor ??= point
    const dx = point.x - this.swipeAnchor.x, dy = point.y - this.swipeAnchor.y
    if (this.swipeLatched) {
      if (Math.abs(dx) <= threshold * .38) {
        this.swipeAnchor = point
        this.swipeLatched = false
      }
      return
    }
    if (Math.abs(dy) > threshold * .85 && Math.abs(dy) > Math.abs(dx)) {
      this.swipeAnchor = point
      return
    }
    if (Math.abs(dx) >= threshold && Math.abs(dx) > Math.abs(dy) * 1.35 && now - this.lastSwipe >= 350) {
      this.callbacks.swipe(Math.sign(dx))
      this.lastSwipe = now
      this.swipeLatched = true
    }
  }

  private zoom(first: Point, second: Point, aspect: number) {
    const distance = Math.hypot((first.x - second.x) * aspect, first.y - second.y)
    this.zoomDistance ??= distance
    const change = Math.log(this.zoomDistance / distance)
    if (Math.abs(change) < .024) return
    this.zoomDistance = distance
    this.callbacks.zoom(clamp(change * 1.27, -.094, .094))
  }

  reset() {
    this.clearTracking()
    const tuning = this.filter.tuning
    this.filter = new HoldFilter()
    this.filter.tuning = tuning
    this.lastSeen = this.lastSwipe = -Infinity
  }

  private clearTracking() {
    if (this.pinchActive) this.callbacks.pinchEnd(true)
    this.pinchActive = false
    this.separatedAt = undefined
    this.filter.release()
    this.hands = []
    this.previous = this.openAnchor = this.swipeAnchor = undefined
    this.sweptOpen = this.swipeLatched = false
    this.zoomDistance = undefined
  }
}
