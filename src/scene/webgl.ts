import {
  ACESFilmicToneMapping, Color, DirectionalLight, HemisphereLight, PerspectiveCamera, Raycaster, Scene, Vector2, WebGLRenderer,
} from 'three'
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js'
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js'
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js'
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js'
import { clamp, damp, mix } from '../core/math'
import type { WorldState } from '../core/state'
import { THEMES } from '../core/themes'
import { mediaUrl, QUALITY, recommendedQuality } from '../storage/config'
import type { Memory, Personal, Quality } from '../storage/config'
import type { Control } from '../studio/model'
import { CrownDecorations, disposeGroup, Gifts, makeGround, Meteors } from './decorations'
import type { Hit, Stage } from './interface'
import { AirParticles, TreeParticles } from './particles'
import { PhotoMobiles } from './photo-mobiles'
import { Sky } from './sky'

const tierNames: Quality[] = ['low', 'medium', 'high', 'ultra']
const terrain = [new Color('#c879a6'), new Color('#429cbd'), new Color('#d1a568')]

export class WebGLStage implements Stage {
  readonly kind = 'webgl'
  private scene = new Scene()
  private camera = new PerspectiveCamera(39, 1, .12, 64)
  private renderer: WebGLRenderer
  private composer?: EffectComposer
  private bloom?: UnrealBloomPass
  private output?: OutputPass
  private sky: Sky
  private ambient = new HemisphereLight('#cee6ff', '#312a55', 2.12)
  private tree = new TreeParticles(150000)
  private air = new AirParticles()
  private crowns = new CrownDecorations()
  private gifts = new Gifts()
  private ground = makeGround()
  private meteors = new Meteors()
  private mobiles = new PhotoMobiles()
  private ray = new Raycaster()
  private pointer = new Vector2()
  private color = new Color()
  private swatch = new Color()
  private resolution = new Vector2()
  private width = 1
  private height = 1
  private pixels = 1
  private turn = -.21
  private manualTurn = -.21
  private tilt = 0
  private zoomFactor = 1
  private cameraShift = 0
  private auto = recommendedQuality()
  private quality: Quality = this.auto
  private checkFrames = 0
  private checkTime = 0
  private checkSince = 0
  private activeContext = true
  private config: Personal
  private lastLook = -1
  private particlePixels = 1

  constructor(private canvas: HTMLCanvasElement, config: Personal, initial: number, private onContext: (lost: boolean) => void) {
    this.config = config
    const context = canvas.getContext('webgl2', { antialias: false, alpha: false, powerPreference: 'high-performance' })
    if (!context) throw new Error('此设备无法启用 WebGL 2')
    this.renderer = new WebGLRenderer({ canvas, context, alpha: false, powerPreference: 'high-performance' })
    this.renderer.toneMapping = ACESFilmicToneMapping
    this.renderer.toneMappingExposure = 1.05
    this.renderer.setClearColor('#0a1428')
    this.sky = new Sky(initial)
    const warm = new DirectionalLight('#ffe2ae', 2.4)
    warm.position.set(-3, 6, 6)
    const rim = new DirectionalLight('#7eb6ff', 1.53)
    rim.position.set(5, 1.4, -4)
    this.scene.add(this.sky.object, this.ground, this.tree.object, this.air.object, this.crowns.group,
      this.gifts.group, this.mobiles.group, this.meteors.object, this.ambient, warm, rim)
    canvas.addEventListener('webglcontextlost', this.contextLost)
    canvas.addEventListener('webglcontextrestored', this.contextRestored)
    this.apply(config)
  }

  get actualQuality() { return this.quality }
  private contextLost = (event: Event) => { event.preventDefault(); this.activeContext = false; this.onContext(true) }
  private contextRestored = () => { this.activeContext = true; this.onContext(false); this.resize() }

  apply(config: Personal) {
    this.config = config
    this.lastLook = -1
    this.quality = config.quality === 'auto' ? this.auto : config.quality
    this.gifts.setType(config.gift.type)
    this.resize()
  }

  memories(entries: Memory[]) { this.mobiles.sync(entries) }

