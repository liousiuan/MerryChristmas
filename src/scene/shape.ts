import { mix, randomSource, TAU } from '../core/math'

export const TRUNK_FLOOR = -2.74
export const CROWN_HEIGHT = 5.75
export const STAR_HEIGHT = TRUNK_FLOOR + CROWN_HEIGHT + .23

export function crownRadius(height: number) {
  return .055 + 1.99 * (1 - height) ** .88
}

export function treeBuffers(count: number, layers = 10, spirals = 6.35, ribbons = 1) {
  const position = new Float32Array(count * 3)
  const seed = new Float32Array(count * 4)
  const kind = new Float32Array(count)
  const random = randomSource(0x55a4cd)
  for (let i = 0; i < count; i++) {
    const a = random(), b = random(), c = random(), d = random()
    let h: number, radius: number, angle: number, type: number
    if (i % 64 < 5) {
      // The same helix is sampled at different distances from the wire.
      h = mix(.022, .97, a)
      angle = h * TAU * spirals + (b - .5) * .085 + .45 + (i % ribbons) * TAU / ribbons
      radius = crownRadius(h) * mix(1.015, 1.075, c)
      h += (d - .5) * .006 + Math.sin(angle + .6) * .0105
      type = i % 64 === 0 ? 2 : 1
    } else if (i % 64 < 8) {
      // Sparser fairy lights sit near outward-facing branch tips.
      h = a ** 1.42 * .99
      radius = crownRadius(h) * mix(.66, 1.05, b)
      angle = c * TAU
      type = 2
    } else {
      const tier = Math.min(layers - 1, Math.floor(a ** 1.55 * layers))
      const base = tier / layers
      const tip = b ** .52
      const spokeCount = Math.max(6, 22 - tier)
      const spoke = Math.floor(c * spokeCount)
      const branchAngle = spoke / spokeCount * TAU + tier * 2.39996
      const lobe = 1 + .115 * Math.sin(spoke * 2.45 + tier)
      h = base + (1 - tip) * .080 + .032 * (d - .5) + .016 * Math.sin(tip * 14 + spoke)
      radius = crownRadius(base) * mix(.12, 1.005, tip) * lobe
      angle = branchAngle + (random() - .5) * mix(.48, .115, tip)
      radius *= mix(.8, 1.085, random())
      type = 0
    }
    position.set([Math.cos(angle) * radius, TRUNK_FLOOR + h * CROWN_HEIGHT, Math.sin(angle) * radius], i * 3)
    seed.set([a, b, c, d], i * 4)
    kind[i] = type
  }
  return { position, seed, kind }
}
