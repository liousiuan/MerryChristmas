import {
  AdditiveBlending, BufferAttribute, BufferGeometry, Color, Points, ShaderMaterial, TextureLoader, Vector3,
} from 'three'
import { randomSource } from '../core/math'
import type { WorldState } from '../core/state'
import { treeBuffers, STAR_HEIGHT, TRUNK_FLOOR } from './shape'

const vertex = /* glsl */`
attribute vec4 aSeed;
attribute float aKind;
uniform vec3 uPalette;
uniform float uTime, uSpread, uHeart, uSilence, uTurn, uSize, uWidth, uAspect, uPixels, uMotion, uBeat, uEnergy;
uniform float uPointSize, uTwinkle, uRadius, uVortex;
varying vec4 vSeed;
varying vec3 vTheme;
varying float vKind, vTwinkle, vAngle, vScatter, vHeart, vSilence, vEnergy, vGold, vDepth;
const float PI = 3.14159265359;
const float TAU = 6.28318530718;
mat2 rotation(float a) { float s = sin(a), c = cos(a); return mat2(c, s, -s, c); }

void main() {
  vec4 rnd = aSeed;
  float time = uTime, seedAngle = rnd.z * TAU;
  float progress = smoothstep(rnd.x * .28, .67 + rnd.x * .325, uSpread);
  vec3 tree = position * uSize;
  tree.xz = position.xz * uWidth;
  tree.y += ${TRUNK_FLOOR.toFixed(2)} * (1. - uSize);
  tree.xz = rotation(uTurn + .008 * sin(tree.y * 1.2 + time * .7) * uMotion) * tree.xz;
  tree.y += .021 * sin(time * 1.3 + rnd.y * 40.) * uMotion;

  float width = max(4.0, 4.4 * uAspect);
  float airflow = seedAngle + time * (.17 + .09 * rnd.y);
  vec3 pink = vec3(
      (rnd.x - .5) * width * 2.15 + sin(airflow) * (.38 + rnd.w),
      (rnd.y - .5) * 9.2 + .61 * sin(time * .48 + seedAngle * 1.3) + (rnd.x - .4) * .8,
      (rnd.z - .47) * 8. + .58 * cos(airflow));
  vec3 ice = vec3(
      (rnd.x - .5) * width * 2.1 + .35 * sin(seedAngle + time * .36),
      (rnd.y - .46) * 8.6 + .65 * sin(rnd.x * 8. - time * .38 + rnd.z),
      (rnd.z - .5) * 7.7 + .55 * sin(time * .27 + rnd.y * TAU));

  float whirl = step(.50, rnd.y);
  float radius = .035 + pow(rnd.x, .86) * mix(width * .67, width * .80, whirl);
  float swirl = radius * 1.30 + floor(rnd.z * 5.) * TAU / 5. + rnd.w * 1.6 + time * (.25 / (.7 + radius * .36)) * uVortex;
  vec3 oil = vec3(
      mix(width * -.47, width * .49, whirl) + cos(swirl) * radius * 1.28,
      mix(-1.12, 1.48, whirl) + sin(swirl) * radius * .73,
      (rnd.w - .54) * 5.5 + cos(swirl) * .62);
  vec3 cloud = (pink * uPalette.x + ice * uPalette.y + oil * uPalette.z) * uRadius;
  float arc = sin(progress * PI);
  vec3 p = mix(tree, cloud, progress);
  p.xz = rotation(arc * mix(-.55, .7, rnd.w) * uMotion) * p.xz;
  p.y += arc * (rnd.z - .34) * 2.1 * uMotion;

  float shapeAngle = rnd.z * TAU;
  float sx = sin(shapeAngle);
  float volume = pow(rnd.y, .36);
  float thump = 1. + .032 * pow(max(0., sin(time * 3.6)), 5.) * uMotion;
  vec3 heart = vec3(
      .178 * 16. * sx * sx * sx * volume,
      .186 * (13. * cos(shapeAngle) - 5. * cos(2. * shapeAngle) - 2. * cos(3. * shapeAngle) - cos(4. * shapeAngle)) * volume + .56,
      (rnd.w - .5) * 2.5 * sqrt(1. - volume * .85));
  float pulse = fract(time * .57 + rnd.y);
  if (rnd.x > .978) heart *= 1.2 + pulse * .85;
  p = mix(p, heart * thump, smoothstep(rnd.w * .27, .71 + rnd.w * .27, uHeart));
  p.y += sin(uHeart * PI) * 1.05 * (1. - rnd.x);

  float starlight = (aKind > 1.5 && rnd.w > .83 ? 1. : 0.) * uSilence;
  p = mix(p, vec3(.11 * cos(seedAngle), ${TRUNK_FLOOR.toFixed(2)} + ${(STAR_HEIGHT - TRUNK_FLOOR).toFixed(2)} * uSize + .14 * rnd.y, .1 * sin(seedAngle)), starlight * .98);
  vec4 view = modelViewMatrix * vec4(p, 1.);
  gl_Position = projectionMatrix * view;
  float size = mix(1.27, 3.06, pow(rnd.w, 1.6));
  size *= mix(1., .77 + .16 * rnd.z, progress);
  if (aKind > .5) size = mix(1.15, aKind > 1.5 ? 5.3 : 2.5, pow(rnd.y, 1.25));
  float petals = step(.79, rnd.w) * uPalette.x;
  size *= mix(1.0, 1.8 + progress * 1.45, petals);
  size *= mix(1., .62 + .68 * rnd.z, progress) * (1. + uBeat * .11);
  gl_PointSize = clamp(size * uPixels * 12.6 * uPointSize / max(4., -view.z), .8, 18. * uPixels);
  vSeed = rnd;
  vKind = aKind;
  vTwinkle = .77 + .23 * sin(time * uTwinkle * (rnd.w * 2. + .48) + 49. * rnd.y) * min(uMotion, 1.);
  vec2 spiralVector = vec2(-sin(swirl) * 1.28 - .55 * cos(swirl), cos(swirl) * .73 - .43 * sin(swirl));
  vAngle = mix(seedAngle + time * (.31 + rnd.y * .35), atan(spiralVector.y, spiralVector.x), progress * uPalette.z);
  vTheme = uPalette;
  vScatter = progress;
  vHeart = uHeart;
  vSilence = uSilence;
  vEnergy = uEnergy;
  vGold = 1. - smoothstep(.35, 2., radius);
  vDepth = max(0., 1.0 - max(0., -view.z - 9.) * .032);
}
`