  resize() {
    this.lastLook = -1
    this.width = Math.max(1, this.canvas.clientWidth)
    this.height = Math.max(1, this.canvas.clientHeight)
    this.camera.aspect = this.width / this.height
    const profile = QUALITY[this.quality]
    this.pixels = Math.min(window.devicePixelRatio || 1, profile.ratio)
    this.renderer.setPixelRatio(this.pixels)
    this.renderer.setSize(this.width, this.height, false)
    const mobileScale = clamp(this.height / 780, .77, 1.4)
    this.particlePixels = this.pixels * mobileScale
    this.tree.configure(this.config.particleCount || profile.count, this.config.ribbon, this.particlePixels)
    this.canvas.dataset.particleCount = String(this.config.particleCount || profile.count)
    this.resizeComposer(profile.bloom)
  }

  private resizeComposer(enabled: boolean) {
    if (enabled && !this.composer) {
      this.bloom = new UnrealBloomPass(this.resolution, .43, .62, .83)
      this.composer = new EffectComposer(this.renderer)
      this.output = new OutputPass()
      this.composer.addPass(new RenderPass(this.scene, this.camera))
      this.composer.addPass(this.bloom)
      this.composer.addPass(this.output)
    } else if (!enabled && this.composer) {
      this.disposeComposer()
    }
    if (this.composer) {
      // Composer size has its own pixel ratio. Keep it aligned with the canvas buffer.
      this.composer.setPixelRatio(this.pixels)
      this.composer.setSize(this.width, this.height)
    }
  }

  private disposeComposer() {
    this.bloom?.dispose()
    this.output?.dispose()
    this.composer?.dispose()
    this.composer = this.bloom = this.output = undefined
  }

  tick(state: WorldState, dt: number, beat: number, reduced: boolean) {
    if (!this.activeContext) return
    const look = this.config.studio?.themes[THEMES[state.nextTheme].id]
    const parameter = (key: Control, fallback: number) => {
      const value = look?.params[key]
      return typeof value === 'number' ? value : fallback
    }
    const tint = (key: Control) => {
      const value = look?.params[key]
      return typeof value === 'string' ? value : ''
    }
    if (look && this.lastLook !== state.nextTheme) {
      this.lastLook = state.nextTheme
      const count = parameter('particleCount', 0) || this.config.particleCount || QUALITY[this.quality].count
      this.tree.shape(parameter('layers', 0) || 10, parameter('spirals', 0) || 6.35, parameter('ribbonCount', 0) || 1)
      const drawn = clamp(Math.round(count * parameter('density', 1)), 1000, 150000)
      this.tree.configure(drawn, tint('ribbonColor') || this.config.ribbon, this.particlePixels)
      this.canvas.dataset.particleCount = String(drawn)
      if (typeof look.params.bloom === 'number') this.resizeComposer(look.params.bloom > 0)
      else this.resizeComposer(QUALITY[this.quality].bloom)
    }
    const gift = state.gift
    if (!reduced && !state.focus) this.manualTurn += dt * parameter('rotation', this.config.rotation)
    this.turn = damp(this.turn, this.manualTurn, 7 * parameter('cameraSpeed', 1), dt)
    const tall = this.camera.aspect < .82
    const fit = this.camera.aspect < .58 ? mix(16.55, 14.1, clamp((this.camera.aspect - .4) / .18)) : 13.35
    const size = this.config.treeSize * parameter('treeHeight', 1)
    const width = this.config.treeSize * parameter('crownWidth', 1)
    const scaleDelta = size - 1
    const distance = fit * this.zoomFactor * (1 + .56 * scaleDelta)
    const shift = tall ? 0 : clamp((this.camera.aspect - .87) * .098, 0, .079)
    this.cameraShift = damp(this.cameraShift, mix(shift, tall ? 0 : -.155, gift), 5 * parameter('cameraSpeed', 1), dt)
    this.camera.setViewOffset(this.width, this.height, -this.width * this.cameraShift, -this.height * (tall ? .003 : -.018), this.width, this.height)
    const giftX = this.gifts.center.x
    this.camera.position.set(giftX * gift, .7 + this.tilt * 3.3 - gift * .91, mix(distance, 6.8, gift))
    this.camera.lookAt(giftX * gift, mix(.15 + scaleDelta * 1.12, -.47, gift), 0)
    this.camera.updateMatrixWorld()
    this.tree.update(state, this.turn, size, this.camera.aspect, reduced, beat)
    this.sky.update(state, this.camera.aspect, this.turn, this.quality === 'low', reduced)
    const landscape = look?.params.landscape !== false
    if (look) {
      this.tree.decorate({ width, particle: parameter('particleSize', 1), twinkle: parameter('twinkle', 1),
        radius: parameter('radius', 1), vortex: parameter('vortex', 1), light: parameter('light', 1),
        motion: parameter('turbulence', 1), start: tint('particleColor'), end: tint('particleTop'),
        texture: mediaUrl(look.texture) })
      this.sky.decorate(mediaUrl(look.background), tint('backgroundColor'), parameter('stars', 1), parameter('aurora', 1),
        landscape, parameter('fog', 0), parameter('vortex', 1), state.weights[state.nextTheme])
      this.ambient.intensity = 2.12 * parameter('ambient', 1)
      this.renderer.toneMappingExposure = 1.05 * parameter('exposure', 1)
    }
    this.ground.visible = landscape
    this.air.update(state, this.pixels, this.camera.aspect, parameter(state.nextTheme === 0 ? 'petals' : 'snow', 1))
    this.crowns.update(state, this.turn, size, reduced, width, parameter('starSize', 1), tint('starColor'), parameter('light', 1))
    this.mobiles.update(state, this.camera, this.turn, size, reduced, width)
    this.gifts.update(state, dt * this.config.speed, reduced)
    this.meteors.update(dt, state, reduced)
    this.color.setRGB(0, 0, 0)
    state.weights.forEach((weight, index) => this.color.add(this.swatch.copy(terrain[index]).multiplyScalar(weight)))
    this.ground.material.uniforms.uLight.value.copy(this.color)
    this.ground.material.uniforms.uBrightness.value = (1 - state.quiet * .7) * (1 - state.heart * .65)
    if (this.bloom) {
      this.bloom.strength = ((reduced ? .21 : .44) + gift * .19 + state.quiet * .14) * parameter('bloom', 1)
      this.bloom.threshold = parameter('bloomThreshold', .83)
    }
    if (this.composer) this.composer.render(dt)
    else this.renderer.render(this.scene, this.camera)
    this.adapt(dt, state)
  }

