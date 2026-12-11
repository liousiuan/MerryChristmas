<script setup lang="ts">
import { computed, ref } from 'vue'
import { assetNames, identifier } from './model'
import type { Asset, AssetKind } from './model'
import { errorText, upload } from './api'

const props = defineProps<{ kind: AssetKind; label?: string; category?: string }>()
const emit = defineEmits<{ uploaded: [asset: Asset, duplicate: boolean] }>()
const input = ref<HTMLInputElement>(), hovering = ref(false), processing = ref(false)
const queue = ref<{ id: string; file: File; kind: AssetKind; category: string; progress: number
  status: 'queued' | 'uploading' | 'done' | 'error'; message: string; thumbnail: string }[]>([])
const accept = computed(() => ({
  photo: '.jpg,.jpeg,.png,.webp', background: '.jpg,.jpeg,.png,.webp', texture: '.jpg,.jpeg,.png,.webp',
  music: '.mp3,.wav,.ogg,.flac,.m4a,.aac', sound: '.mp3,.wav,.ogg,.flac,.m4a,.aac',
  video: '.mp4,.webm', font: '.woff,.woff2', model: '.glb',
})[props.kind])

function add(files: FileList | File[]) {
  queue.value.push(...Array.from(files).map(file => ({
    id: identifier(), file, kind: props.kind, category: props.category || '', progress: 0, status: 'queued' as const,
    message: '', thumbnail: '',
  })))
  void run()
}

function choose(event: Event) {
  const field = event.target as HTMLInputElement
  if (field.files) add(field.files)
  field.value = ''
}

function drop(event: DragEvent) {
  hovering.value = false
  if (event.dataTransfer?.files.length) add(event.dataTransfer.files)
}

async function run() {
  if (processing.value) return
  processing.value = true
  try {
    let item = queue.value.find(item => item.status === 'queued')
    while (item) {
      const target = item
      target.status = 'uploading'
      const form = new FormData()
      form.set('file', target.file)
      form.set('kind', target.kind)
      form.set('category', target.category)
      try {
        const result = await upload<{ asset: Asset; duplicate: boolean }>('/api/admin/assets', form, percent => { target.progress = percent })
        target.progress = 100
        target.status = 'done'
        target.thumbnail = result.asset.thumb
        target.message = result.duplicate ? '重复文件，已使用资源库中的原件' : '上传成功'
        emit('uploaded', result.asset, result.duplicate)
      } catch (error) {
        target.status = 'error'
        target.message = errorText(error)
      }
      item = queue.value.find(item => item.status === 'queued')
    }
  } finally { processing.value = false }
}

function retry(id: string) {
  const item = queue.value.find(item => item.id === id)
  if (item) { item.status = 'queued'; item.progress = 0; void run() }
}
</script>

<template>
  <div>
    <div class="upload-zone" :class="{ hovering }" @dragover.prevent="hovering = true" @dragleave.prevent="hovering = false" @drop.prevent="drop">
      <input ref="input" class="sr-only" type="file" multiple :accept="accept" :aria-label="label || '选择' + assetNames[kind]" @change="choose">
      <div><strong>{{ label || '上传' + assetNames[kind] }}</strong><p class="muted">单张或批量选择，也可以将文件拖到这里。</p></div>
      <button class="secondary" type="button" @click="input?.click()">选择文件</button>
    </div>
    <ul v-if="queue.length" class="upload-list" aria-label="上传进度">
      <li v-for="item in queue" :key="item.id">
        <img v-if="item.thumbnail" :src="item.thumbnail" alt="" loading="lazy">
        <div><strong>{{ item.file.name }}</strong><progress v-if="item.status === 'uploading'" :value="item.progress" max="100" :aria-label="item.file.name + ' 上传进度'" /><small :class="{ error: item.status === 'error' }">{{ item.message || (item.status === 'queued' ? '等待上传' : item.progress + '%') }}</small></div>
        <button v-if="item.status === 'error'" class="secondary" type="button" @click="retry(item.id)">重试</button>
      </li>
    </ul>
    <button v-if="queue.some(item => item.status === 'done')" class="quiet" type="button" @click="queue = queue.filter(item => item.status !== 'done')">收起已完成</button>
  </div>
</template>
