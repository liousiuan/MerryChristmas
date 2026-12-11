import { clamp } from '../core/math.ts'
import type { ThemeId } from '../core/themes.ts'
import { defaultLayout, schema, themeKeys } from '../studio/model.ts'
import type { Control, Layout, ViewerStudio } from '../studio/model.ts'

export const MAX_PHOTOS = 60
export const QUALITY = {
  low: { name: '低', count: 30000, ratio: 1, bloom: false },
  medium: { name: '中', count: 48000, ratio: 1.2, bloom: false },
  high: { name: '高', count: 80000, ratio: 1.45, bloom: true },
  ultra: { name: '极致', count: 150000, ratio: 1.8, bloom: true },
} as const
export type Quality = keyof typeof QUALITY
export type Gesture = 'open' | 'fist' | 'rock' | 'point' | 'pinch' | 'thumb' | 'heart'
export type GestureAction = 'scatter' | 'gather' | 'theme' | 'album' | 'confirm' | 'wish' | 'heart' | 'gift' | 'none'

export interface Memory {
  id: string
  src: string
  title: string
  date: string
  place: string
  note: string
  blessing: string
  onTree?: boolean
  themes?: ThemeId[]
  frame?: 'classic' | 'gold' | 'frost' | 'rose'
  layout?: Layout
}

export interface Personal {
  version: 1
  recipient: string
  sender: string
  blessing: string
  heartText: string
  date: string
  theme: ThemeId
  photos: Memory[]
  music: Record<ThemeId, string>
  volume: number
  soundEffects: boolean
  gift: {
    type: 'ring' | 'crystal' | 'globe' | 'necklace' | 'image' | 'video' | 'letter'
    trigger: 'heart' | 'pinch' | 'manual'
    title: string
    media: string
    letter: string
  }
  quality: Quality | 'auto'
  particleCount: number
  treeSize: number
  ribbon: string
  speed: number
  rotation: number
  sensitivity: number
  reducedMotion: boolean
  cameraPreview: boolean
  gestures: Record<Gesture, GestureAction>
  studio?: ViewerStudio
}

export const asset = (path: string) => `${import.meta.env?.BASE_URL ?? './'}${path}`

export const studioPagesUrl = import.meta.env?.MODE === 'pages'
  ? String(import.meta.env.VITE_STUDIO_PUBLIC_URL || '').trim() : ''

export function memory(src = ''): Memory {
  return { id: globalThis.crypto.randomUUID?.() ?? Math.random().toString(36).slice(2), src, title: '新的回忆', date: '', place: '', note: '', blessing: '' }
}

export function defaults(): Personal {
  return {
    version: 1, recipient: '亲爱的你', sender: '', date: '',
    blessing: '愿你在每个漫长的冬夜，都有一盏为你留着的灯。',
    heartText: '把这一整片星光，送给你。',
    theme: 'starry',
    photos: schema.photos.map(([title, place, note], i) => ({
      id: `winter-${i + 1}`, title, place, note, date: '', blessing: '',
      src: `assets/photos/winter-${String(i + 1).padStart(2, '0')}.webp`,
    })),
    music: { sakura: '', aurora: '', starry: '' }, volume: .36, soundEffects: true,
    gift: {
      type: 'globe', trigger: 'heart', title: '给你的冬日星光', media: '',
      letter: '把这个冬夜装进一枚小小的雪球。\n每当你轻轻摇晃，雪就会重新落下。\n愿下一场雪落下的时候，我们还在一起看星星。',
    },
    quality: 'auto', particleCount: 0, treeSize: 1, ribbon: '', speed: 1, rotation: .24,
    sensitivity: .55, reducedMotion: false, cameraPreview: false,
    gestures: { open: 'scatter', fist: 'gather', rock: 'theme', point: 'album', pinch: 'confirm', thumb: 'wish', heart: 'heart' },
  }
}

function record(value: unknown): Record<string, unknown> {
  return value && typeof value === 'object' && !Array.isArray(value) ? value as Record<string, unknown> : {}
}
const str = (value: unknown, fallback: string, size = 160) => typeof value === 'string' ? value.slice(0, size) : fallback
const bool = (value: unknown, fallback: boolean) => typeof value === 'boolean' ? value : fallback
const number = (value: unknown, fallback: number, min: number, max: number) =>
  typeof value === 'number' && Number.isFinite(value) ? clamp(value, min, max) : fallback
