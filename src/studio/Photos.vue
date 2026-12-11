<script setup lang="ts">
import { computed, ref } from 'vue'
import { useStudio } from './store'
import { defaultCrop, defaultLayout, newPhoto, schema, themeKeys } from './model'
import type { Asset, Crop, Photo } from './model'
import UploadQueue from './UploadQueue.vue'
import Preview from './Preview.vue'

const studio = useStudio()
const query = ref(''), theme = ref(''), date = ref(''), selected = ref<string[]>([])
const activeId = ref(''), editor = ref('信息'), dragged = ref('')
const full = ref<HTMLDialogElement>(), fullImage = ref('')
const active = computed(() => studio.content?.photos.find(photo => photo.id === activeId.value))
const available = computed(() => studio.assets.filter(asset => asset.kind === 'photo'))
const filtered = computed(() => (studio.content?.photos || []).filter(photo => {
  const search = query.value.trim().toLowerCase()
  return (!search || [photo.name, photo.title, photo.place, photo.note].some(text => text.toLowerCase().includes(search)))
    && (!theme.value || photo.themes.length === 0 || photo.themes.some(value => value === theme.value))
    && (!date.value || photo.date.startsWith(date.value))
}))

const picture = (photo: Photo) => studio.assets.find(asset => asset.id === photo.asset)

function add(asset: Asset, duplicate = false) {
  if (!studio.content) return
  if (!studio.assets.some(item => item.id === asset.id)) studio.assets.unshift(asset)
  if (duplicate && studio.content.photos.some(photo => photo.asset === asset.id)) {
    studio.feedback('相册已包含这张图片')
    return
  }
  if (studio.content.photos.length >= 60) { studio.feedback('相册已达到 60 张，文件已保存在资源库'); return }
  studio.content.photos.push(newPhoto(asset))
}

function replace(asset: Asset) {
  if (!studio.assets.some(item => item.id === asset.id)) studio.assets.unshift(asset)
  if (active.value) { active.value.asset = asset.id; active.value.crop = defaultCrop() }
}

function move(fromId: string, toId: string) {
  const photos = studio.content?.photos
  if (!photos || fromId === toId) return
  const from = photos.findIndex(item => item.id === fromId), to = photos.findIndex(item => item.id === toId)
  if (from < 0 || to < 0) return
  const photo = photos.splice(from, 1)[0]
  photos.splice(to, 0, photo)
}
function moveStep(id: string, step: number) {
  const photos = studio.content?.photos || []
  const target = photos[photos.findIndex(item => item.id === id) + step]
  if (target) move(id, target.id)
}
function drop(id: string) { if (dragged.value) move(dragged.value, id); dragged.value = '' }
function bulk(mode: 'enable' | 'hide' | 'delete') {
  if (!studio.content || !selected.value.length) return
  const ids = new Set(selected.value)
  if (mode === 'delete') {
    if (!confirm('从草稿移除所选照片？原文件可在媒体资源中继续使用。')) return
    studio.content.photos = studio.content.photos.filter(photo => !ids.has(photo.id))
  } else {
    studio.content.photos.forEach(photo => { if (ids.has(photo.id)) photo.enabled = mode === 'enable' })
  }
  selected.value = []
}
function edit(photo: Photo) { activeId.value = photo.id; editor.value = '信息' }
function large(photo: Photo) { fullImage.value = picture(photo)?.original || ''; if (fullImage.value) full.value?.showModal() }
function adjust(key: keyof Crop, event: Event) {
  const crop = active.value?.crop
  if (!crop) return
  crop[key] = Number((event.target as HTMLInputElement).value)
  if (crop.left + crop.width > 1) crop.left = Number((1 - crop.width).toFixed(3))
  if (crop.top + crop.height > 1) crop.top = Number((1 - crop.height).toFixed(3))
}
function place(value: { id: string; x: number; y: number; z: number }) {
  const photo = studio.content?.photos.find(item => item.id === value.id)
  if (!photo) return
  Object.assign(photo.layout, { mode: 'manual', x: +value.x.toFixed(3), y: +value.y.toFixed(3), z: +value.z.toFixed(3),
    height: 0, angle: 0, radius: 0 })
  activeId.value = photo.id
  editor.value = '三维布局'
  studio.feedback('已更新照片位置')
}
const positionControls = [
  ['x', 'X 左右', -8, 8], ['y', 'Y 上下', -1, 12], ['z', 'Z 前后', -8, 8],
  ['height', '树冠高度偏移', -3, 3], ['angle', '环绕角度', -180, 180], ['radius', '中心距离偏移', -3, 3],
  ['rotation', '相片旋转', -180, 180], ['scale', '缩放比例', .35, 2.5], ['amplitude', '漂浮幅度', 0, 3],
] as const
</script>

