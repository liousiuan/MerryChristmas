import {
  DataTexture, Mesh, PlaneGeometry, RGBAFormat, ShaderMaterial, SRGBColorSpace, TextureLoader, Vector2, Vector3,
} from 'three'
import type { WorldState } from '../core/state'
import { asset } from '../storage/config'

const vertexShader = /* glsl */`
varying vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = vec4(uv * 2. - 1., .99999, 1.);
}
`
const fragmentShader = /* glsl */`
uniform sampler2D uOil, uBlooming;
uniform vec3 uPalette;
uniform vec2 uParallax;
uniform float uAspect, uTime, uScatter, uDim, uHasOil, uHasBlooming, uLow;
varying vec2 vUv;

float hash(vec2 p) {
  vec3 q = fract(vec3(p.xyx) * .1031);
  q += dot(q, q.yzx + 33.33);
  return fract((q.x + q.y) * q.z);
}

float noise(vec2 p) {
  vec2 f = fract(p), i = floor(p);
  vec2 w = f * f * (3. - 2. * f);
  return mix(mix(hash(i), hash(i + vec2(1,0)), w.x), mix(hash(i + vec2(0,1)), hash(i + 1.), w.x), w.y);
}

vec2 artworkUv(vec2 p) {
  vec2 cover = vec2(clamp(uAspect / 1.5, .62, 1.), min(1.5 / uAspect, 1.));
  return (p - .5) * cover + .5 + uParallax;
}

vec3 oilPaint(vec2 p, vec2 v) {
  vec2 eddy = (p - vec2(.77,.79)) * vec2(1.55, 1.);
  vec2 tangent = normalize(vec2(-eddy.y, eddy.x) + .001);
  float stroke = noise(vec2((v.y + sin(v.x * 6.1 + v.y) * .13) * 92., v.x * 20.));
  float wind = sin(p.x * 9. - p.y * 14. + stroke * 2.2 + uTime * .30);
  vec2 warp = tangent * wind * (.0012 + uScatter * .0075);
  vec3 painted = texture2D(uOil, v + warp).rgb;
  vec3 underpaint = mix(vec3(.006,.014,.048), vec3(.018,.047,.14), p.y) * mix(.6, 1.4, stroke);
  painted = mix(underpaint, painted, uHasOil);
  return painted * (.75 + .07 * stroke) + .013 * vec3(.15,.4,1.) * uScatter * max(0., wind);
}

float ridge(float x, float offset, float freq) {
  float m = 1. - abs(noise(vec2(x * freq, offset)) * 2. - 1.);
  return m * .65 + noise(vec2(x * freq * 2.2, offset + 2.)) * .23 + noise(vec2(x * freq * 5., offset + 8.)) * .12;
}

vec3 arctic(vec2 p) {
  float horizon = smoothstep(.04,.74,p.y);
  vec3 col = mix(vec3(.022,.058,.12), vec3(.002,.009,.032), horizon);
  vec2 sky = vec2(p.x * max(1.,uAspect * .8), p.y);
  vec2 s = sky * 91.;
  vec2 point = fract(s) - .5;
  float cell = hash(floor(s));
  float scintillation = .57 + .32 * sin(cell * 54.4 + uTime * 1.45);
  col += vec3(.40,.66,1.) * (1. - smoothstep(.034,.17,length(point))) * step(.921,cell) * scintillation * smoothstep(.20,.45,p.y);

  for (int i = 0; i < 3; i++) {
    float layer = float(i);
    float x = sky.x + .32 * layer;
    float sweep = .55 + .091 * layer + .132 * sin(x * (5.25 + layer * .43) + layer - uTime * .20)
      + .085 * sin(x * 2.05 + uTime * .11 - layer) + .038 * sin(x * 10.3 - uTime * .35);
    float fall = p.y - sweep;
    float filament = pow(.52 + .48 * sin(x * 148. + 14. * sin(x * 3.1 + uTime * .19) + layer), 3.1);
    float texture = .5 + .5 * noise(vec2(x * 46. - uTime * .17, p.y * 1.3 + layer));
    float veil = exp(-max(0.,fall) * (10.2 + filament * 11.)) * smoothstep(-.062,.019,fall);
    float edge = exp(-abs(fall + .012) * 35.) * (.35 + .65 * filament);
    float taper = .48 + .46 * sin(x * 2.2 + layer + .6) * sin(x * 2.2 + layer + .6);
    vec3 emerald = mix(vec3(.012,.37,.24), vec3(.12,.052,.38), smoothstep(.017, .25, fall));
    col += (emerald * veil + vec3(.03,.22,.23) * edge) * taper * texture * (.85 + .35 * uScatter) * (1. - layer * .22);
    if (uLow > .5 && i == 1) break;
  }

  float distant = .248 + .150 * ridge(p.x, .8, 11.);
  float middle = .197 + ridge(p.x, 2.9, 9.) * (.11 + .13 * pow(abs(p.x-.54)*1.85, .8));
  float near = .146 + .11 * ridge(p.x, 8.1, 12.);
  float mountainGrain = noise(vec2(p.x * 77. + p.y * 65., p.y * 59.));
  vec3 alpine = vec3(.035,.078,.146) + vec3(.054,.09,.142) * (1. - smoothstep(.0,.055,distant-p.y)) * mountainGrain;
  col = mix(col, alpine, 1. - smoothstep(distant,distant+.002,p.y));
  float ledge = (1. - smoothstep(.004,.062,middle - p.y)) * smoothstep(.18,.79,mountainGrain);
  col = mix(col, vec3(.015,.039,.075) + ledge * vec3(.14,.24,.32), 1. - smoothstep(middle,middle+.002,p.y));
  col = mix(col, mix(vec3(.007,.025,.043), vec3(.055,.104,.156), smoothstep(.015,near,p.y)), 1. - smoothstep(near,near+.002,p.y));
  return col;
}

vec3 sakura(vec2 p, vec2 v) {
  vec2 q = (p - vec2(.56,.40)) * vec2(max(1.0, uAspect),1.);
  float glow = exp(-dot(q,q) * 5.0);
  float fog = noise(vec2(p.x * 4.7 + uTime * .029, p.y * 8. + sin(p.x * 3.4)));
  float haze = exp(-abs(p.y-.25 - .10 * fog) * 11.0) * (.4 + .6 * fog);
  vec3 gradient = vec3(.014,.004,.024) + vec3(.115,.035,.097) * glow + vec3(.25,.075,.149) * haze * .57;
  vec3 paint = texture2D(uBlooming, v + vec2(.0025 * sin(v.y*12. + uTime*.13), 0.)).rgb;
  return mix(gradient, paint * .72 + gradient * .31, uHasBlooming);
}

void main() {
  vec2 p = vUv;
  vec2 v = artworkUv(p);
  vec3 outColor = vec3(0.);
  if (uPalette.z > .001) outColor += oilPaint(p,v) * uPalette.z;
  if (uPalette.y > .001) outColor += arctic(p) * uPalette.y;
  if (uPalette.x > .001) outColor += sakura(p,v) * uPalette.x;
  float vignette = smoothstep(.08, .76, length((p - vec2(.54,.51)) * vec2(1.,.83)));
  outColor *= (1. - .41 * vignette) * uDim;
  gl_FragColor = vec4(outColor,1.);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}
`

