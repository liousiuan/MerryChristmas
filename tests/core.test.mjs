import assert from 'node:assert/strict'
import { test } from 'node:test'
import { Spring } from '../src/core/math.ts'
import { WorldState } from '../src/core/state.ts'
import { GestureController } from '../src/gestures/controller.ts'
import { classify, HoldFilter, twoHandPose } from '../src/gestures/recognizer.ts'
import { checkedImport, defaults, normalize, safeMedia } from '../src/storage/config.ts'

function advance(state, seconds, dt = 1 / 60) {
  for (let elapsed = 0; elapsed < seconds; elapsed += dt) state.tick(dt, 1, false)
}

test('粒子散开、反向聚合和活动状态持续变化', () => {
  const state = new WorldState(2)
  assert.equal(state.mode, 'TREE')
  state.wantsScatter = true
  advance(state, .28)
  const during = state.spread
  assert.ok(during > .15 && during < .90)
  state.wantsScatter = false
  assert.equal(state.spread, during)
  assert.equal(state.mode, 'GATHERING')
  advance(state, 1.8)
  assert.equal(state.mode, 'TREE')
  state.focus = 'HEART'
  advance(state, 1.65)
  assert.equal(state.mode, 'HEART')
  assert.ok(state.heart > .95)
  state.focus = null
  advance(state, 2)
  assert.ok(state.heart < .02)
})

test('主题重定向从已有混合值继续，并回到最新目标', () => {
  const state = new WorldState(2)
  state.switchTheme(0)
  advance(state, .75)
  assert.equal(state.mode, 'TRANSITION')
  assert.ok(state.weights[0] > 0 && state.weights[2] > 0)
  const during = [...state.weights]
  state.switchTheme(1)
  assert.deepEqual(state.weights, during)
  advance(state, .40)
  state.switchTheme(2)
  advance(state, 3)
  assert.equal(state.theme, 2)
  assert.deepEqual(state.weights, [0, 0, 1])
  assert.equal(state.mode, 'TREE')
})

test('临界阻尼在帧率变化时维持相同轨迹', () => {
  const fast = new Spring(), slow = new Spring()
  for (let n = 0; n < 60; n++) fast.step(1, 4, 1 / 60)
  for (let n = 0; n < 12; n++) slow.step(1, 4, 1 / 12)
  assert.ok(Math.abs(fast.value - slow.value) < 1e-10)
})

function hand(extended, thumb = 'folded') {
  const p = (x, y, z = 0) => ({ x, y, z })
  const points = [p(.5, .75), p(.429, .63), p(.403, .57), p(.421, .569), p(.46, .59)]
  const xs = [.422, .491, .553, .61]
  const ys = [.515, .492, .51, .546]
  for (let index = 0; index < xs.length; index++) {
    const x = xs[index], y = ys[index]
    if (extended[index]) points.push(p(x,y), p(x,y-.070), p(x,y-.124), p(x,y-.175))
    else points.push(p(x,y), p(x,y-.057), p(x+.001,y-.037,.035), p(x-.002,y+.052,.023))
  }
  if (thumb === 'out') points.splice(1, 4, p(.416,.638), p(.377,.583), p(.334,.542), p(.29,.503))
  if (thumb === 'up') points.splice(1, 4, p(.414,.65), p(.392,.551), p(.397,.455), p(.401,.375))
  if (thumb === 'pinch') points[4] = p(points[8].x-.011, points[8].y+.016)
  return points
}

test('单手姿态、缩放不变性、镜像和连续帧去抖', () => {
  const cases = [
    ['open', [1, 1, 1, 1], 'out'],
    ['fist', [0, 0, 0, 0]],
    ['rock', [1, 0, 0, 1]],
    ['point', [1, 0, 0, 0]],
    ['pinch', [1, 0, 0, 0], 'pinch'],
    ['thumb', [0, 0, 0, 0], 'up'],
  ]
  for (const [expected, fingers, thumb] of cases) {
    const original = hand(fingers, thumb)
    assert.equal(classify(original), expected)
    assert.equal(classify(original.map(({ x, y, z }) => ({ x: .84 - x * .68, y: y * .68 + .15, z: z * .68 }))), expected)
  }
  assert.equal(classify([]), 'idle')
  const filter = new HoldFilter()
  assert.equal(filter.update('open', 0, .55), undefined)
  assert.equal(filter.update('rock', 60, .55), undefined)
  assert.equal(filter.update('open', 145, .55), undefined)
  assert.equal(filter.update('open', 220, .55), undefined)
  assert.equal(filter.update('open', 400, .55), 'open')
  assert.equal(filter.update('open', 1800, .55), undefined)
  for (const time of [1850, 1930, 2020]) filter.update('idle', time, .55)
  assert.equal(filter.current, 'idle')
  for (const time of [2075, 2160, 2340]) filter.update('open', time, .55)
  assert.equal(filter.current, 'open')
})

test('侧面点赞优先采用画面中竖起的拇指，避免误判成摇滚手势', () => {
  const thumb = hand([0, 0, 0, 0], 'up')
  const misleadingWorld = hand([1, 0, 0, 1]).map(({ x, y, z }) => ({ x: x * .36, y: y * .36, z: z * .36 }))
  assert.equal(classify(thumb, 1, .55, 'idle', misleadingWorld), 'thumb')
})

