import { Box3, DirectionalLight, HemisphereLight, PerspectiveCamera, Scene, Vector3, WebGLRenderer } from 'three'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { disposeGroup } from './decorations'

export function showModel(canvas: HTMLCanvasElement, src: string, unavailable: () => void) {
  const scene = new Scene()
  const camera = new PerspectiveCamera(36, 1, .02, 32)
  camera.position.set(1.45, 1.08, 2.8)
  camera.lookAt(0, 0, 0)
  let renderer: WebGLRenderer
  try { renderer = new WebGLRenderer({ canvas, alpha: true, antialias: true }) }
  catch { unavailable(); return () => {} }
  const light = new DirectionalLight('#ffe8c8', 3)
  light.position.set(2, 3, 2)
  scene.add(light, new HemisphereLight('#dcefff', '#263823', 2))
  let stopped = false, animation = 0, angle = 0
  let object: import('three').Object3D | undefined
  const events = new AbortController()
  const reduced = matchMedia('(prefers-reduced-motion: reduce)')
  const resize = () => {
    const width = Math.max(1, canvas.clientWidth), height = Math.max(1, canvas.clientHeight)
    renderer.setPixelRatio(Math.min(devicePixelRatio, 1.5))
    renderer.setSize(width, height, false)
    camera.aspect = width / height
    camera.updateProjectionMatrix()
  }
  const observer = new ResizeObserver(resize)
  observer.observe(canvas)
  resize()
  canvas.addEventListener('pointerdown', event => canvas.setPointerCapture(event.pointerId), { signal: events.signal })
  canvas.addEventListener('pointermove', event => {
    if (canvas.hasPointerCapture(event.pointerId)) angle += event.movementX * .011
  }, { signal: events.signal })
  void new GLTFLoader().loadAsync(src).then(({ scene: model }) => {
    if (stopped) { disposeGroup(model); return }
    const bounds = new Box3().setFromObject(model)
    const extent = bounds.getSize(new Vector3()).length()
    if (!(extent > 0 && Number.isFinite(extent))) { disposeGroup(model); unavailable(); return }
    const center = bounds.getCenter(new Vector3()), fit = 1.6 / extent
    model.scale.multiplyScalar(fit)
    model.position.addScaledVector(center, -fit)
    scene.add(model)
    object = model
    let previous = performance.now()
    const draw = (now: number) => {
      if (stopped) return
      if (!reduced.matches) angle += Math.min(.05, (now - previous) / 1000) * .32
      previous = now
      camera.position.set(2.9 * Math.sin(angle), 1, 2.9 * Math.cos(angle))
      camera.lookAt(0, 0, 0)
      renderer.render(scene, camera)
      animation = requestAnimationFrame(draw)
    }
    animation = requestAnimationFrame(draw)
  }).catch(() => { if (!stopped) unavailable() })
  return () => {
    stopped = true
    cancelAnimationFrame(animation)
    observer.disconnect()
    events.abort()
    if (object) disposeGroup(object)
    renderer.dispose()
  }
}
