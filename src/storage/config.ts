import { clamp } from '../core/math.ts'
import type { ThemeId } from '../core/themes.ts'

export const MAX_PHOTOS = 12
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
}

export const asset = (path: string) => `${import.meta.env?.BASE_URL ?? './'}${path}`

const winter = [
  ['雪夜来信', '冬日山间', '那天雪下得很轻。窗里的灯亮着，我们就慢一点走。'],
  ['两杯热可可', '窗边', '杯沿是甜的，玻璃上起了雾。原来冬天也有温柔的温度。'],
  ['烛光时分', '餐桌', '所有灯熄掉以后，烛焰把熟悉的房间照得像冬日故事。'],
  ['踏雪小径', '松树林', '先听见脚下的雪，然后才听见你在身后笑。'],
  ['把灯串点亮', '门前', '最后一盏灯亮起来，平凡的门口忽然有了节日。'],
  ['沿街的橱窗', '冬日集市', '逛到了打烊，手里多了一小包糖，心里多了一段路。'],
  ['寄给冬天', '书桌', '有的话说出口太轻，写下来就能在许多个冬天重读。'],
  ['粉色的群山', '湖边', '天快黑的时候，最后一束光从山上慢慢走到水面。'],
  ['初雪的灯', '归途', '路灯下的第一场雪，很小一阵，却记了很久。'],
  ['等到零点', '壁炉旁', '礼物放在脚边，谁也舍不得拆，因为等待本身就很好。'],
  ['留一朵给你', '窗台', '花瓣颜色淡下去了，仍然是我们记得的那一束。'],
  ['看同一轮月亮', '山脊下', '抬头好久，直到冻红了鼻尖，也没有一个人先催着回去。'],
]

export function memory(src = ''): Memory {
  return { id: globalThis.crypto.randomUUID?.() ?? Math.random().toString(36).slice(2), src, title: '新的回忆', date: '', place: '', note: '', blessing: '' }
}

export function defaults(): Personal {
  return {
    version: 1, recipient: '亲爱的你', sender: '', date: '',
    blessing: '愿你在每个漫长的冬夜，都有一盏为你留着的灯。',
    heartText: '把这一整片星光，送给你。',
    theme: 'starry',
    photos: winter.map(([title, place, note], i) => ({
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
  image: /^(data:image\/(?:avif|webp|jpe?g|png|gif);base64,|assets\/[^\\%?#:]+\.(?:webp|jpe?g|png|avif|gif)$)/i,
  video: /^(data:video\/(?:mp4|webm|ogg|quicktime);base64,|assets\/[^\\%?#:]+\.(?:mp4|webm|ogv|mov)$)/i,
  audio: /^(data:audio\/(?:mpeg|wav|mp3|mp4|aac|x-m4a|ogg|webm|flac|x-wav|x-flac);base64,|assets\/[^\\%?#:]+\.(?:mp3|m4a|aac|ogg|wav|flac|webm)$)/i,
}
export function safeMedia(value: unknown, kind: keyof typeof mediaTypes): string {
  if (typeof value !== 'string' || value.length > 17_000_000 || !mediaTypes[kind].test(value)) return ''
  return value.startsWith('assets/') && (value.split('/').includes('..') || /[\u0000-\u001f]/.test(value)) ? '' : value
}
export const mediaUrl = (src: string) => src.startsWith('assets/') ? asset(src) : src

const actions: GestureAction[] = ['scatter', 'gather', 'theme', 'album', 'confirm', 'wish', 'heart', 'gift', 'none']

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
    }]
  }) : seed.photos
  return {
    version: 1, photos,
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