const fragment = /* glsl */`
uniform vec3 uRibbon;
uniform vec3 uTintA, uTintB;
uniform sampler2D uParticleTexture;
uniform float uOverride, uMotion, uTint, uLight, uHasTexture;
varying vec4 vSeed;
varying vec3 vTheme;
varying float vKind, vTwinkle, vAngle, vScatter, vHeart, vSilence, vEnergy, vGold, vDepth;

void main() {
  vec2 p = gl_PointCoord * 2. - 1.;
  float s = sin(vAngle), c = cos(vAngle);
  vec2 q = mat2(c, s, -s, c) * p;
  float circle = length(p);
  float orb = exp(-circle * circle * 3.9) * (1. - smoothstep(.73, 1., circle));
  float light = step(.5, vKind);
  float bulb = step(1.5, vKind);
  float narrow = length(q * vec2(.90, 1.83 - vScatter * .24));
  float brush = 1. - smoothstep(.53, .96, narrow);
  float cut = .19 * exp(-abs(q.x) * 17.) * smoothstep(.25, .76, -q.y);
  float fold = .62 + .38 * abs(cos(vAngle * 1.3 + vSeed.y * 5.)) * uMotion;
  float petal = (1. - smoothstep(.76, .98, length((q + vec2(0., .05)) * vec2(1.21 / fold, 1.)) + cut));
  petal *= mix(.68, 1., smoothstep(-.58, .36, q.y - .22 * abs(q.x)));
  float diamond = 1. - smoothstep(.44, .99, (abs(q.x) * 1.39 + abs(q.y) * 1.06));
  float mask = dot(vTheme, vec3(mix(orb, petal, step(.78, vSeed.w)), mix(orb, diamond, .55), mix(orb, brush, .61)));
  mask = mix(mask, orb, light * (1. - vScatter * .55));

  vec3 blush = mix(vec3(.19, .023, .090), vec3(.91, .29, .52), pow(vSeed.z, 1.5));
  blush = mix(blush, vec3(1., .72, .85), pow(vSeed.y, 5.) * .76);
  vec3 glacier = mix(vec3(.017, .15, .32), vec3(.12, .92, .68), pow(vSeed.z, 1.6));
  glacier = mix(glacier, vec3(.61, .86, 1.), pow(vSeed.w, 4.) * .72);
  vec3 fir = mix(vec3(.009, .172, .067), vec3(.096, .56, .258), pow(vSeed.z, 2.1));
  fir *= mix(.44, 1.16, vSeed.y);
  fir = mix(fir, vec3(.52, .76, .45), pow(vSeed.w, 12.) * .76);

  vec3 oil = mix(vec3(.038,.14,.66), vec3(.10,.64,.88), pow(vSeed.z, 1.5));
  oil = mix(oil, vec3(.94,.53,.12), vGold * .99);
  vec3 foliage = blush * vTheme.x + glacier * vTheme.y + mix(fir, oil, vScatter) * vTheme.z;
  foliage = mix(foliage, mix(uTintA, uTintB, vSeed.z), uTint);
  vec3 ribbon = vTheme.x * vec3(1., .50, .71) + vTheme.y * vec3(.31, .95, 1.) + vTheme.z * vec3(1., .53, .115);
  ribbon = mix(ribbon, uRibbon, uOverride);
  ribbon = mix(ribbon, vec3(1., .91, .72), pow(vSeed.z, 4.) * .51);
  vec3 color = mix(foliage, ribbon, light * (1. - vScatter * .76));
  color *= mix(1., uLight, light);
  color = mix(color, mix(vec3(.78,.072,.24), vec3(1.,.55,.46), vSeed.z), vHeart);
  float alpha = mix(.61, .64, light) * mix(1., .52, vScatter) * vTwinkle * vDepth;
  float energy = vEnergy * (1. - .67 * vSilence);
  color *= (1. + bulb * 1.24 * (1. - vScatter)) * (1. + vHeart * .4) * energy;
  if (uHasTexture > .5) {
    vec4 texel = texture2D(uParticleTexture, gl_PointCoord);
    mask *= texel.a * max(.1, max(texel.r, max(texel.g, texel.b)));
  }
  gl_FragColor = vec4(color, mask * alpha);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}
`