function choice<T extends string>(value: unknown, options: readonly T[], fallback: T): T {
  return typeof value === 'string' && options.includes(value as T) ? value as T : fallback
}

const mediaTypes = {
  image: /^(data:image\/(?:avif|webp|jpe?g|png|gif);base64,|(?:assets\/[^\\%?#:]+|\/api\/(?:pages\/)?media\/[a-z0-9-]+\/[a-z0-9-]+)\.(?:webp|jpe?g|png|avif|gif)$)/i,
  video: /^(data:video\/(?:mp4|webm|ogg|quicktime);base64,|(?:assets\/[^\\%?#:]+|\/api\/(?:pages\/)?media\/[a-z0-9-]+\/[a-z0-9-]+)\.(?:mp4|webm|ogv|mov)$)/i,
  audio: /^(data:audio\/(?:mpeg|wav|mp3|mp4|aac|x-m4a|ogg|webm|flac|x-wav|x-flac);base64,|(?:assets\/[^\\%?#:]+|\/api\/(?:pages\/)?media\/[a-z0-9-]+\/[a-z0-9-]+)\.(?:mp3|m4a|aac|ogg|wav|flac|webm)$)/i,
  font: /^(?:assets\/[^\\%?#:]+|\/api\/(?:pages\/)?media\/[a-z0-9-]+\/[a-z0-9-]+)\.woff2?$/i,
  model: /^(?:assets\/[^\\%?#:]+|\/api\/(?:pages\/)?media\/[a-z0-9-]+\/[a-z0-9-]+)\.glb$/i,
}
export function safeMedia(value: unknown, kind: keyof typeof mediaTypes): string {
  if (typeof value !== 'string' || value.length > 17_000_000 || !mediaTypes[kind].test(value)) return ''
  return value.startsWith('assets/') && (value.split('/').includes('..') || /[\u0000-\u001f]/.test(value)) ? '' : value
}
export function mediaUrl(src: string) {
  if (studioPagesUrl && src.startsWith('/api/pages/media/')) return new URL(src, studioPagesUrl).href
  return src.startsWith('assets/') ? asset(src) : src
}

const actions: GestureAction[] = ['scatter', 'gather', 'theme', 'album', 'confirm', 'wish', 'heart', 'gift', 'none']
const color = (value: unknown) => typeof value === 'string' && /^#[0-9a-f]{6}$/i.test(value) ? value : ''

function layout(value: unknown): Layout {
  const raw = record(value), seed = defaultLayout()
  return {
    mode: raw.mode === 'manual' ? 'manual' : 'auto',
    x: number(raw.x, seed.x, -8, 8), y: number(raw.y, seed.y, -1, 12), z: number(raw.z, seed.z, -8, 8),
    height: number(raw.height, 0, -3, 3), angle: number(raw.angle, 0, -180, 180),
    radius: number(raw.radius, 0, -3, 3), rotation: number(raw.rotation, 0, -180, 180),
    scale: number(raw.scale, 1, .35, 2.5), amplitude: number(raw.amplitude, 1, 0, 3),
  }
}

function studioOptions(raw: unknown): ViewerStudio | undefined {
  if (!raw || typeof raw !== 'object') return
  const value = record(raw), rawThemes = record(value.themes), copy = record(value.copy)
  const audio = record(value.audio), gestures = record(value.gestures)
  const themes = Object.fromEntries(themeKeys.map(key => {
    const theme = record(rawThemes[key]), params: ViewerStudio['themes'][ThemeId]['params'] = {}
    const rawParams = record(theme.params)
    for (const [name, rule] of Object.entries(schema.rules)) {
      const current = rawParams[name]
      if (current === undefined) continue
      params[name as Control] = typeof rule.default === 'boolean' ? bool(current, rule.default)
        : typeof rule.default === 'string' ? color(current)
          : number(current, rule.default, rule.min, rule.max)
    }
    return [key, { params, background: safeMedia(theme.background, 'image'), texture: safeMedia(theme.texture, 'image') }]
  })) as ViewerStudio['themes']
  const copyText = Object.fromEntries(Object.entries(schema.copy)
    .map(([key, fallback]) => [key, str(copy[key], fallback, 6000)])) as typeof schema.copy
  const tracks = Array.isArray(audio.tracks) ? audio.tracks.slice(0, 100).flatMap(item => {
    const track = record(item), src = safeMedia(track.src, 'audio')
    if (!src) return []
    return [{
      id: str(track.id, '', 64), src, title: str(track.title, ''),
      scope: choice(track.scope, ['global', 'sakura', 'aurora', 'starry', 'scatter', 'gather', 'theme',
        'album', 'meteor', 'gift', 'heart'], 'global'),
      enabled: bool(track.enabled, true), loop: bool(track.loop, false), volume: number(track.volume, 1, 0, 1),
    }]
  }) : []
  const gifts = Array.isArray(value.gifts) ? value.gifts.slice(0, 24).map(item => {
    const gift = record(item)
    return {
      id: str(gift.id, '', 64), title: str(gift.title, copyText.giftTitle),
      kind: choice(gift.kind, ['box', 'heart', 'meteor', 'letter', 'album', 'video', 'model'], 'box'),
      model: choice(gift.model, ['ring', 'crystal', 'globe', 'necklace', 'letter'], 'globe'),
      enabled: bool(gift.enabled, true),
      trigger: choice(gift.trigger, ['manual', 'heart', 'wish', 'gesture', 'keyboard', 'photo'], 'manual'),
      gesture: choice(gift.gesture, ['open', 'fist', 'rock', 'point', 'pinch', 'thumb', 'heart'], 'pinch'),
      shortcut: str(gift.shortcut, '', 1), condition: choice(gift.condition, ['none', 'wish', 'heart', 'album'], 'none'),
      limit: Math.round(number(gift.limit, 0, 0, 30)), duration: number(gift.duration, 0, 0, 60),
      text: str(gift.text, '', 6000), image: safeMedia(gift.image, 'image'), audio: safeMedia(gift.audio, 'audio'),
      video: safeMedia(gift.video, 'video'), modelUrl: safeMedia(gift.modelUrl, 'model'),
      after: choice(gift.after, ['stay', 'tree', 'scatter'], 'stay'),
      timeline: Array.isArray(gift.timeline) ? gift.timeline.slice(0, 24).map(cue => {
        const entry = record(cue)
        return { at: number(entry.at, 0, 0, 60), text: str(entry.text, '', 160),
          kind: choice(entry.kind, ['text', 'music', 'camera', 'heart', 'meteor', 'tree', 'scatter'], 'text'),
          zoom: number(entry.zoom, 0, -.5, .5) }
      }) : [],
    }
  }) : []
  return {
    release: str(value.release, '', 40), themes, gifts,
    audio: { tracks, volume: number(audio.volume, .36, 0, 1), enabled: bool(audio.enabled, true),
      effects: bool(audio.effects, true), fade: number(audio.fade, .4, 0, 4),
      react: number(audio.react, 1, 0, 2), loop: bool(audio.loop, true) },
    copy: { ...copyText, font: choice(copy.font, ['scene', 'serif', 'sans', 'hand'], 'scene'),
      fontUrl: safeMedia(copy.fontUrl, 'font'), size: number(copy.size, 16, 12, 36), color: color(copy.color),
      typing: number(copy.typing, 0, 0, 150), fade: number(copy.fade, .35, 0, 5),
      showAt: choice(copy.showAt, ['open', 'afterHeart', 'concept'], 'open'), autoScroll: bool(copy.autoScroll, false),
      decoration: choice(copy.decoration, ['none', 'snow', 'stars'], 'none'), rich: bool(copy.rich, false) },
    gestures: { enabled: bool(gestures.enabled, true), sensitivity: number(gestures.sensitivity, .55, 0, 1),
      confidence: number(gestures.confidence, .53, .25, .95), frames: Math.round(number(gestures.frames, 0, 0, 20)),
      cooldown: number(gestures.cooldown, 0, 0, 5000), hold: number(gestures.hold, 0, 0, 2500),
      mirror: bool(gestures.mirror, true), twoHands: bool(gestures.twoHands, true) },
  }
}

export function themeNumber(config: Personal, theme: ThemeId, control: Control, fallback: number) {
  const value = config.studio?.themes[theme].params[control]
  return typeof value === 'number' ? value : fallback
}

export function normalize(raw: unknown): Personal {
  const seed = defaults()
  const value = record(raw)
  const gift = record(value.gift)
  const music = record(value.music)
  const gestures = record(value.gestures)
  const type = choice(gift.type, ['ring', 'crystal', 'globe', 'necklace', 'image', 'video', 'letter'], seed.gift.type)
  const ids = new Set<string>()
  const photos = Array.isArray(value.photos) ? value.photos.slice(0, MAX_PHOTOS).flatMap((rawPhoto) => {
    const photo = record(rawPhoto)
    const src = safeMedia(photo.src, 'image')
    if (!src) return []
    let id = str(photo.id, '', 100)
    if (!id || ids.has(id)) id = memory().id
    ids.add(id)
    return [{
      id, src, title: str(photo.title, '新的回忆'), date: str(photo.date, '', 30), place: str(photo.place, ''),
      note: str(photo.note, '', 1200), blessing: str(photo.blessing, '', 500),
      ...(photo.onTree === undefined ? {} : { onTree: bool(photo.onTree, true) }),
      ...(Array.isArray(photo.themes) ? { themes: themeKeys.filter(key => (photo.themes as unknown[]).includes(key)) } : {}),
      ...(photo.frame ? { frame: choice(photo.frame, ['classic', 'gold', 'frost', 'rose'], 'classic') } : {}),
      ...(photo.layout ? { layout: layout(photo.layout) } : {}),
    }]
  }) : seed.photos
  const studio = studioOptions(value.studio)
  return {
    version: 1, photos,
    ...(studio ? { studio } : {}),
    recipient: str(value.recipient, seed.recipient), sender: str(value.sender, seed.sender),
    blessing: str(value.blessing, seed.blessing, 600), heartText: str(value.heartText, seed.heartText, 500),
    date: str(value.date, '', 30), theme: choice(value.theme, ['starry', 'sakura', 'aurora'], seed.theme),
    music: { sakura: safeMedia(music.sakura, 'audio'), aurora: safeMedia(music.aurora, 'audio'), starry: safeMedia(music.starry, 'audio') },
    volume: number(value.volume, seed.volume, 0, 1), soundEffects: bool(value.soundEffects, true),
    gift: {
      type, trigger: choice(gift.trigger, ['heart', 'manual', 'pinch'], seed.gift.trigger),
      title: str(gift.title, seed.gift.title), letter: str(gift.letter, seed.gift.letter, 3500),
      media: safeMedia(gift.media, type === 'video' ? 'video' : 'image'),
    },
    quality: choice(value.quality, ['auto', 'low', 'medium', 'high', 'ultra'], seed.quality),
    particleCount: value.particleCount === 0 ? 0 : Math.round(number(value.particleCount, seed.particleCount, 30000, 150000)),
    treeSize: number(value.treeSize, seed.treeSize, .75, 1.25),
    ribbon: typeof value.ribbon === 'string' && /^#[0-9a-f]{6}$/i.test(value.ribbon) ? value.ribbon : '',
    speed: number(value.speed, seed.speed, .5, 1.6), rotation: number(value.rotation, seed.rotation, 0, 1),
    sensitivity: number(value.sensitivity, seed.sensitivity, 0, 1),
    reducedMotion: bool(value.reducedMotion, false), cameraPreview: bool(value.cameraPreview, false),
    gestures: Object.fromEntries(Object.entries(seed.gestures).map(([key, fallback]) => [key, choice(gestures[key], actions, fallback)])) as Personal['gestures'],
  }
}

export function checkedImport(source: string): Personal {
  const value = record(JSON.parse(source))
  if (value.version !== 1) throw new Error('请选择 version 为 1 的星愿配置文件。')
  return normalize(value)
}

export function recommendedQuality(): Quality {
  const memoryGB = (navigator as Navigator & { deviceMemory?: number }).deviceMemory ?? 8
  const cores = navigator.hardwareConcurrency || 4
  if (memoryGB < 4 || cores <= 3) return 'low'
  return matchMedia('(pointer: coarse)').matches || cores <= 5 ? 'medium' : 'high'
}
