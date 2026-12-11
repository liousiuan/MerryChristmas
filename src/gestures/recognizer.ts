import type { Gesture } from '../storage/config.ts'
import { clamp } from '../core/math.ts'

export interface Point { x: number; y: number; z: number }
export interface Hand { points: Point[]; world?: Point[]; score?: number }
export type Pose = Gesture | 'zoom' | 'idle'

export const POSE_NAMES: Record<Pose, string> = {
  open: '张开手掌', fist: '握拳', rock: '摇滚手势', point: '食指指向',
  pinch: '捏合', thumb: '竖起拇指', heart: '双手比心', zoom: '双手缩放', idle: '等待稳定手势',
}

const fingers = [[5, 6, 7, 8], [9, 10, 11, 12], [13, 14, 15, 16], [17, 18, 19, 20]]

function distance(a: Point, b: Point, aspect: number) {
  return Math.hypot((a.x - b.x) * aspect, a.y - b.y, (a.z - b.z) * aspect * .8)
}

function angle(a: Point, b: Point, c: Point, aspect: number) {
  const x1 = (a.x - b.x) * aspect, y1 = a.y - b.y, z1 = (a.z - b.z) * aspect * .8
  const x2 = (c.x - b.x) * aspect, y2 = c.y - b.y, z2 = (c.z - b.z) * aspect * .8
  const length = Math.hypot(x1, y1, z1) * Math.hypot(x2, y2, z2)
  if (length < .00001) return 0
  return Math.acos(clamp((x1 * x2 + y1 * y2 + z1 * z2) / length, -1, 1)) * 180 / Math.PI
}

export function palmScale(hand: Point[], aspect: number) {
  return distance(hand[0], hand[9], aspect) * .64 + distance(hand[5], hand[17], aspect) * .36
}

export function validLandmarks(points?: Point[]): points is Point[] {
  return points?.length === 21 && points.every(({ x, y, z }) => Number.isFinite(x) && Number.isFinite(y) && Number.isFinite(z))
}

function fingerStates(hand: Hand, aspect: number, sensitivity: number) {
  const world = validLandmarks(hand.world) && palmScale(hand.world, 1) > .015
  const points = world ? hand.world! : hand.points
  const units = world ? 1 : aspect
  const screenScale = Math.max(.001, palmScale(hand.points, aspect))
  return fingers.map(([root, p, d, tip]) => {
    const [base, middle, nearTip, end] = [root, p, d, tip].map(index => hand.points[index])
    const screenDistance = (a: Point, b: Point) => Math.hypot((a.x - b.x) * aspect, a.y - b.y)
    const projected = screenDistance(base, end)
    const projectedLength = screenDistance(base, middle) + screenDistance(middle, nearTip) + screenDistance(nearTip, end)
    const joint = angle(points[root], points[p], points[d], units)
    const length = distance(points[root], points[p], units) + distance(points[p], points[d], units) + distance(points[d], points[tip], units)
    const ratio = distance(points[root], points[tip], units) / Math.max(.0001, length)
    if (projected < screenScale * .31) return 'folded'
    if (projected > screenScale * (.75 - sensitivity * .075) && projected > projectedLength * .82) return 'extended'
    if (joint > 148 - sensitivity * 17 && ratio > .81 - sensitivity * .075
      && angle(points[p], points[d], points[tip], units) > 109) return 'extended'
    if (joint < 124 + sensitivity * 10 || ratio < .66 + sensitivity * .075) return 'folded'
    return 'between'
  })
}

export function pinchGap(points: Point[], aspect: number) {
  return distance(points[4], points[8], aspect) / Math.max(.001, palmScale(points, aspect))
}