  private adapt(dt: number, state: WorldState) {
    if (this.config.quality !== 'auto' || this.quality === 'low' || state.focus || state.switching || state.age < 3) return
    this.checkTime += dt
    this.checkFrames++
    this.checkSince += dt
    if (this.checkTime < 2.5) return
    if (this.checkFrames / this.checkTime < 27 && this.checkSince > 4.9) {
      this.auto = this.quality = tierNames[tierNames.indexOf(this.quality) - 1]
      this.checkSince = 0
      this.lastLook = -1
      this.resize()
    }
    this.checkTime = this.checkFrames = 0
  }

  rotate(horizontal: number, vertical = 0) {
    this.manualTurn += horizontal
    this.tilt = clamp(this.tilt + vertical, -.45, .45)
  }
  zoom(delta: number) { this.zoomFactor = clamp(this.zoomFactor * Math.exp(delta), .68, 1.57) }

  hit(x: number, y: number): Hit | undefined {
    this.ray.setFromCamera(this.pointer.set(x / this.width * 2 - 1, 1 - y / this.height * 2), this.camera)
    if (this.gifts.group.visible && this.ray.intersectObject(this.gifts.box, true).length) return { type: 'gift' }
    const id = this.photoAt(x, y, 0)
    if (id) return { type: 'memory', id }
  }

  photoAt(x: number, y: number, radius: number) { return this.mobiles.pick(x, y, this.width, this.height, this.camera, radius) }
  photoRect(id: string) { return this.mobiles.rect(id, this.camera, this.width, this.height) }
  selected(id: string) { this.mobiles.selected = id }
  grab(id: string, x: number, y: number) { return this.mobiles.grab(id, x, y, this.width, this.height, this.camera) }
  dragPhoto(x: number, y: number) { this.mobiles.drag(x, y, this.width, this.height, this.camera) }
  releasePhoto() { this.mobiles.release() }
  placement() { return this.mobiles.placement() }
  meteor() { this.meteors.shoot() }
  unwrap(open: boolean) { if (open) this.gifts.open(); else this.gifts.close() }
  giftModel(type: Personal['gift']['type'], url = '') { this.gifts.setType(type, mediaUrl(url)) }

  dispose() {
    this.canvas.removeEventListener('webglcontextlost', this.contextLost)
    this.canvas.removeEventListener('webglcontextrestored', this.contextRestored)
    this.sky.dispose()
    this.tree.disposeTexture()
    this.gifts.disposeModel()
    this.mobiles.dispose()
    disposeGroup(this.scene)
    this.disposeComposer()
    this.renderer.dispose()
  }
}
