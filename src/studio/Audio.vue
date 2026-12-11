<script setup lang="ts">
import { computed, ref } from 'vue'
import { identifier, trackNames } from './model'
import type { Asset, TrackScope } from './model'
import { useStudio } from './store'
import UploadQueue from './UploadQueue.vue'

const studio = useStudio(), kind = ref<'music' | 'sound'>('music')
const scope = ref<TrackScope>('global'), dragging = ref('')
const settings = computed(() => studio.content?.audio)
const library = computed(() => studio.assets.filter(asset => asset.kind === 'music' || asset.kind === 'sound'))

function add(asset: Asset) {
  if (!studio.assets.some(item => item.id === asset.id)) studio.assets.unshift(asset)
  if (!settings.value || settings.value.tracks.length >= 100) return
  const target = asset.kind === 'sound' && ['global', 'sakura', 'aurora', 'starry'].includes(scope.value) ? 'gift' : scope.value
  if (settings.value.tracks.some(track => track.asset === asset.id && track.scope === target)) {
    studio.feedback('该轨道已在当前列表中')
    return
  }
  settings.value.tracks.push({ id: identifier(), title: asset.name, asset: asset.id, scope: target,
    enabled: true, loop: false, volume: 1 })
}

function move(fromId: string, toId: string) {
  const tracks = settings.value?.tracks
  if (!tracks || fromId === toId) return
  const start = tracks.findIndex(track => track.id === fromId), end = tracks.findIndex(track => track.id === toId)
  if (start >= 0 && end >= 0) tracks.splice(end, 0, tracks.splice(start, 1)[0])
}

function step(id: string, by: number) {
  const tracks = settings.value?.tracks ?? []
  const target = tracks[tracks.findIndex(track => track.id === id) + by]
  if (target) move(id, target.id)
}
</script>

<template>
  <section v-if="settings" class="page-stack">
    <header class="page-heading"><h1>音乐与音效</h1><p>主题音乐优先播放。没有主题曲目时，使用全局列表或内置旋律。</p></header>
    <div class="edit-split">
      <section class="studio-card page-stack">
        <h2>播放设置</h2>
        <div class="row"><label class="check"><input v-model="settings.enabled" type="checkbox">启用音乐</label><label class="check"><input v-model="settings.effects" type="checkbox">启用交互音效</label><label class="check"><input v-model="settings.loop" type="checkbox">循环播放列表</label></div>
        <label><span class="range-label">总音量 <span class="range-value" aria-hidden="true">{{ Math.round(settings.volume * 100) }}%</span></span><input v-model.number="settings.volume" type="range" min="0" max="1" step=".01"></label>
        <label><span class="range-label">淡入淡出 <span class="range-value" aria-hidden="true">{{ settings.fade }} 秒</span></span><input v-model.number="settings.fade" type="range" min="0" max="4" step=".1"></label>
        <label><span class="range-label">粒子音乐响应 <span class="range-value" aria-hidden="true">{{ settings.react }}</span></span><input v-model.number="settings.react" type="range" min="0" max="2" step=".05"></label>
      </section>
      <section class="studio-card page-stack">
        <h2>添加音频</h2>
        <div class="form-grid"><label>资源分类<select v-model="kind"><option value="music">音乐</option><option value="sound">音效</option></select></label><label>添加到<select v-model="scope"><option v-for="(label, key) in trackNames" :key="key" :value="key">{{ label }}</option></select></label></div>
        <UploadQueue :kind="kind" :label="kind === 'music' ? '上传音乐' : '上传音效'" @uploaded="add" />
        <label>或从资源库添加<select value="" @change="event => { const field = event.target as HTMLSelectElement; const asset = library.find(item => item.id === field.value); if (asset) add(asset); field.value = '' }"><option disabled value="">选择已有音频</option><option v-for="asset in library" :key="asset.id" :value="asset.id">{{ asset.name }}</option></select></label>
      </section>
    </div>
    <section class="studio-card page-stack">
      <div class="card-title"><h2>播放列表</h2><span class="muted">拖动调整顺序</span></div>
      <article v-for="(track, i) in settings.tracks" :key="track.id" class="entry-card" draggable="true"
               @dragstart="dragging = track.id" @dragend="dragging = ''" @dragover.prevent @drop.prevent="move(dragging, track.id)">
        <div class="form-grid">
          <label>曲目名称<input v-model="track.title" maxlength="160"></label>
          <label>适用位置<select v-model="track.scope"><option v-for="(label, key) in trackNames" :key="key" :value="key">{{ label }}</option></select></label>
          <label>替换音频<select v-model="track.asset"><option v-for="asset in library" :key="asset.id" :value="asset.id">{{ asset.name }}</option></select></label>
          <label><span class="range-label">曲目音量 <span class="range-value" aria-hidden="true">{{ Math.round(track.volume * 100) }}%</span></span><input v-model.number="track.volume" type="range" min="0" max="1" step=".01"></label>
        </div>
        <div class="row">
          <audio :aria-label="'试听 ' + track.title" controls preload="none" :src="library.find(asset => asset.id === track.asset)?.url" />
          <label class="check"><input v-model="track.enabled" type="checkbox">启用</label><label class="check"><input v-model="track.loop" type="checkbox">单曲循环</label>
          <button type="button" class="quiet" :aria-label="'前移 ' + track.title" @click="step(track.id, -1)">↑</button><button type="button" class="quiet" :aria-label="'后移 ' + track.title" @click="step(track.id, 1)">↓</button>
          <button type="button" class="danger" @click="settings.tracks.splice(i, 1)">移除轨道</button>
        </div>
      </article>
      <p v-if="!settings.tracks.length" class="empty">暂无上传曲目，前台使用主题内置旋律。</p>
    </section>
  </section>
</template>