<template>
  <section v-if="studio.content" class="page-stack">
    <header class="page-heading"><h1>相册管理</h1><p>上传冬日回忆，编排顺序并选择哪些照片挂上圣诞树。</p></header>
    <section class="studio-card">
      <UploadQueue kind="photo" label="上传照片" @uploaded="add" />
      <p class="muted detail">支持 JPG、PNG 和 WebP。单张最大 24 MB，自动压缩展示图并保留原件。</p>
    </section>
    <div class="edit-split" :class="{ 'single-pane': !active }">
      <section class="studio-card">
        <div class="card-title"><h2>照片 · {{ studio.content.photos.length }} 张</h2><select aria-label="从媒体库添加照片" value="" @change="event => { const field = event.target as HTMLSelectElement; const item = available.find(asset => asset.id === field.value); if (item) add(item); field.value = '' }"><option disabled value="">从媒体库添加</option><option v-for="asset in available" :key="asset.id" :value="asset.id">{{ asset.name }}</option></select></div>
        <div class="filter-row">
          <input v-model="query" type="search" placeholder="搜索照片、地点或回忆" aria-label="搜索照片">
          <select v-model="theme" aria-label="按主题筛选"><option value="">所有主题</option><option v-for="key in themeKeys" :key="key" :value="key">{{ schema.themes[key] }}</option></select>
          <input v-model="date" type="month" aria-label="按月份筛选">
        </div>
        <div class="row toolbar"><button type="button" class="quiet" @click="selected = filtered.map(photo => photo.id)">全选结果</button><button v-if="selected.length" type="button" class="quiet" @click="selected = []">取消选择</button><template v-if="selected.length"><small class="muted">已选 {{ selected.length }} 张</small><button type="button" class="secondary" @click="bulk('enable')">批量启用</button><button type="button" class="secondary" @click="bulk('hide')">批量隐藏</button><button type="button" class="danger" @click="bulk('delete')">批量移除</button></template></div>
        <div class="photo-grid">
          <article v-for="photo in filtered" :key="photo.id" class="media-card" :class="{ chosen: photo.id === activeId, disabled: !photo.enabled }" draggable="true"
            @dragstart="dragged = photo.id" @dragend="dragged = ''" @dragover.prevent @drop.prevent="drop(photo.id)">
            <button type="button" class="image-button" :aria-label="'编辑 ' + photo.title" @click="edit(photo)"><img v-if="picture(photo)" :src="picture(photo)?.thumb" :alt="photo.title" loading="lazy"></button>
            <div class="media-card-body">
              <label class="check"><input v-model="selected" type="checkbox" :value="photo.id" :aria-label="'选择 ' + photo.title"><span>{{ photo.title || '未命名照片' }}</span></label>
              <small class="muted">{{ photo.enabled ? (photo.on_tree ? '树体与相册' : '仅相册') : '已隐藏' }}</small>
              <div class="row compact"><button class="quiet" type="button" @click="large(photo)">全屏</button><button class="quiet" type="button" :aria-label="'前移 ' + photo.title" @click="moveStep(photo.id, -1)">↑</button><button class="quiet" type="button" :aria-label="'后移 ' + photo.title" @click="moveStep(photo.id, 1)">↓</button></div>
            </div>
          </article>
        </div>
        <p v-if="!filtered.length" class="empty">当前没有符合条件的照片。</p>
      </section>
      <aside v-if="active" class="page-stack">
        <section class="studio-card">
          <div class="card-title"><h2>{{ active.title || '编辑照片' }}</h2><button type="button" class="quiet" @click="activeId = ''">关闭</button></div>
          <div class="tabs" aria-label="照片编辑选项"><button v-for="tab in ['信息', '裁剪', '三维布局']" :key="tab" :aria-pressed="editor === tab" type="button" @click="editor = tab">{{ tab }}</button></div>
          <div v-if="editor === '信息'" class="form-stack">
            <label>图片名称<input v-model="active.name" maxlength="160"></label>
            <label>照片标题<input v-model="active.title" maxlength="160"></label>
            <label>拍摄日期<input v-model="active.date" type="date"></label>
            <label>拍摄地点<input v-model="active.place" maxlength="160"></label>
            <label>回忆文字<textarea v-model="active.note" maxlength="1200" rows="3"></textarea></label>
            <label>专属祝福<textarea v-model="active.blessing" maxlength="500" rows="2"></textarea></label>
            <label>相框样式<select v-model="active.frame"><option value="classic">原色拍立得</option><option value="gold">暖金</option><option value="frost">冰霜</option><option value="rose">玫瑰</option></select></label>
            <div class="row"><label class="check"><input v-model="active.enabled" type="checkbox">启用照片</label><label class="check"><input v-model="active.on_tree" type="checkbox">显示在树体上</label></div>
            <fieldset class="fieldset"><legend>适用主题 · 全部不选时通用</legend><label v-for="key in themeKeys" :key="key" class="check"><input v-model="active.themes" :value="key" type="checkbox">{{ schema.themes[key] }}</label></fieldset>
            <label>替换图片<select v-model="active.asset" @change="active.crop = defaultCrop()"><option v-for="asset in available" :key="asset.id" :value="asset.id">{{ asset.name }}</option></select></label>
            <details><summary>上传替换文件</summary><UploadQueue kind="photo" label="上传替换图片" @uploaded="replace" /></details>
          </div>
          <div v-else-if="editor === '裁剪'" class="form-stack">
            <div class="crop-frame"><img v-if="picture(active)" :src="picture(active)?.original" :style="{ objectPosition: active.crop.left * 100 + '% ' + active.crop.top * 100 + '%', transform: 'rotate(' + active.crop.rotate + 'deg) scale(' + active.crop.zoom + ')' }" alt="原始照片"></div>
            <p class="muted">滑动调整裁剪窗口。下方三维预览会使用实际裁剪结果。</p>
            <label>水平偏移<input type="range" min="0" :max="1 - active.crop.width" step=".01" :value="active.crop.left" @input="adjust('left', $event)"></label>
            <label>垂直偏移<input type="range" min="0" :max="1 - active.crop.height" step=".01" :value="active.crop.top" @input="adjust('top', $event)"></label>
            <label>裁剪宽度<input type="range" min=".1" max="1" step=".01" :value="active.crop.width" @input="adjust('width', $event)"></label>
            <label>裁剪高度<input type="range" min=".1" max="1" step=".01" :value="active.crop.height" @input="adjust('height', $event)"></label>
            <label>缩放<input type="range" min="1" max="4" step=".05" :value="active.crop.zoom" @input="adjust('zoom', $event)"></label>
            <div class="row"><button type="button" class="secondary" @click="active.crop.rotate = (active.crop.rotate + 90) % 360">顺时针旋转</button><button type="button" class="quiet" @click="active.crop = defaultCrop()">重置裁剪</button><button type="button" class="primary" @click="studio.checkedSave">保存裁剪</button></div>
          </div>
          <div v-else class="form-stack">
            <label>布局模式<select v-model="active.layout.mode"><option value="auto">自动分布</option><option value="manual">手动位置</option></select></label>
            <p class="muted">可拖动预览中的照片。精细调整时将布局改为手动。</p>
            <label v-for="[key, label, min, max] in positionControls" :key="key">
              <span class="range-label">{{ label }} <span class="range-value" aria-hidden="true">{{ active.layout[key] }}</span></span>
              <input v-model.number="active.layout[key]" type="range" :min="min" :max="max" step=".01"
                     :disabled="active.layout.mode === 'auto' && ['x', 'y', 'z'].includes(key)">
            </label>
            <button type="button" class="quiet" @click="active.layout = defaultLayout()">恢复自动位置</button>
          </div>
        </section>
        <Preview v-if="editor === '三维布局' || editor === '裁剪'" :layout="editor === '三维布局'" @placement="place" />
      </aside>
    </div>
    <dialog ref="full" class="studio-dialog fullscreen-image"><img :src="fullImage" alt="照片原图"><button class="secondary" type="button" @click="full?.close()">关闭预览</button></dialog>
  </section>
</template>
