import { BufferAttribute, BufferGeometry, CanvasTexture, Group, LineBasicMaterial, LineSegments, Mesh, MeshBasicMaterial, PlaneGeometry, Plane, Raycaster, SRGBColorSpace, Vector2, Vector3 } from 'three'
import type { PerspectiveCamera } from 'three'
import { clamp, smoothstep } from '../core/math'
import type { WorldState } from '../core/state'
import { mediaUrl } from '../storage/config'
import type { Memory } from '../storage/config'
import { crownRadius, CROWN_HEIGHT, TRUNK_FLOOR } from './shape'

const WIDTH = .47
const HEIGHT = .56
const paperColors = { classic: '#f6eddc', gold: '#edc477', frost: '#d9f0fb', rose: '#f2c2cd' }

function paperTexture(entry: Memory) {
  const canvas = document.createElement('canvas')
  canvas.width = 192
  canvas.height = 228
  const brush = canvas.getContext('2d')!
  brush.fillStyle = paperColors[entry.frame ?? 'classic']
  brush.fillRect(0, 0, canvas.width, canvas.height)
  brush.fillStyle = '#374659'
  brush.fillRect(11, 11, 170, 170)
  brush.fillStyle = '#383126'
  brush.font = 'italic 15px Georgia, serif'
  brush.textAlign = 'center'
  brush.fillText(entry.title, 96, 209, 167)
  const texture = new CanvasTexture(canvas)
  texture.colorSpace = SRGBColorSpace
  const photo = new Image()
  photo.crossOrigin = 'anonymous'
  let disposed = false
  photo.onload = () => {
    if (disposed) return
    const source = Math.min(photo.naturalWidth, photo.naturalHeight)
    brush.drawImage(photo, (photo.naturalWidth - source) / 2, (photo.naturalHeight - source) / 2, source, source, 11, 11, 170, 170)
    texture.needsUpdate = true
  }
  photo.src = mediaUrl(entry.src)
  texture.addEventListener('dispose', () => { disposed = true; photo.onload = null })
  return texture
}

interface Mobile {
  id: string
  entry: Memory
  mesh: Mesh<PlaneGeometry, MeshBasicMaterial>
  tree: Vector3
  floating: Vector3
  shift: Vector3
  phase: number
}

export class PhotoMobiles {
  readonly group = new Group()
  selected = ''
  private mobiles: Mobile[] = []
  private geometry = new PlaneGeometry(WIDTH, HEIGHT)
  private line = new LineSegments(new BufferGeometry(), new LineBasicMaterial({ color: '#dbcaac', opacity: .45, transparent: true, depthWrite: false }))
  private ray = new Raycaster()
  private screen = new Vector2()
  private corner = new Vector3()
  private plane = new Plane()
  private dragStart = new Vector3()
  private previousShift = new Vector3()
  private grabbed: Mobile | undefined
  private turn = 0
  private size = 1
  private width = 1

  constructor() {
    this.line.geometry.setAttribute('position', new BufferAttribute(new Float32Array(12 * 6), 3))
    this.line.frustumCulled = false
    this.line.renderOrder = 3
    this.group.add(this.line)
  }