export class TreeParticles {
  readonly object: Points<BufferGeometry, ShaderMaterial>
  private shapeKey = ''
  private textureUrl = ''
  private generation = 0
  private readonly capacity: number
  private uniforms = {
    uPalette: { value: new Vector3() }, uRibbon: { value: new Color() }, uOverride: { value: 0 },
    uTime: { value: 0 }, uSpread: { value: 0 }, uHeart: { value: 0 }, uSilence: { value: 0 },
    uTurn: { value: 0 }, uSize: { value: 1 }, uAspect: { value: 1 }, uPixels: { value: 1 },
    uMotion: { value: 1 }, uBeat: { value: 0 }, uEnergy: { value: 1 },
    uWidth: { value: 1 }, uPointSize: { value: 1 }, uTwinkle: { value: 1 },
    uRadius: { value: 1 }, uVortex: { value: 1 }, uLight: { value: 1 },
    uTintA: { value: new Color() }, uTintB: { value: new Color() }, uTint: { value: 0 },
    uParticleTexture: { value: null as import('three').Texture | null }, uHasTexture: { value: 0 },
  }

  constructor(count: number) {
    this.capacity = count
    this.shapeKey = '10:6.35:1'
    const geometry = new BufferGeometry()
    const buffer = treeBuffers(count)
    geometry.setAttribute('position', new BufferAttribute(buffer.position, 3))
    geometry.setAttribute('aSeed', new BufferAttribute(buffer.seed, 4))
    geometry.setAttribute('aKind', new BufferAttribute(buffer.kind, 1))
    this.object = new Points(geometry, new ShaderMaterial({
      uniforms: this.uniforms, vertexShader: vertex, fragmentShader: fragment,
      blending: AdditiveBlending, transparent: true, depthWrite: false,
    }))
    this.object.frustumCulled = false
    this.object.renderOrder = 1
  }

  shape(layers: number, spirals: number, ribbons: number) {
    const key = [layers, spirals, ribbons].join(':')
    if (key === this.shapeKey) return
    this.shapeKey = key
    const numbers = treeBuffers(this.capacity, layers, spirals, ribbons)
    const geometry = this.object.geometry
    const count = geometry.drawRange.count
    this.object.geometry = new BufferGeometry()
    this.object.geometry.setAttribute('position', new BufferAttribute(numbers.position, 3))
    this.object.geometry.setAttribute('aSeed', new BufferAttribute(numbers.seed, 4))
    this.object.geometry.setAttribute('aKind', new BufferAttribute(numbers.kind, 1))
    this.object.geometry.setDrawRange(0, count)
    geometry.dispose()
  }

  decorate(values: { width: number; particle: number; twinkle: number; radius: number; vortex: number;
    light: number; motion: number; start: string; end: string; texture: string }) {
    const u = this.uniforms
    u.uWidth.value = values.width
    u.uPointSize.value = values.particle
    u.uTwinkle.value = values.twinkle
    u.uRadius.value = values.radius
    u.uVortex.value = values.vortex
    u.uLight.value = values.light
    u.uMotion.value *= values.motion
    u.uTint.value = Number(Boolean(values.start || values.end))
    u.uTintA.value.set(values.start || values.end || '#ffffff')
    u.uTintB.value.set(values.end || values.start || '#ffffff')
    if (this.textureUrl === values.texture) return
    this.textureUrl = values.texture
    const epoch = ++this.generation
    u.uHasTexture.value = 0
    u.uParticleTexture.value?.dispose()
    u.uParticleTexture.value = null
    if (values.texture) new TextureLoader().load(values.texture, texture => {
      if (epoch !== this.generation) { texture.dispose(); return }
      u.uParticleTexture.value = texture
      u.uHasTexture.value = 1
    })
  }

