<script setup lang="ts">
import { computed, onBeforeUnmount, ref } from 'vue'
import { api } from './api'
import { assetNames, formatSize, formatTime } from './model'
import type { Asset, AssetKind } from './model'
import { useStudio } from './store'
import UploadQueue from './UploadQueue.vue'
import ModelPreview from './ModelPreview.vue'

const studio = useStudio()
const name = ref(''), filter = ref(''), categoryFilter = ref('')
const kind = ref<AssetKind>('photo'), category = ref('')
const selected = ref<Asset>(), editing = ref<HTMLDialogElement>()
const editName = ref(''), editCategory = ref('')
let specimen: FontFace | undefined
const fontReady = ref(false)
const categories = computed(() => [...new Set(studio.assets.map(asset => asset.category).filter(Boolean))].sort())
const assets = computed(() => studio.assets.filter(asset => (!filter.value || asset.kind === filter.value)
  && (!categoryFilter.value || asset.category === categoryFilter.value)
  && (asset.name + asset.category).toLowerCase().includes(name.value.trim().toLowerCase())))

function added(asset: Asset, duplicate: boolean) {
  if (!studio.assets.some(item => item.id === asset.id)) studio.assets.unshift(asset)
  if (duplicate) studio.feedback('已找到相同内容的媒体资源')
  void studio.refreshInfo().catch(() => {})
}
function inspect(asset: Asset) {
  clearSpecimen()
  selected.value = asset
  editName.value = asset.name
  editCategory.value = asset.category
  editing.value?.showModal()
  if (asset.kind === 'font') {
    const face = new FontFace('StudioAssetSpecimen', 'url("' + asset.url + '")')
    specimen = face
    void face.load().then(loaded => {
      if (specimen !== loaded) return
      document.fonts.add(loaded)
      fontReady.value = true
    }).catch(() => {})
  }
}
function clearSpecimen() {
  if (specimen) document.fonts.delete(specimen)
  specimen = undefined
  fontReady.value = false
}
onBeforeUnmount(clearSpecimen)
function save() {
  if (!selected.value) return
  const id = selected.value.id
  return studio.safe(async () => {
    await api('/api/admin/assets/' + id, 'PATCH', { name: editName.value, category: editCategory.value })
    await studio.refreshAssets()
    editing.value?.close()
    studio.feedback('已更新媒体信息')
  })
}
function remove(asset: Asset) {
  if (asset.references.length || asset.builtin || !confirm('删除「' + asset.name + '」的原件与展示文件？')) return
  return studio.safe(async () => {
    await studio.save()
    await api('/api/admin/assets/' + asset.id, 'DELETE')
    await Promise.all([studio.refreshAssets(), studio.refreshInfo()])
    studio.feedback('资源已移除')
  })
}
</script>

<template>
  <section class="page-stack">
    <header class="page-heading"><h1>媒体资源</h1><p>统一管理原件、分类与引用。草稿及历史发布使用的资源受到保护。</p></header>
    <section class="studio-card page-stack">
      <div class="form-grid"><label>上传类型<select v-model="kind"><option v-for="(label, key) in assetNames" :key="key" :value="key">{{ label }}</option></select></label><label>自定义分类<input v-model="category" maxlength="80" placeholder="例如 家庭回忆"></label></div>
      <UploadQueue :kind="kind" :category="category" @uploaded="added" />
    </section>
    <section class="studio-card page-stack">
      <div class="card-title"><h2>资源库</h2><button class="quiet" type="button" @click="studio.safe(studio.refreshAssets)">刷新引用</button></div>
      <div class="filter-row"><input v-model="name" placeholder="搜索名称或分类" aria-label="搜索资源"><select v-model="filter" aria-label="媒体类型"><option value="">所有类型</option><option v-for="(label, key) in assetNames" :key="key" :value="key">{{ label }}</option></select><select v-model="categoryFilter" aria-label="资源分类"><option value="">所有分类</option><option v-for="item in categories" :key="item" :value="item">{{ item }}</option></select></div>
      <div class="table-scroll"><table><thead><tr><th>资源</th><th>类型与分类</th><th>文件大小</th><th>上传时间</th><th>引用</th><th>操作</th></tr></thead>
        <tbody><tr v-for="asset in assets" :key="asset.id">
          <td><button type="button" class="asset-link" @click="inspect(asset)"><img v-if="asset.thumb" :src="asset.thumb" alt="" loading="lazy"><span>{{ asset.name }}</span></button></td>
          <td>{{ assetNames[asset.kind] }}<small v-if="asset.category">{{ asset.category }}</small></td>
          <td>{{ formatSize(asset.size) }} · {{ asset.extension }}</td><td>{{ formatTime(asset.created_at) }}</td>
          <td><span :title="asset.references.join('、')">{{ asset.references.length }} 处</span></td>
          <td><button type="button" class="quiet" @click="inspect(asset)">预览与编辑</button><button type="button" class="danger" :title="asset.references.join('、') || (asset.builtin ? '系统示例' : '')" :disabled="asset.builtin || asset.references.length > 0" @click="remove(asset)">删除</button></td>
        </tr></tbody>
      </table></div><p v-if="!assets.length" class="empty">没有符合筛选条件的资源。</p>
    </section>
    <dialog ref="editing" class="studio-dialog" @close="clearSpecimen(); selected = undefined">
      <form v-if="selected" class="form-stack" @submit.prevent="save">
        <div class="card-title"><h2>资源详情</h2><a class="quiet" :href="selected.original" download>下载原件</a></div>
        <img v-if="selected.thumb" :src="selected.url" class="asset-preview" :alt="selected.name">
        <audio v-else-if="selected.mime.startsWith('audio/')" controls preload="none" :src="selected.url" />
        <video v-else-if="selected.mime.startsWith('video/')" controls preload="metadata" :src="selected.url" />
        <ModelPreview v-else-if="selected.kind === 'model'" :src="selected.url" />
        <p v-else-if="selected.kind === 'font'" class="font-specimen" :style="{ fontFamily: fontReady ? 'StudioAssetSpecimen' : undefined }">星愿 · Christmas 01234</p>
        <p class="muted">{{ selected.mime }} · {{ formatSize(selected.size) }}<span v-if="selected.width"> · {{ selected.width }} × {{ selected.height }}</span></p>
        <label>资源名称<input v-model="editName" maxlength="160" required></label>
        <label>自定义分类<input v-model="editCategory" maxlength="80"></label>
        <div v-if="selected.references.length"><h3>引用位置</h3><ul class="reference-list"><li v-for="item in selected.references" :key="item">{{ item }}</li></ul></div>
        <div class="row end"><button class="secondary" type="button" @click="editing?.close()">取消</button><button class="primary" type="submit">保存资源</button></div>
      </form>
    </dialog>
  </section>
</template>
