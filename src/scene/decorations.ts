import {
  AdditiveBlending, Box3, BoxGeometry, BufferAttribute, BufferGeometry, CanvasTexture, Color, CylinderGeometry,
  ExtrudeGeometry, Group, IcosahedronGeometry, InstancedMesh, Mesh, MeshBasicMaterial, MeshPhysicalMaterial,
  MeshStandardMaterial, Object3D, OctahedronGeometry, PlaneGeometry, Points, PointsMaterial, ShaderMaterial,
  Shape, SphereGeometry, Sprite, SpriteMaterial, SRGBColorSpace, TorusGeometry, Vector3,
} from 'three'
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js'
import { damp, mix, randomSource, smoothstep, TAU } from '../core/math'
import type { WorldState } from '../core/state'
import type { Personal } from '../storage/config'
import { crownRadius, CROWN_HEIGHT, STAR_HEIGHT, TRUNK_FLOOR } from './shape'

function starGeometry() {
  const shape = new Shape()
  for (let i = 0; i < 10; i++) {
    const angle = Math.PI * .5 + i * Math.PI / 5
    const radius = i % 2 ? .142 : .335
    const x = Math.cos(angle) * radius, y = Math.sin(angle) * radius
    if (i === 0) shape.moveTo(x,y)
    else shape.lineTo(x,y)
  }
  shape.closePath()
  return new ExtrudeGeometry(shape, {
    depth: .046, bevelEnabled: true, bevelSize: .021, bevelThickness: .019, bevelSegments: 2, steps: 1,
  })
}

function glowTexture() {
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = 128
  const ctx = canvas.getContext('2d')!
  const glow = ctx.createRadialGradient(64, 64, 0, 64, 64, 63)
  glow.addColorStop(0, '#ffffff')
  glow.addColorStop(.105, '#ffffffbb')
  glow.addColorStop(.31, '#ffffff42')
  glow.addColorStop(.63, '#ffffff10')
  glow.addColorStop(1, '#ffffff00')
  ctx.fillStyle = glow
  ctx.fillRect(0, 0, 128, 128)
  const texture = new CanvasTexture(canvas)
  texture.colorSpace = SRGBColorSpace
  return texture
}

const ice = new Color('#9cfaff'), pink = new Color('#ffc1e4'), gold = new Color('#ffd187')
const silver = new Color('#c4ecff'), garnet = new Color('#ba192f'), pale = new Color('#ffcd8a')

export class CrownDecorations {
  readonly group = new Group()
  private ornaments = new Group()
  private jewel: Mesh<ExtrudeGeometry, MeshStandardMaterial>
  private halo: Sprite
  private flare: Mesh<PlaneGeometry, ShaderMaterial>
  private dots: InstancedMesh<BufferGeometry, MeshStandardMaterial>
  private crystals: InstancedMesh<BufferGeometry, MeshStandardMaterial>
  private anchor = new Object3D()
  private tint = new Color()
  private blend = new Color()
  private ornamentTint = new Color()
  private points = Array.from({ length: 39 }, (_, i) => {
    const height = .035 + ((i * 17) % 41) / 46
    return { height, angle: i * 2.39996, size: .050 + ((i * 7) % 11) * .0084 }
  })

  constructor() {
    this.jewel = new Mesh(starGeometry(), new MeshStandardMaterial({
      color: gold, emissive: gold, emissiveIntensity: .85, roughness: .24, metalness: .32, transparent: true,
    }))
    this.halo = new Sprite(new SpriteMaterial({
      map: glowTexture(), color: gold, transparent: true, opacity: .7, blending: AdditiveBlending, depthWrite: false,
    }))
    this.halo.renderOrder = 4
    this.flare = new Mesh(new PlaneGeometry(2, 2), new ShaderMaterial({
      uniforms: { uAlpha: { value: 0 }, uColor: { value: new Color() } },
      vertexShader: `
        varying vec2 v;
        void main(){v=uv; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}
      `,
      fragmentShader: `
        varying vec2 v;
        uniform float uAlpha;
        uniform vec3 uColor;
        void main() {
          vec2 p = abs(v*2.-1.);
          float rays = .31 * exp(-p.x*119.-p.y*7.) + .32 * exp(-p.y*100.-p.x*6.) +
            .44 * exp(-length(p)*13.);
          gl_FragColor = vec4(uColor, rays * (1.-smoothstep(.22,1.,length(p))) * uAlpha);
          #include <colorspace_fragment>
        }`,
      depthWrite: false, transparent: true, blending: AdditiveBlending,
    }))
    this.flare.renderOrder = 5

    const bulb = new MeshStandardMaterial({ color: '#fff8ee', roughness: .19, metalness: .40, emissive: '#c32736', emissiveIntensity: .085, transparent: true })
    const crystal = new MeshStandardMaterial({ color: ice, roughness: .13, metalness: .30, emissive: ice, emissiveIntensity: .24, flatShading: true, transparent: true })
    this.dots = new InstancedMesh(new IcosahedronGeometry(1, 2), bulb, this.points.length)
    this.crystals = new InstancedMesh(new OctahedronGeometry(1), crystal, this.points.length)
    this.dots.frustumCulled = this.crystals.frustumCulled = false
    this.ornaments.add(this.dots, this.crystals)
    this.group.add(this.jewel, this.halo, this.flare, this.ornaments)
  }