  disposeTexture() {
    this.generation++
    this.uniforms.uParticleTexture.value?.dispose()
  }

  configure(count: number, color: string, pixels: number) {
    this.object.geometry.setDrawRange(0, count)
    this.uniforms.uOverride.value = Number(Boolean(color))
    this.uniforms.uRibbon.value.set(color || '#ffbf61')
    this.uniforms.uPixels.value = pixels
  }

  update(state: WorldState, turn: number, size: number, aspect: number, reduced: boolean, beat: number) {
    const u = this.uniforms
    u.uPalette.value.set(...state.weights)
    u.uTime.value = state.time
    u.uSpread.value = state.spread
    u.uHeart.value = state.heart
    u.uSilence.value = state.quiet
    u.uTurn.value = turn
    u.uSize.value = size
    u.uWidth.value = size
    u.uAspect.value = aspect
    u.uMotion.value = reduced ? 0 : 1
    u.uBeat.value = beat
    u.uEnergy.value = .95 + .12 * beat + .11 * state.album
  }
}

const snowVertex = /* glsl */`
attribute vec4 aSeed;
uniform float uTime, uPixel, uAspect;
varying vec4 v;
varying float vBreath;
void main() {
  v = aSeed;
  vec3 p = position;
  p.x = position.x * max(1.0, uAspect * .86) + sin(uTime * .34 + v.y * 39.) * (.22 + v.w * .42);
  p.y = mod(position.y + 5.3 - uTime * (.15 + v.x * .30), 11.0) - 4.9;
  vBreath = .68 + .32 * sin(uTime * (.23 + v.z * .7) + v.x * 53.);
  vec4 mv = modelViewMatrix * vec4(p, 1.);
  gl_Position = projectionMatrix * mv;
  gl_PointSize = clamp((1.0 + pow(v.w, 6.) * 11.0) * uPixel * 11. / max(6., -mv.z), 1.0, 14.);
}
`
const snowFragment = /* glsl */`
uniform vec3 uPalette;
uniform float uTime, uDim;
varying vec4 v;
varying float vBreath;
void main() {
  vec2 p = gl_PointCoord * 2. - 1.;
  float d = length(p);
  float snow = exp(-d*d*4.) * (1. - smoothstep(.67, .97, d));
  float a = uTime * (v.z-.5) * 1.2 + v.x * 15.;
  float s = sin(a), c = cos(a);
  vec2 q = mat2(c,s,-s,c) * p;
  float blossom = (1. - smoothstep(.74,.97, length(q * vec2(1.6 + .38 * sin(a*2.), 1.)) +
     .25 * exp(-18. * abs(q.x)) * smoothstep(.25,.82,q.y)));
  vec3 tint = vec3(1., .29, .57) * uPalette.x + vec3(.38, .78, 1.) * uPalette.y + vec3(.72, .80, 1.) * uPalette.z;
  gl_FragColor = vec4(tint, mix(snow, blossom, uPalette.x * step(.63,v.w)) * (.11 + .35 * v.w) * vBreath * uDim);
  #include <colorspace_fragment>
}
`

export class AirParticles {
  readonly object: Points<BufferGeometry, ShaderMaterial>
  constructor() {
    const count = 2100
    const r = randomSource(90128)
    const p = new Float32Array(count * 3), v = new Float32Array(count * 4)
    for (let i = 0; i < count; i++) {
      p.set([(r() - .5) * 18.5, (r() - .5) * 11, (r() - .5) * 13], i * 3)
      v.set([r(), r(), r(), r()], i * 4)
    }
    const geometry = new BufferGeometry()
    geometry.setAttribute('position', new BufferAttribute(p, 3))
    geometry.setAttribute('aSeed', new BufferAttribute(v, 4))
    this.object = new Points(geometry, new ShaderMaterial({
      uniforms: { uTime: { value: 0 }, uPalette: { value: new Vector3() }, uPixel: { value: 1 }, uAspect: { value: 1 }, uDim: { value: 1 } },
      vertexShader: snowVertex, fragmentShader: snowFragment, transparent: true, blending: AdditiveBlending, depthWrite: false,
    }))
    this.object.frustumCulled = false
    this.object.renderOrder = 2
  }
  update(state: WorldState, pixels: number, aspect: number, density = 1) {
    const u = this.object.material.uniforms
    u.uPalette.value.set(...state.weights)
    u.uPixel.value = pixels
    u.uTime.value = state.time
    u.uAspect.value = aspect
    u.uDim.value = 1 - .66 * state.quiet
    this.object.geometry.setDrawRange(0, Math.round(1050 * density))
  }
}
