export const TAU = Math.PI * 2

export function clamp(value: number, min = 0, max = 1) {
  return Math.min(max, Math.max(min, value))
}

export function mix(from: number, to: number, t: number) {
  return from + (to - from) * t
}

export function damp(value: number, target: number, speed: number, dt: number) {
  return mix(value, target, 1 - Math.exp(-speed * dt))
}

export function smoothstep(start: number, end: number, value: number) {
  const t = clamp((value - start) / (end - start))
  return t * t * (3 - 2 * t)
}

export function randomSource(seed: number) {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0
    let n = Math.imul(seed ^ (seed >>> 15), 1 | seed)
    n ^= n + Math.imul(n ^ (n >>> 7), 61 | n)
    return ((n ^ (n >>> 14)) >>> 0) / 4294967296
  }
}

export class Spring {
  value = 0
  private velocity = 0

  step(target: number, stiffness: number, dt: number) {
    const delta = this.value - target
    const force = this.velocity + stiffness * delta
    const decay = Math.exp(-stiffness * dt)
    this.velocity = (this.velocity - stiffness * force * dt) * decay
    this.value = target + (delta + force * dt) * decay
    return this.value
  }
}
