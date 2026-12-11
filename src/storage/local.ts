import { asset, normalize } from './config'
import type { Personal } from './config'

const databaseName = 'christmas-wonderland'
const storageKey = 'christmas-wonderland-personal-v1'
let database: Promise<IDBDatabase> | undefined

function open() {
  database ??= new Promise((resolve, reject) => {
    const request = indexedDB.open(databaseName, 1)
    request.onupgradeneeded = () => request.result.createObjectStore('settings')
    request.onsuccess = () => {
      const db = request.result
      db.onversionchange = () => { db.close(); database = undefined }
      resolve(db)
    }
    request.onerror = () => { database = undefined; reject(request.error) }
    request.onblocked = () => { database = undefined; reject(new Error('设置数据库正在更新')) }
  })
  return database
}

export async function loadPersonal(): Promise<Personal> {
  try {
    const db = await open()
    const local = await new Promise<unknown>((resolve, reject) => {
      const req = db.transaction('settings').objectStore('settings').get('personal')
      req.onsuccess = () => resolve(req.result)
      req.onerror = () => reject(req.error)
    })
    if (local) return normalize(local)
  } catch {
    // Private browsers may restrict IndexedDB. Check the compact fallback below.
  }
  try {
    const fallback = localStorage.getItem(storageKey)
    if (fallback) return normalize(JSON.parse(fallback))
  } catch { /* storage unavailable */ }
  const base = await fetch(asset('config/personal.json')).then((response) => response.ok ? response.json() : null).catch(() => null)
  return normalize(base)
}

let lastWrite: Promise<void> = Promise.resolve()

export function savePersonal(personal: Personal): Promise<void> {
  const snapshot = structuredClone(personal)
  const write = lastWrite.catch(() => {}).then(async () => {
    try {
      const db = await open()
      await new Promise<void>((resolve, reject) => {
        const transaction = db.transaction('settings', 'readwrite')
        transaction.objectStore('settings').put(snapshot, 'personal')
        transaction.oncomplete = () => resolve()
        transaction.onabort = () => reject(transaction.error)
      })
      try { localStorage.removeItem(storageKey) } catch { /* optional fallback */ }
    } catch {
      localStorage.setItem(storageKey, JSON.stringify(snapshot))
    }
  })
  lastWrite = write
  return write
}

export function fileContents(file: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onerror = () => reject(reader.error)
    reader.onload = () => resolve(String(reader.result))
    reader.readAsDataURL(file)
  })
}

export async function photoContents(file: File) {
  if (!file.type.startsWith('image/') || file.size > 24 * 1024 * 1024) throw new Error('请选择不超过 24 MB 的常用格式图片。')
  const url = URL.createObjectURL(file)
  try {
    const image = new Image()
    image.src = url
    await image.decode()
    const size = Math.min(1, 1440 / Math.max(image.naturalWidth, image.naturalHeight))
    const canvas = document.createElement('canvas')
    canvas.width = Math.max(1, Math.round(image.naturalWidth * size))
    canvas.height = Math.max(1, Math.round(image.naturalHeight * size))
    canvas.getContext('2d')!.drawImage(image, 0, 0, canvas.width, canvas.height)
    return canvas.toDataURL('image/webp', .86)
  } finally { URL.revokeObjectURL(url) }
}
