<script setup lang="ts">
import { computed, ref } from 'vue'
import { actionNames, gestureNames } from './model'
import type { Gesture } from './model'
import { useStudio } from './store'
import Preview from './Preview.vue'

const studio = useStudio(), preview = ref<InstanceType<typeof Preview>>()
const detection = ref<{ pose: string; hands: number; score: number | null; pending?: string }>()
const entries = ref<{ gesture: string; action: string; at: string }[]>([])
const conflicts = computed(() => (studio.content?.gifts || []).filter(gift => gift.enabled && gift.trigger === 'gesture'
  && studio.content?.gestures.mapping[gift.gesture] !== 'none'))
const names = { ...gestureNames, idle: '等待手部', zoom: '双掌缩放' }
const show = (key: string) => names[key as keyof typeof names] || key
function record(event: { gesture: string; action: string }) {
  entries.value = [{ ...event, at: new Date().toLocaleTimeString('zh-CN') }, ...entries.value].slice(0, 12)
}
</script>

<template>
  <section v-if="studio.content" class="page-stack">
    <header class="page-heading"><h1>手势管理</h1><p>配置识别动作。摄像头画面和手部关键点在浏览器本地处理。</p></header>
    <div class="edit-split">
      <div class="page-stack">
        <section class="studio-card page-stack">
          <div class="card-title"><h2>手势映射</h2><label class="check"><input v-model="studio.content.gestures.enabled" type="checkbox">启用手势</label></div>
          <div class="form-grid">
            <label v-for="(label, key) in gestureNames" :key="key">{{ label }}<select v-model="studio.content.gestures.mapping[key as Gesture]"><option v-for="(name, action) in actionNames" :key="action" :value="action">{{ name }}</option></select></label>
          </div>
          <p v-for="gift in conflicts" :key="gift.id" class="error" role="alert">{{ gift.title }} 与「{{ gestureNames[gift.gesture] }}」场景映射冲突。</p>
        </section>
        <section class="studio-card page-stack">
          <h2>识别参数</h2>
          <label><span class="range-label">灵敏度 <span class="range-value" aria-hidden="true">{{ studio.content.gestures.sensitivity }}</span></span><input v-model.number="studio.content.gestures.sensitivity" type="range" min="0" max="1" step=".01"></label>
          <label><span class="range-label">检测门槛 <span class="range-value" aria-hidden="true">{{ studio.content.gestures.confidence }}</span></span><input v-model.number="studio.content.gestures.confidence" type="range" min=".25" max=".95" step=".01"></label>
          <div class="form-grid"><label>连续帧数 · 0 自动<input v-model.number="studio.content.gestures.frames" type="number" min="0" max="20"></label><label>冷却毫秒 · 0 默认<input v-model.number="studio.content.gestures.cooldown" type="number" min="0" max="5000" step="10"></label><label>保持毫秒 · 0 自动<input v-model.number="studio.content.gestures.hold" type="number" min="0" max="2500" step="10"></label></div>
          <div class="row"><label class="check"><input v-model="studio.content.gestures.twoHands" type="checkbox">双手识别</label><label class="check"><input v-model="studio.content.gestures.mirror" type="checkbox">镜像预览</label></div>
        </section>
      </div>
      <div class="page-stack">
        <Preview ref="preview" camera @detection="detection = $event" @trigger="record" />
        <section class="studio-card page-stack">
          <div class="card-title"><h2>识别记录</h2><button type="button" class="secondary" @click="preview?.toggleCamera()">切换测试摄像头</button></div>
          <p>{{ detection ? show(detection.pending || detection.pose) : '等待开启摄像头' }} <span v-if="detection" class="muted">· {{ detection.hands }} 只手<span v-if="typeof detection.score === 'number'"> · 左右手分类置信度 {{ Math.round(detection.score * 100) }}%</span></span></p>
          <ul v-if="entries.length" class="reference-list"><li v-for="(item, i) in entries" :key="i">{{ item.at }} · {{ show(item.gesture) }} → {{ actionNames[item.action as keyof typeof actionNames] || item.action }}</li></ul>
          <p v-else class="muted">识别到动作后会在这里记录触发结果。</p>
        </section>
      </div>
    </div>
  </section>
</template>