  sync(entries: Memory[]) {
    if (entries.length * 2 > this.line.geometry.attributes.position.count) {
      this.line.geometry.dispose()
      this.line.geometry = new BufferGeometry()
      this.line.geometry.setAttribute('position', new BufferAttribute(new Float32Array(entries.length * 6), 3))
    }
    const old = new Map(this.mobiles.map(entry => [entry.id, entry]))
    this.mobiles = entries.map((entry, index) => {
      const kept = old.get(entry.id)
      old.delete(entry.id)
      const layout = entry.layout
      const phase = index * 2.39996 + .22 + (layout?.angle ?? 0) * Math.PI / 180
      const standard = [.15, .36, .42, .52, .61, .22, .71, .24, .48, .79, .31, .64]
      const h = clamp((entries.length === 12 ? standard[index] : .12 + .73 * (index + .5) / entries.length)
        + (layout?.height ?? 0) / CROWN_HEIGHT, .02, .96)
      const radius = Math.max(.08, crownRadius(h) * 1.08 + .08 + (layout?.radius ?? 0))
      const tree = new Vector3(Math.cos(phase) * radius, TRUNK_FLOOR + CROWN_HEIGHT * h, Math.sin(phase) * radius)
      if (layout?.mode === 'manual') {
        tree.set(layout.x, layout.y + layout.height, layout.z).applyAxisAngle(Y, layout.angle * Math.PI / 180)
        const distance = Math.hypot(tree.x, tree.z)
        const scale = Math.max(.025, distance + layout.radius) / Math.max(.025, distance)
        tree.x *= scale
        tree.z *= scale
      }
      const floating = new Vector3(Math.cos(phase) * (2.25 + Math.min(index, 13) * .27),
        Math.sin(phase * 1.3) * 2.57 + .26, Math.sin(phase + .4) * 2.15)
      if (kept) {
        if (kept.entry.src !== entry.src || kept.entry.title !== entry.title || kept.entry.frame !== entry.frame) {
          kept.mesh.material.map?.dispose()
          kept.mesh.material.map = paperTexture(entry)
        }
        Object.assign(kept, { phase, tree, floating, entry })
        return kept
      }
      const mesh = new Mesh(this.geometry, new MeshBasicMaterial({
        map: paperTexture(entry), transparent: true, depthWrite: true, alphaTest: .015,
      }))
      mesh.userData.photoId = entry.id
      mesh.renderOrder = 3
      this.group.add(mesh)
      return { id: entry.id, entry, mesh, tree, floating, phase, shift: new Vector3() }
    })
    for (const removed of old.values()) {
      this.group.remove(removed.mesh)
      removed.mesh.material.map?.dispose()
      removed.mesh.material.dispose()
    }
  }

  update(state: WorldState, camera: PerspectiveCamera, turn: number, size: number, reduced: boolean, width = size) {
    this.turn = turn
    this.size = size
    this.width = width
    const t = state.time
    const threads = this.line.geometry.attributes.position
    let thread = 0
    for (const { id, mesh, tree, floating, shift, phase, entry } of this.mobiles) {
      mesh.position.set(tree.x * width, tree.y * size, tree.z * width).applyAxisAngle(Y, -turn)
      mesh.position.y += TRUNK_FLOOR * (1 - size)
      const front = smoothstep(-.50, .93, mesh.position.z)
      const drift = reduced ? 0 : Math.sin(t * .63 + phase) * .16 * (entry.layout?.amplitude ?? 1)
      const roam = smoothstep(0, 1, state.spread)
      this.corner.copy(floating)
      this.corner.x *= clamp(camera.aspect / 1.3, .45, 1.45)
      this.corner.y += drift
      this.corner.x += drift * .55
      mesh.position.lerp(this.corner, roam)
      mesh.position.add(shift)
      if (!reduced) mesh.position.y += Math.sin(t * .87 + phase) * .065 * ((entry.layout?.amplitude ?? 1) - 1) * (1 - roam)
      mesh.position.y += roam * (1 - roam) * Math.sin(phase) * .93
      mesh.rotation.set(-.035, .17 * Math.sin(phase + turn * .79), .13 * Math.sin(phase) + (reduced ? 0 : .052 * Math.sin(t + phase))
        + (entry.layout?.rotation ?? 0) * Math.PI / 180)
      mesh.scale.setScalar(size * (.83 + front * .18 + .15 * roam) * (entry.layout?.scale ?? 1))
      mesh.material.opacity = (.055 + front ** .79 * .945 + roam * (1 - front) * .9) * (1 - state.heart * .91) * (1 - state.gift * .74)
      mesh.material.color.setScalar(1 - state.quiet * .56)
      mesh.visible = id !== this.selected && mesh.material.opacity > .12
      if (mesh.visible && front > .38 && roam < .52) {
        const top = mesh.position.y + HEIGHT * mesh.scale.x * .47
        threads.setXYZ(thread++, mesh.position.x, top + .12 * size, mesh.position.z - .06)
        threads.setXYZ(thread++, mesh.position.x, top, mesh.position.z)
      }
    }
    threads.needsUpdate = true
    this.line.geometry.setDrawRange(0, thread)
    this.line.material.opacity = .51 * (1 - state.spread) * (1 - state.heart) * (1 - state.gift)
  }