  update(state: WorldState, turn: number, size: number, reduced: boolean, width = size, starSize = 1, starColor = '', light = 1) {
    const [sakura, aurora, starry] = state.weights
    const show = (1 - smoothstep(.01, .47, state.spread)) * (1 - state.heart)
    this.jewel.visible = this.halo.visible = this.flare.visible = show > .015
    const h = TRUNK_FLOOR + (STAR_HEIGHT - TRUNK_FLOOR) * size
    this.tint.copy(gold).multiplyScalar(starry)
      .add(this.blend.copy(pink).multiplyScalar(sakura)).add(this.blend.copy(ice).multiplyScalar(aurora))
    if (starColor) this.tint.set(starColor)
    const breath = reduced ? 1 : 1 + .065 * Math.sin(state.time * 2.05)
    const glow = (1 + state.quiet * .65) * breath
    this.jewel.material.color.copy(this.tint)
    this.jewel.material.emissive.copy(this.tint)
    this.jewel.material.emissiveIntensity = .92 * glow * light
    this.jewel.material.opacity = show
    this.jewel.position.set(0, h, 0)
    this.jewel.scale.setScalar(size * starSize * (1 + state.quiet * .13))
    this.jewel.rotation.y = .13 + (reduced ? 0 : Math.sin(turn) * .18)
    this.halo.position.set(0, h, .07)
    this.halo.material.color.copy(this.tint)
    this.halo.material.opacity = .68 * show * (1 + state.quiet * .28) * light
    this.halo.scale.setScalar(size * starSize * glow * 2.55)
    this.flare.position.set(0, h, .12)
    this.flare.scale.setScalar(size * starSize * glow)
    this.flare.material.uniforms.uColor.value.copy(this.tint)
    this.flare.material.uniforms.uAlpha.value = show * glow

    this.ornaments.visible = show > .04
    if (!this.ornaments.visible) return
    this.ornaments.rotation.y = -turn
    this.ornaments.scale.set(width, size, width)
    this.ornaments.position.y = TRUNK_FLOOR * (1 - size)
    this.dots.visible = aurora < .99
    this.crystals.visible = aurora > .012
    this.dots.material.opacity = show * (1 - aurora) * (1 - state.quiet * .59)
    this.crystals.material.opacity = show * aurora * (1 - state.quiet * .59)
    this.points.forEach(({ height, angle, size: radius }, i) => {
      const distance = crownRadius(height) * 1.015
      this.anchor.position.set(distance * Math.cos(angle), TRUNK_FLOOR + height * CROWN_HEIGHT, distance * Math.sin(angle))
      this.anchor.rotation.set(state.time * .25 + i, i * .4, -.13)
      this.anchor.scale.set(radius, radius * (1 + aurora * .65), radius)
      this.anchor.updateMatrix()
      this.dots.setMatrixAt(i, this.anchor.matrix)
      this.crystals.setMatrixAt(i, this.anchor.matrix)
      this.ornamentTint.copy(i % 4 === 0 ? pale : garnet).lerp(i % 3 ? pink : silver, sakura)
      this.dots.setColorAt(i, this.ornamentTint)
    })
    this.dots.instanceMatrix.needsUpdate = this.crystals.instanceMatrix.needsUpdate = true
    if (this.dots.instanceColor) this.dots.instanceColor.needsUpdate = true
  }
}

const rounded = (w: number, h: number, d: number) => new RoundedBoxGeometry(w, h, d, 2, .023)
const colored = (color: string, metalness = .25) => new MeshStandardMaterial({ color, roughness: .39, metalness })

function ribbonBand(w: number, h: number, d: number, mat: MeshStandardMaterial) {
  return new Mesh(new BoxGeometry(w, h, d), mat)
}

