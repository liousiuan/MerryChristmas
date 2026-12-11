<script setup lang="ts">
import { onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { api, errorText } from './api'
import { clone } from './model'
import type { ThemeId } from '../core/themes'
import { useStudio } from './store'

const props = defineProps<{ theme?: ThemeId; layout?: boolean; camera?: boolean }>()
const emit = defineEmits<{
  placement: [value: { id: string; x: number; y: number; z: number }]
  detection: [value: { pose: string; hands: number; score: number | null; pending?: string }]
  trigger: [value: { gesture: string; action: string }]
}>()
const studio = useStudio()
const frame = ref<HTMLIFrameElement>()
const error = ref(''), ready = ref(false)
let generation = 0, timer = 0
let pendingGift: string | undefined
let pendingCamera = false

function post(data: Record<string, unknown>) { frame.value?.contentWindow?.postMessage(data, location.origin) }

async function render() {
  if (!studio.content || !ready.value) return
  const current = ++generation
  const draft = clone(studio.content)
  const testId = pendingGift
  if (props.theme) draft.theme = props.theme
  if (testId) {
    const current = draft.gifts.find(item => item.id === testId)
    if (current) { current.enabled = true; current.trigger = 'manual' }
  }
  try {
    const config = await api('/api/admin/preview', 'POST', draft)
    if (current !== generation) return
    error.value = ''
    post({ type: 'studio:render', config, layout: props.layout, gesturePreview: props.camera })
    if (testId) {
      pendingGift = undefined
      post({ type: 'studio:test-gift', id: testId })
    }
    if (pendingCamera) {
      pendingCamera = false
      post({ type: 'studio:camera' })
    }
  } catch (reason) {
    if (current === generation) {
      pendingGift = undefined
      pendingCamera = false
      error.value = errorText(reason)
    }
  }
}

function queue() {
  clearTimeout(timer)
  generation++
  timer = window.setTimeout(() => void render(), 185)
}

function message(event: MessageEvent) {
  if (event.origin !== location.origin || event.source !== frame.value?.contentWindow || !event.data) return
  const data = event.data
  switch (data.type) {
    case 'studio:ready': ready.value = true; queue(); break
    case 'studio:placement': emit('placement', data); break
    case 'studio:detection': emit('detection', data); break
    case 'studio:trigger': emit('trigger', data); break
  }
}

function testGift(id: string) {
  pendingGift = id
  queue()
}
function toggleCamera() {
  pendingCamera = true
  queue()
}

onMounted(() => window.addEventListener('message', message))
onBeforeUnmount(() => {
  window.removeEventListener('message', message)
  clearTimeout(timer)
  generation++
})
watch(() => [studio.content, props.theme, props.layout, props.camera], queue, { deep: true })
defineExpose({ testGift, toggleCamera })
</script>

<template>
  <section class="studio-card preview-card">
    <div class="card-title"><div><h2>三维预览</h2><p class="muted">{{ layout ? '在画面中拖动树上的照片以保存位置。' : '使用正式前台的渲染器。' }}</p></div><a href="/preview" rel="noopener" target="_blank" class="quiet" @click.prevent="studio.openPreview">全屏预览 ↗</a></div>
    <iframe ref="frame" src="/preview" title="草稿三维预览" allow="camera; fullscreen" class="preview-frame" />
    <p v-if="error" class="error" role="alert">{{ error }}</p>
  </section>
</template>
