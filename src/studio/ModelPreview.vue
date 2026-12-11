<script setup lang="ts">
import { nextTick, onBeforeUnmount, ref, watch } from 'vue'

const props = defineProps<{ src: string }>()
const canvas = ref<HTMLCanvasElement>(), failed = ref(false)
let dispose: (() => void) | undefined
let generation = 0

watch(() => props.src, async src => {
  const current = ++generation
  dispose?.()
  failed.value = false
  await nextTick()
  const { showModel } = await import('../scene/model-preview')
  if (current !== generation || !canvas.value) return
  dispose = showModel(canvas.value, src, () => { failed.value = true })
}, { immediate: true })
onBeforeUnmount(() => { generation++; dispose?.() })
</script>

<template>
  <canvas v-show="!failed" ref="canvas" class="asset-model" aria-label="GLB 模型预览，可拖动旋转" />
  <p v-if="failed" class="muted">这个 GLB 模型无法在当前浏览器预览。</p>
</template>