class Present {
  root = new Group()
  lid = new Group()
  bow = new Group()
  constructor(color: string, ribbon: string) {
    const paper = colored(color), satin = colored(ribbon, .59)
    const body = new Mesh(rounded(.78, .63, .73), paper)
    this.root.add(body)
    for (const side of [-1, 1]) {
      const vertical = ribbonBand(.126, .646, .008, satin)
      vertical.position.z = side * .368
      const across = ribbonBand(.008, .646, .123, satin)
      across.position.x = side * .391
      this.root.add(vertical, across)
    }
    const cover = new Mesh(rounded(.84, .171, .79), paper)
    const lengthwise = ribbonBand(.135, .18, .796, satin)
    const crosswise = ribbonBand(.844, .183, .134, satin)
    this.lid.add(cover, lengthwise, crosswise)
    this.lid.position.y = .34
    for (const side of [-1, 1]) {
      const loop = new Mesh(new TorusGeometry(.128, .029, 7, 22), satin)
      loop.scale.set(1.18, .53, 1.15)
      loop.rotation.set(-.81, 0, .4 * side)
      loop.position.set(side * .13, .083, 0)
      const tail = ribbonBand(.245, .025, .075, satin)
      tail.rotation.y = -.47 * side
      tail.position.set(side * .115, .027, .115)
      this.bow.add(loop, tail)
    }
    const knot = new Mesh(rounded(.107, .075, .095), satin)
    knot.position.y = .078
    this.bow.add(knot)
    this.bow.position.y = .085
    this.lid.add(this.bow)
    this.root.add(this.lid)
  }
}

function buildKeepsake(type: Personal['gift']['type']) {
  const model = new Group()
  if (type === 'image' || type === 'video' || type === 'letter') return model
  const metal = new MeshStandardMaterial({
    color: '#ffc768', roughness: .24, metalness: .65, emissive: '#cc821d', emissiveIntensity: .19,
  })
  const gemstone = new MeshPhysicalMaterial({
    color: type === 'crystal' ? '#b3deff' : '#fff1c0', roughness: .14, metalness: .18,
    emissive: '#b3e5fa', emissiveIntensity: .38, flatShading: true, clearcoat: 1,
  })
  if (type === 'globe') {
    model.add(new Mesh(new SphereGeometry(.325, 32, 20), new MeshPhysicalMaterial({
      color: '#a2dffd', transparent: true, opacity: .33, roughness: .17, metalness: .17, clearcoat: 1, depthWrite: false,
    })))
    const foot = new Mesh(new CylinderGeometry(.24,.29,.12,32), metal)
    foot.position.y = -.30
    model.add(foot)
    const fir = new Mesh(new CylinderGeometry(.015,.128,.22,7), new MeshStandardMaterial({ color: '#408c73', emissive: '#2e7f56', emissiveIntensity: .43 }))
    fir.position.y = -.051
    const snow = new Mesh(new SphereGeometry(.195,16,12), new MeshBasicMaterial({ color: '#e8f6ff' }))
    snow.position.y = -.16
    snow.scale.y = .22
    const star = new Mesh(starGeometry(), metal)
    star.position.y = .098
    star.scale.setScalar(.16)
    model.add(fir, snow, star)
    const r = randomSource(7116)
    const data = Array.from({ length: 225 }, () => (r() - .5) * .365)
    const g = new BufferGeometry().setAttribute('position', new BufferAttribute(new Float32Array(data), 3))
    model.add(new Points(g, new PointsMaterial({ color: '#eafaff', size: .018, transparent: true, opacity: .85 })))
  } else if (type === 'crystal') {
    const gem = new Mesh(new OctahedronGeometry(.29, 0), gemstone)
    gem.scale.y = 1.48
    model.add(gem)
  } else {
    const isRing = type === 'ring'
    const chain = new Mesh(new TorusGeometry(isRing ? .215 : .31, isRing ? .044 : .018, 12, 60), metal)
    const gem = new Mesh(new IcosahedronGeometry(isRing ? .107 : .115, 0), gemstone)
    gem.position.y = isRing ? .25 : -.285
    if (!isRing) chain.scale.set(.85, 1.1, 1)
    model.add(chain, gem)
  }
  return model
}

export function disposeGroup(root: Object3D) {
  root.traverse((child) => {
    if (child instanceof Sprite) {
      child.material.map?.dispose()
      child.material.dispose()
    }
    if (child instanceof Mesh || child instanceof Points) {
      child.geometry.dispose()
      const materials = Array.isArray(child.material) ? child.material : [child.material]
      materials.forEach((material) => {
        material.map?.dispose()
        material.dispose()
      })
    }
  })
}

