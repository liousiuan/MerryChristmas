import type { WorldState } from '../core/state'
import type { Memory, Personal, Quality } from '../storage/config'

export type Hit = { type: 'memory'; id: string } | { type: 'gift' }

export interface Stage {
  kind: 'webgl' | 'canvas'
  actualQuality: Quality
  apply(config: Personal): void
  memories(entries: Memory[]): void
  resize(): void
  tick(state: WorldState, dt: number, beat: number, reduced: boolean): void
  rotate(horizontal: number, vertical?: number): void
  zoom(delta: number): void
  hit(x: number, y: number): Hit | undefined
  photoAt(x: number, y: number, radius: number): string | undefined
  photoRect(id: string): DOMRect | undefined
  selected(id: string): void
  grab(id: string, x: number, y: number): boolean
  dragPhoto(x: number, y: number): void
  releasePhoto(): void
  placement?(): { id: string; x: number; y: number; z: number } | undefined
  meteor(): void
  unwrap(open: boolean): void
  giftModel?(type: Personal['gift']['type'], url?: string): void
  dispose(): void
}