export class Sky {
  readonly object: Mesh<PlaneGeometry, ShaderMaterial>
  private empty = new DataTexture(new Uint8Array([8, 15, 31, 255]), 1, 1, RGBAFormat)
  private requested = new Set<string>()
  private disposed = false
  private u = {
    uOil: { value: this.empty as import('three').Texture }, uBlooming: { value: this.empty as import('three').Texture },
    uHasOil: { value: 0 }, uHasBlooming: { value: 0 }, uLow: { value: 0 },
    uPalette: { value: new Vector3() }, uParallax: { value: new Vector2() },
    uAspect: { value: 1 }, uTime: { value: 0 }, uScatter: { value: 0 }, uDim: { value: 1 },
  }

  constructor(theme: number) {
    this.empty.needsUpdate = true
    this.object = new Mesh(new PlaneGeometry(2, 2), new ShaderMaterial({
      vertexShader, fragmentShader, uniforms: this.u, depthWrite: false, depthTest: false,
    }))
    this.object.frustumCulled = false
    this.object.renderOrder = -100
    this.preload(theme)
  }

  preload(theme: number) {
    if (theme === 1) return
    const name = theme === 2 ? 'starry' : 'sakura'
    if (this.requested.has(name)) return
    this.requested.add(name)
    new TextureLoader().load(asset(`assets/art/${name}.webp`), (texture) => {
      if (this.disposed) { texture.dispose(); return }
      texture.colorSpace = SRGBColorSpace
      if (theme === 2) {
        this.u.uOil.value = texture
        this.u.uHasOil.value = 1
      } else {
        this.u.uBlooming.value = texture
        this.u.uHasBlooming.value = 1
      }
    })
  }

  update(state: WorldState, aspect: number, turn: number, low: boolean, reduced: boolean) {
    this.preload(state.nextTheme)
    this.u.uPalette.value.set(...state.weights)
    this.u.uAspect.value = aspect
    this.u.uLow.value = Number(low)
    this.u.uParallax.value.set(reduced ? 0 : Math.sin(turn * .67) * .009, 0)
    this.u.uTime.value = state.time
    this.u.uScatter.value = state.spread
    this.u.uDim.value = 1 - state.quiet * .53 - state.album * .19 - state.gift * .15
  }

  dispose() {
    this.disposed = true
    this.u.uOil.value.dispose()
    this.u.uBlooming.value.dispose()
    this.empty.dispose()
  }
}