export function classify(points: Point[], aspect = 1, sensitivity = .55, held: Pose = 'idle', world?: Point[]): Pose {
  if (!validLandmarks(points)) return 'idle'
  const scale = palmScale(points, aspect)
  if (scale < .025) return 'idle'
  const reach = (tip: number, root: number) => distance(points[tip], points[root], aspect) / scale
  const [index, middle, ring, little] = fingerStates({ points, world }, aspect, sensitivity)
  const gap = pinchGap(points, aspect)
  const closedGap = .20 + sensitivity * .13
  if (held === 'pinch' && gap < closedGap + .115) return 'pinch'

  const allCurled = [index, middle, ring, little].every(finger => finger === 'folded')
  const thumbRise = points[2].y - points[4].y
  const upright = thumbRise > scale * .31
    && points[4].y < Math.min(points[5].y, points[9].y) + scale * .10
    && Math.abs(points[4].x - points[2].x) * aspect < thumbRise * 1.32
  const thumbWellAboveFingers = Math.min(...[8, 12, 16, 20].map(tip => points[tip].y)) - points[4].y > scale * .42
  const fingersCompact = fingers.every(([root, , , tip]) =>
    Math.hypot((points[root].x - points[tip].x) * aspect, points[root].y - points[tip].y) < scale * .64)
  // With a side-on fist, obscured fingertips can appear extended in the model's 3D estimate.
  if (upright && (allCurled || (thumbWellAboveFingers && fingersCompact))) return 'thumb'
  if (gap < closedGap && reach(8, 5) > .32 && reach(4, 5) > .35) return 'pinch'
  if ([index, middle, ring, little].every(finger => finger === 'extended')) return 'open'
  if (index === 'extended' && middle === 'folded' && ring === 'folded' && little === 'extended') return 'rock'
  if (index === 'extended' && middle === 'folded' && ring === 'folded' && little === 'folded') return 'point'
  if (allCurled) return 'fist'
  return 'idle'
}

export function twoHandPose(first: Point[], second: Point[], aspect = 1, sensitivity = .55,
  held: Pose = 'idle', worlds?: [Point[] | undefined, Point[] | undefined]): Pose {
  if (!validLandmarks(first) || !validLandmarks(second)) return 'idle'
  const [left, right] = first[0].x < second[0].x ? [first, second] : [second, first]
  const size = (palmScale(left, aspect) + palmScale(right, aspect)) / 2
  const gap = .30 + .22 * sensitivity + (held === 'heart' ? .10 : 0)
  const together = (a: Point, b: Point) => Math.hypot((a.x-b.x)*aspect, a.y-b.y) < size * gap
  const indexAboveThumb = (left[4].y + right[4].y - left[8].y - right[8].y) / 2 > size * .27
  const thumbsInward = (left[4].x - left[0].x) * aspect > size * .12
    && (right[0].x - right[4].x) * aspect > size * .12
  const indexArcs = (left[8].x - left[6].x) * aspect > size * .10
    && (right[6].x - right[8].x) * aspect > size * .10
  if (together(left[4], right[4]) && together(left[8], right[8]) && indexAboveThumb
    && thumbsInward && indexArcs && (right[0].x - left[0].x) * aspect > size * .95) return 'heart'
  const separated = Math.hypot((first[9].x - second[9].x) * aspect, first[9].y - second[9].y) > size * .70
  const openEnough = (points: Point[], world?: Point[]) =>
    fingerStates({ points, world }, aspect, sensitivity).filter(finger => finger === 'extended').length >= (held === 'zoom' ? 3 : 4)
  return separated && openEnough(first, worlds?.[0]) && openEnough(second, worlds?.[1]) ? 'zoom' : 'idle'
}

export class HoldFilter {
  current: Pose = 'idle'
  candidate: Pose = 'idle'
  private count = 0
  private start = 0
  private last = new Map<Pose, number>()

  tuning?: { hold: number; frames: number; cooldown: number }

  update(next: Pose, now: number, sensitivity: number): Pose | undefined {
    if (next !== this.candidate) {
      this.candidate = next
      this.count = 0
      this.start = now
    }
    this.count++
    const automaticDelay = next === 'heart' ? 370 - sensitivity * 120
      : next === 'open' ? 310 - sensitivity * 105
        : next === 'pinch' ? 94 : next === 'idle' ? 145
          : next === 'zoom' ? 115 : 260 - sensitivity * 95
    const gesture = next !== 'idle' && next !== 'zoom'
    const delay = (gesture ? this.tuning?.hold : 0) || automaticDelay
    const minimumFrames = (gesture ? this.tuning?.frames : 0) || (next === 'heart' ? 3 : 2)
    if (next === this.current || this.count < minimumFrames || now - this.start < delay) return
    this.current = next
    if (next === 'idle' || next === 'zoom') return next
    const lastTime = this.last.get(next) ?? -Infinity
    if (now - lastTime < (this.tuning?.cooldown || (next === 'pinch' ? 245 : 450))) return
    this.last.set(next, now)
    return next
  }

  release() {
    this.current = this.candidate = 'idle'
    this.count = 0
  }
}