  rect(id: string, camera: PerspectiveCamera, width: number, height: number): DOMRect | undefined {
    const mesh = this.mobiles.find(mobile => mobile.id === id)?.mesh
    if (!mesh) return
    mesh.updateMatrixWorld()
    const center = this.corner.copy(mesh.position).project(camera)
    const x = (center.x + 1) * width / 2, y = (1 - center.y) * height / 2
    this.corner.set(WIDTH * .5, HEIGHT * .5, 0).applyMatrix4(mesh.matrixWorld).project(camera)
    const w = Math.max(20, Math.abs((this.corner.x + 1) * width - x * 2))
    return new DOMRect(x - w / 2, y - w * .59, w, w * HEIGHT / WIDTH)
  }

  pick(x: number, y: number, width: number, height: number, camera: PerspectiveCamera, radius: number) {
    const visible = this.mobiles.filter(({ mesh }) => mesh.visible)
    this.ray.setFromCamera(this.screen.set(x / width * 2 - 1, 1 - y / height * 2), camera)
    const direct = this.ray.intersectObjects(visible.map(({ mesh }) => mesh))[0]?.object.userData.photoId as string | undefined
    if (direct || radius <= 0) return direct
    let nearest: string | undefined
    for (const { id } of visible) {
      const rect = this.rect(id, camera, width, height)!
      if (rect.right < 0 || rect.left > width || rect.bottom < 0 || rect.top > height) continue
      const distance = Math.hypot(Math.max(rect.left - x, x - rect.right, 0), Math.max(rect.top - y, y - rect.bottom, 0))
      if (distance < radius) {
        radius = distance
        nearest = id
      }
    }
    return nearest
  }

  grab(id: string, x: number, y: number, w: number, h: number, camera: PerspectiveCamera) {
    const mobile = this.mobiles.find(mobile => mobile.id === id)
    if (!mobile) return false
    this.plane.setFromNormalAndCoplanarPoint(Z, mobile.mesh.position)
    this.ray.setFromCamera(this.screen.set(x / w * 2 - 1, 1 - y / h * 2), camera)
    if (!this.ray.ray.intersectPlane(this.plane, this.dragStart)) return false
    this.previousShift.copy(mobile.shift)
    this.grabbed = mobile
    return true
  }

  drag(x: number, y: number, w: number, h: number, camera: PerspectiveCamera) {
    if (!this.grabbed) return
    this.ray.setFromCamera(this.screen.set(x / w * 2 - 1, 1 - y / h * 2), camera)
    if (!this.ray.ray.intersectPlane(this.plane, this.corner)) return
    this.grabbed.shift.copy(this.corner.sub(this.dragStart).add(this.previousShift))
    this.grabbed.shift.x = clamp(this.grabbed.shift.x, -8, 8)
    this.grabbed.shift.y = clamp(this.grabbed.shift.y, -5, 5)
  }

  placement() {
    const item = this.grabbed
    if (!item) return
    this.corner.copy(item.shift).applyAxisAngle(Y, this.turn)
    item.tree.x = clamp(item.tree.x + this.corner.x / this.width, -8, 8)
    item.tree.y = clamp(item.tree.y + this.corner.y / this.size, -1, 12)
    item.tree.z = clamp(item.tree.z + this.corner.z / this.width, -8, 8)
    item.shift.set(0, 0, 0)
    return { id: item.id, x: item.tree.x, y: item.tree.y, z: item.tree.z }
  }

  release() { this.grabbed = undefined }
  dispose() { this.sync([]); this.geometry.dispose(); this.line.geometry.dispose(); this.line.material.dispose() }
}

const Y = new Vector3(0, 1, 0)
const Z = new Vector3(0, 0, 1)