export class Gifts {
  readonly group = new Group()
  readonly box: Group
  readonly center = new Vector3(1.54, TRUNK_FLOOR + .33, 1.42)
  private position = new Vector3()
  private present = new Present('#822734', '#e9b85c')
  private halo = new Sprite(new SpriteMaterial({ color: '#ffd168', map: glowTexture(), transparent: true, opacity: 0, blending: AdditiveBlending, depthWrite: false }))
  private keepsake = new Group()
  private kind: Personal['gift']['type'] | null = null
  private modelUrl = ''
  private modelEpoch = 0
  private stage = 0
  private isOpen = false
  private burst = new Points(new BufferGeometry(), new PointsMaterial({
    color: '#ffd990', size: .072, transparent: true, blending: AdditiveBlending, depthWrite: false, map: glowTexture(),
  }))
  private rays: [number, number, number][]

  constructor() {
    this.box = this.present.root
    this.box.position.copy(this.center)
    this.box.rotation.y = .36
    this.halo.renderOrder = this.burst.renderOrder = 4
    const small = new Present('#152e48', '#d5c595')
    small.root.position.set(-1.68, TRUNK_FLOOR + .24, 1.41)
    small.root.scale.set(.77,.77,.77)
    small.root.rotation.y = -.42
    const thin = new Present('#284b3d', '#e6ce98')
    thin.root.position.set(-2.12, TRUNK_FLOOR + .18, .9)
    thin.root.scale.set(.59,.57,.59)
    thin.root.rotation.y = .18
    const cube = new Present('#ac8652', '#933548')
    cube.root.position.set(2.06, TRUNK_FLOOR + .2, .86)
    cube.root.scale.setScalar(.59)
    cube.root.rotation.y = -.44
    this.group.add(small.root, thin.root, cube.root, this.box, this.halo, this.keepsake, this.burst)
    const random = randomSource(52)
    this.rays = Array.from({ length: 245 }, () => [random() * TAU, .3 + random() * 2.1, .35 + random() * .7])
    this.burst.geometry.setAttribute('position', new BufferAttribute(new Float32Array(this.rays.length * 3), 3))
    this.burst.frustumCulled = false
    this.burst.visible = false
  }

  setType(type: Personal['gift']['type'], modelUrl = '') {
    if (type === this.kind && modelUrl === this.modelUrl) return
    this.kind = type
    this.modelUrl = modelUrl
    const epoch = ++this.modelEpoch
    this.group.remove(this.keepsake)
    disposeGroup(this.keepsake)
    this.keepsake = buildKeepsake(type)
    this.group.add(this.keepsake)
    if (!modelUrl) return
    void import('three/addons/loaders/GLTFLoader.js').then(({ GLTFLoader }) => {
      return new GLTFLoader().loadAsync(modelUrl)
    }).then(({ scene }) => {
      if (this.modelEpoch !== epoch) { disposeGroup(scene); return }
      const bounds = new Box3().setFromObject(scene)
      const dimension = bounds.getSize(new Vector3()).length()
      if (!Number.isFinite(dimension) || dimension <= 0) { disposeGroup(scene); return }
      const model = new Group()
      model.add(scene)
      const center = bounds.getCenter(new Vector3())
      scene.position.sub(center)
      const wrapper = new Group()
      model.scale.setScalar(.78 / dimension)
      wrapper.add(model)
      this.group.remove(this.keepsake)
      disposeGroup(this.keepsake)
      this.keepsake = wrapper
      this.group.add(wrapper)
    }).catch(() => { /* Keep the built-in gift if the imported model cannot be decoded. */ })
  }

  disposeModel() { this.modelEpoch++ }

  open() { this.isOpen = true }
  close() { this.isOpen = false }