test('双手心形与其他双手缩放姿态可区分', () => {
  const left = hand([1, 1, 1, 1], 'out').map(({ x,y,z }) => ({ x: x - .16, y, z }))
  Object.assign(left[4], { x: .496, y: .56 })
  Object.assign(left[8], { x: .494, y: .395 })
  Object.assign(left[6], { x: .431, y: .37 })
  const right = left.map(({ x, y, z }) => ({ x: 1 - x, y, z }))
  assert.equal(twoHandPose(right, left), 'heart')
  const open = hand([1, 1, 1, 1], 'out')
  assert.equal(twoHandPose(moved(open, -.19), moved(open, .19)), 'zoom')
  const fist = hand([0, 0, 0, 0])
  assert.equal(twoHandPose(moved(fist, -.19), moved(fist, .19)), 'idle')
})

function moved(points, dx, dy = 0) {
  return points.map(point => ({ ...point, x: point.x + dx, y: point.y + dy }))
}

function controlled() {
  const events = []
  const actions = ['pose', 'rotate', 'zoom', 'swipe', 'pinchMove', 'pinchEnd']
  const controller = new GestureController(Object.fromEntries(actions.map(name => [name, (value) => events.push([name, value])])))
  const step = (now, ...points) => controller.frame(points.map(points => ({ points })), 1, now)
  const values = name => events.filter(event => event[0] === name).map(event => event[1])
  return { step, values }
}

test('掌形平移触发旋转，停住的张掌只触发一次散开', () => {
  const palm = hand([1, 1, 1, 1], 'out')
  const moving = controlled(), still = controlled()
  for (let i = 0; i < 12; i++) {
    moving.step(i * 52, moved(palm, i * .018))
    still.step(i * 52, moved(palm, i % 2 * .002))
  }
  assert.ok(moving.values('rotate').length >= 3)
  assert.deepEqual(moving.values('pose'), [])
  assert.deepEqual(still.values('pose'), ['open'])
})

test('捏合保留松紧容差，短暂丢帧不误松手，离开取景框取消选中', () => {
  const pinched = hand([1, 0, 0, 0], 'pinch')
  const loosened = moved(pinched, 0)
  loosened[4].x -= .075
  assert.notEqual(classify(loosened), 'pinch')
  assert.equal(classify(loosened, 1, .55, 'pinch'), 'pinch')

  const held = controlled()
  for (const now of [0, 55, 110, 165]) held.step(now, pinched)
  held.step(220)
  held.step(275, loosened)
  held.step(330, pinched)
  assert.deepEqual(held.values('pose'), ['pinch'])
  assert.deepEqual(held.values('pinchEnd'), [])
  held.step(595)
  held.step(650)
  assert.deepEqual(held.values('pinchEnd'), [true])

  const released = controlled()
  for (const now of [0, 55, 110, 165]) released.step(now, pinched)
  for (const now of [220, 275, 330]) released.step(now, hand([1, 0, 0, 0]))
  assert.deepEqual(released.values('pinchEnd'), [false])
})

test('单食指横拨只翻一页，回到起点可以再次拨动', () => {
  const finger = hand([1, 0, 0, 0])
  const controller = controlled()
  for (const now of [0, 60, 120, 180, 240, 300]) controller.step(now, finger)
  for (const now of [360, 420, 480, 540, 600, 750, 900]) controller.step(now, moved(finger, .14))
  for (const now of [960, 1020, 1080, 1140]) controller.step(now, finger)
  assert.deepEqual(controller.values('swipe'), [1])
  for (const now of [1200, 1260, 1320, 1380]) controller.step(now, moved(finger, -.14))
  assert.deepEqual(controller.values('swipe'), [1, -1])
  assert.deepEqual(controller.values('pose'), ['point'])
})

test('双掌的间距缓慢变化仍可缩放，双拳不触发动作', () => {
  const controller = controlled()
  const palm = hand([1, 1, 1, 1], 'out'), fist = hand([0, 0, 0, 0])
  for (let i = 0; i < 7; i++) controller.step(i * 56, moved(fist, -.16), moved(fist, .16))
  assert.deepEqual(controller.values('zoom'), [])
  assert.deepEqual(controller.values('pose'), [])
  for (let i = 0; i < 15; i++) controller.step(400 + i * 56, moved(palm, -.16 - i * .0017), moved(palm, .16 + i * .0017))
  assert.ok(controller.values('zoom').length >= 2)
  assert.ok(controller.values('zoom').every(value => value < 0))
})

test('配置解析保留媒体、过滤不安全链接与恢复缺失项', () => {
  assert.equal(defaults().photos.length, 12)
  const result = checkedImport(JSON.stringify({
    version: 1, theme: 'aurora', volume: 2, quality: '__proto__', recipient: '冬日旅人',
    photos: [{ id: 'cabin', src: 'assets/photos/winter-01.webp', title: '回忆' }, { src: 'javascript:alert(1)' }],
    gestures: { open: 'none', fist: 'fake' },
  }))
  assert.equal(result.theme, 'aurora')
  assert.equal(result.volume, 1)
  assert.equal(result.quality, 'auto')
  assert.equal(result.photos.length, 1)
  assert.deepEqual([result.gestures.open, result.gestures.fist], ['none', 'gather'])
  assert.equal(normalize({ photos: [] }).photos.length, 0)
  assert.equal(safeMedia('assets/../no.png', 'image'), '')
  assert.equal(safeMedia('assets/photos/我的 照片.webp', 'image'), 'assets/photos/我的 照片.webp')
  assert.throws(() => checkedImport('{}'), /version/)
})
