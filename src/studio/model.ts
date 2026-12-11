import studioSchema from '../../shared/studio.json' with { type: 'json' }
import type { ThemeId } from '../core/themes.ts'

export const schema = studioSchema
export type Control = keyof typeof schema.rules
export type Value = number | string | boolean
export const themeKeys = Object.keys(schema.themes) as ThemeId[]
export const gestureNames = {
  open: '张掌', fist: '握拳', rock: '食指和小指', point: '单食指',
  pinch: '捏合', thumb: '竖起拇指', heart: '双手比心',
}
export const actionNames = {
  scatter: '散开', gather: '聚合', theme: '切换主题', album: '打开相册', confirm: '确认或抓取',
  wish: '许愿', heart: '爱心', gift: '礼盒', none: '停用',
}
export const assetNames = {
  photo: '照片', background: '背景', texture: '粒子纹理', music: '音乐', sound: '音效',
  video: '视频', model: '三维模型', font: '字体',
}
export const trackNames = {
  global: '全局背景音乐', ...schema.themes, scatter: '粒子散开', gather: '粒子聚合',
  theme: '主题切换', album: '照片展开', meteor: '流星许愿', gift: '礼物开启', heart: '爱心动画',
}
export const giftNames = {
  box: '礼物盒', heart: '爱心粒子', meteor: '流星许愿', letter: '隐藏情书',
  album: '照片回忆', video: '祝福视频', model: '三维礼物',
}

export type Gesture = keyof typeof gestureNames
export type GestureAction = keyof typeof actionNames
export type AssetKind = keyof typeof assetNames
export type TrackScope = keyof typeof trackNames
export type GiftKind = keyof typeof giftNames
export type ThemeConfig = { params: Partial<Record<Control, Value>>; background: string | null; texture: string | null }
export type Crop = { left: number; top: number; width: number; height: number; rotate: number; zoom: number }
export type Layout = {
  mode: 'auto' | 'manual'; x: number; y: number; z: number; height: number; angle: number
  radius: number; rotation: number; scale: number; amplitude: number
}
export type Photo = {
  id: string; asset: string; name: string; title: string; date: string; place: string; note: string; blessing: string
  enabled: boolean; on_tree: boolean; themes: ThemeId[]; frame: 'classic' | 'gold' | 'frost' | 'rose'; crop: Crop; layout: Layout
}
export type Track = {
  id: string; asset: string; title: string; scope: TrackScope; enabled: boolean; loop: boolean; volume: number
}
export type Audio = {
  volume: number; enabled: boolean; effects: boolean; fade: number; react: number; loop: boolean; tracks: Track[]
}
export type Copy = typeof schema.copy & {
  font: 'scene' | 'serif' | 'sans' | 'hand'; fontAsset: string | null; size: number; color: string
  typing: number; fade: number; showAt: 'open' | 'afterHeart' | 'concept'; autoScroll: boolean
  decoration: 'none' | 'snow' | 'stars'; rich: boolean
}
export type Cue = { at: number; kind: 'text' | 'music' | 'camera' | 'heart' | 'meteor' | 'tree' | 'scatter'; text: string; zoom: number }
export type Gift = {
  id: string; title: string; kind: GiftKind; model: 'ring' | 'crystal' | 'globe' | 'necklace' | 'letter'
  enabled: boolean; trigger: 'manual' | 'heart' | 'wish' | 'gesture' | 'keyboard' | 'photo'
  gesture: Gesture; shortcut: string; condition: 'none' | 'wish' | 'heart' | 'album'; limit: number; duration: number
  text: string; image: string | null; audio: string | null; video: string | null; modelAsset: string | null
  after: 'stay' | 'tree' | 'scatter'; timeline: Cue[]
}
export type GestureConfig = {
  mapping: Record<Gesture, GestureAction>; enabled: boolean; sensitivity: number; confidence: number
  frames: number; cooldown: number; hold: number; mirror: boolean; twoHands: boolean
}
export type Content = {
  theme: ThemeId; quality: 'auto' | 'low' | 'medium' | 'high' | 'ultra'; photos: Photo[]
  themes: Record<ThemeId, ThemeConfig>; presets: { name: string; theme: ThemeConfig }[]
  audio: Audio; messages: Copy; gifts: Gift[]; gestures: GestureConfig
}
export type Asset = {
  id: string; name: string; category: string; kind: AssetKind; mime: string; extension: string
  size: number; width: number; height: number; created_at: string; builtin: boolean
  url: string; thumb: string; original: string; references: string[]
}
export type Release = { id: number; project: number; number: number; note: string; created_at: string }
export type Project = { id: number; name: string }
export type Overview = {
  project: Project; projects: Project[]; theme: ThemeId; publishedTheme: ThemeId; photos: number; assets: number
  used: number; limit: number; modified: string; release: Release; dirty: boolean; private: boolean
  site: { path: string; published: boolean }
}
export type Draft = { revision: number; updated_at: string; content: Content }
export type ViewerStudio = {
  release: string
  themes: Record<ThemeId, { params: ThemeConfig['params']; background: string; texture: string }>
  audio: Omit<Audio, 'tracks'> & { tracks: (Omit<Track, 'asset'> & { src: string })[] }
  copy: Omit<Copy, 'fontAsset'> & { fontUrl: string }
  gifts: (Omit<Gift, 'image' | 'audio' | 'video' | 'modelAsset'> & {
    image: string; audio: string; video: string; modelUrl: string
  })[]
  gestures: Omit<GestureConfig, 'mapping'>
}

export const defaultCrop = (): Crop => ({ left: 0, top: 0, width: 1, height: 1, rotate: 0, zoom: 1 })
export const defaultLayout = (): Layout => ({
  mode: 'auto', x: 0, y: 1, z: 2, height: 0, angle: 0, radius: 0, rotation: 0, scale: 1, amplitude: 1,
})
export const identifier = () => globalThis.crypto.randomUUID?.() ?? Math.random().toString(36).slice(2)
export const emptyTheme = (): ThemeConfig => ({ params: {}, background: null, texture: null })
export const newPhoto = (asset: Asset): Photo => ({
  id: identifier(), asset: asset.id, name: asset.name, title: asset.name.replace(/\.[^.]+$/, ''),
  date: '', place: '', note: '', blessing: '', enabled: true, on_tree: true, themes: [], frame: 'classic',
  crop: defaultCrop(), layout: defaultLayout(),
})
export const newGift = (): Gift => ({
  id: identifier(), title: '新的彩蛋', kind: 'box', model: 'globe', enabled: true, trigger: 'manual',
  gesture: 'pinch', shortcut: '', condition: 'none', limit: 0, duration: 0, text: '', image: null,
  audio: null, video: null, modelAsset: null, after: 'stay', timeline: [],
})
export const clone = <T>(value: T): T => JSON.parse(JSON.stringify(value))
export const formatTime = (value: string) => value ? new Date(value).toLocaleString('zh-CN', { hour12: false }) : '—'
export const formatSize = (bytes: number) => bytes >= 1024 ** 3 ? (bytes / 1024 ** 3).toFixed(2) + ' GB'
  : bytes >= 1024 ** 2 ? (bytes / 1024 ** 2).toFixed(1) + ' MB'
  : Math.round(bytes / 1024) + ' KB'