  update(state: WorldState, timeStep: number, reduced: boolean) {
    this.stage = damp(this.stage, this.isOpen ? 1 : 0, reduced ? 7 : 3.1, timeStep)
    const eased = state.gift
    const untying = smoothstep(.05, .55, this.stage)
    const opening = smoothstep(.39, .98, this.stage)
    this.position.copy(this.center)
    this.position.y += eased * (1.73 + (reduced ? 0 : .083 * Math.sin(state.time * 1.8)))
    this.box.position.copy(this.position)
    this.box.rotation.y = .36 + eased * ((reduced ? 0 : .42 * Math.sin(state.time * 1.22)) + opening * .11)
    this.box.scale.setScalar(1 + eased * .28)
    this.present.bow.scale.setScalar(1 - untying * .97)
    this.present.bow.rotation.z = untying * 2.8
    this.present.lid.rotation.set(-opening * 1.34, opening * .12, opening * .29)
    this.present.lid.position.set(-opening * .13, .34 + opening * .52, -opening * .47)
    this.halo.visible = opening * eased > .008
    this.halo.position.copy(this.position).add(new Vector3(0, .48, -.26))
    this.halo.scale.setScalar(2.9 + opening * 2.2)
    this.halo.material.opacity = opening * eased * (reduced ? .36 : .77)
    this.keepsake.visible = opening > .02 && eased > .02
    this.keepsake.position.copy(this.position)
    this.keepsake.position.y += .34 + opening * .72
    this.keepsake.scale.setScalar(opening * 1.73)
    this.keepsake.rotation.y = state.time * .48
    this.burst.visible = this.halo.visible && !reduced
    if (this.burst.visible) {
      const positions = this.burst.geometry.attributes.position
      this.burst.position.copy(this.position)
      this.rays.forEach(([angle, radial, speed], i) => {
        const f = (speed + state.time * (.27 + .31 * speed)) % 1
        positions.setXYZ(i, Math.cos(angle) * radial * f * opening,
          .22 + f * radial * 1.22 * opening, Math.sin(angle) * radial * f * opening)
      })
      this.burst.material.opacity = .71 * eased * opening
      positions.needsUpdate = true
    }
    this.group.visible = state.heart < .86
  }
}

export function makeGround() {
  const ground = new Mesh(new PlaneGeometry(8.4, 7.6), new ShaderMaterial({
    uniforms: { uLight: { value: new Color() }, uBrightness: { value: 1 } },
    vertexShader: `
      varying vec2 v;
      void main(){v=uv; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}
    `,
    fragmentShader: `
      varying vec2 v;
      uniform vec3 uLight;
      uniform float uBrightness;
      void main(){
        vec2 p = (v-.5)*2.;
        float dist = length(p);
        float floorShade = .33*exp(-dist*dist*11.);
        float gleam = .55*exp(-dist*dist*6.)*(1.-smoothstep(.38,1.,dist));
        float flakes = fract(sin(dot(floor(v*510.),vec2(124.17,72.19)))*13353.4);
        vec3 color = mix(vec3(.008,.014,.032),uLight*.26,gleam+.1*step(.98,flakes));
        gl_FragColor=vec4(color,(floorShade+gleam*.59)*uBrightness);
        #include <colorspace_fragment>
      }`,
    transparent: true, depthWrite: false,
  }))
  ground.position.y = TRUNK_FLOOR - .04
  ground.rotation.x = -Math.PI * .5
  ground.renderOrder = -10
  return ground
}

export class Meteors {
  private life = 0
  private automatic = 0
  private geom = new PlaneGeometry(1, 1)
  readonly object: Mesh<PlaneGeometry, ShaderMaterial>

  constructor() {
    this.object = new Mesh(this.geom, new ShaderMaterial({
      uniforms: { uLife: { value: 0 }, uRest: { value: 0 } },
      vertexShader: `varying vec2 v;void main(){v=uv;gl_Position=vec4(uv*2.-1.,.1,1.);}`,
      fragmentShader: `
        varying vec2 v;
        uniform float uLife,uRest;
        void main(){
          float t = uLife;
          vec2 head = mix(vec2(.94,.91),vec2(.075,.56),t);
          vec2 p = v-head;
          vec2 dir = normalize(vec2(.865,.35));
          float along = dot(p,dir);
          float side = abs(dot(p,vec2(-dir.y,dir.x)));
          float trail = exp(-side*(350.+along*1300.))*exp(-along*12.)*smoothstep(-.005,.005,along);
          float spark = exp(-length(p)*230.);
          float halo = exp(-length(p)*49.);
          float opacity = sin(t*3.14159)*mix(1.,.25,uRest);
          gl_FragColor=vec4(vec3(1.,.66,.28), (trail*.86+spark+halo*.62)*opacity);
          #include <colorspace_fragment>
        }`,
      transparent: true, blending: AdditiveBlending, depthTest: false, depthWrite: false,
    }))
    this.object.frustumCulled = false
    this.object.renderOrder = 8
    this.object.visible = false
  }

  shoot() { this.life = .002; this.automatic = 0 }

  update(dt: number, state: WorldState, reduced: boolean) {
    if (!reduced && state.weights[1] > .96 && !state.focus) this.automatic += dt
    const ambient = this.life === 0
    if (this.automatic > 16) { this.life = .001; this.automatic = -4 }
    if (this.life > 0) this.life += dt * (reduced ? .61 : .56)
    this.object.visible = this.life > 0 && this.life < 1
    if (this.life >= 1) this.life = 0
    this.object.material.uniforms.uLife.value = mix(0, 1, this.life)
    this.object.material.uniforms.uRest.value = Number(reduced || ambient || this.automatic < 0)
  }
}
