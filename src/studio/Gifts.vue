<script setup lang="ts">
import { computed, ref } from 'vue'
import { giftNames, gestureNames, newGift } from './model'
import { useStudio } from './store'
import Preview from './Preview.vue'
import AssetPicker from './AssetPicker.vue'

const studio = useStudio(), chosen = ref(studio.content?.gifts[0]?.id ?? '')
const preview = ref<InstanceType<typeof Preview>>()
const gift = computed(() => studio.content?.gifts.find(item => item.id === chosen.value))
const conflict = computed(() => {
  if (!gift.value?.enabled || !studio.content) return ''
  const item = gift.value
  if (item.trigger === 'gesture' && studio.content.gestures.mapping[item.gesture] !== 'none') {
    return '此手势已用于场景操作。请先在手势页停用对应映射。'
  }
  if (item.trigger === 'keyboard' && (!item.shortcut || '123awhgfm'.includes(item.shortcut))) {
    return '请选择未被场景占用的字母或数字键。'
  }
  return ''
})

function add() {
  if (!studio.content || studio.content.gifts.length >= 24) return
  const item = newGift()
  studio.content.gifts.push(item)
  chosen.value = item.id
}
function remove() {
  if (!studio.content || !gift.value || !confirm('从草稿移除此彩蛋？')) return
  studio.content.gifts = studio.content.gifts.filter(item => item.id !== chosen.value)
  chosen.value = studio.content.gifts[0]?.id ?? ''
}
</script>

<template>
  <section v-if="studio.content" class="page-stack">
    <header class="page-heading"><h1>礼物与彩蛋</h1><p>设置触发条件，在三维预览中直接试播。</p></header>
    <div class="tabs" aria-label="彩蛋列表"><button v-for="item in studio.content.gifts" :key="item.id" type="button" :aria-pressed="chosen === item.id" @click="chosen = item.id">{{ item.title }}</button><button type="button" class="secondary" @click="add">新建彩蛋</button></div>
    <div v-if="gift" class="edit-split">
      <div class="page-stack">
        <section class="studio-card page-stack">
          <div class="card-title"><h2>彩蛋配置</h2><label class="check"><input v-model="gift.enabled" type="checkbox">启用彩蛋</label></div>
          <div class="form-grid">
            <label>彩蛋名称<input v-model="gift.title" maxlength="160"></label>
            <label>彩蛋类型<select v-model="gift.kind"><option v-for="(label, key) in giftNames" :key="key" :value="key">{{ label }}</option></select></label>
            <label>触发方式<select v-model="gift.trigger"><option value="manual">点击树下礼物</option><option value="heart">完成爱心动画</option><option value="wish">完成许愿</option><option value="gesture">指定手势</option><option value="keyboard">快捷键</option><option value="photo">打开树上照片</option></select></label>
            <label v-if="gift.trigger === 'gesture'">触发手势<select v-model="gift.gesture"><option v-for="(label, key) in gestureNames" :key="key" :value="key">{{ label }}</option></select></label>
            <label v-if="gift.trigger === 'keyboard'">键盘快捷键<input v-model="gift.shortcut" maxlength="1" @input="gift.shortcut = gift.shortcut.toLowerCase()"></label>
            <label>前置条件<select v-model="gift.condition"><option value="none">无</option><option value="wish">完成过许愿</option><option value="heart">播放过爱心</option><option value="album">打开过相册</option></select></label>
            <label>播放次数上限 · 0 不限<input v-model.number="gift.limit" type="number" min="0" max="30"></label>
            <label>动画时长 · 0 为默认<input v-model.number="gift.duration" type="number" min="0" max="60" step=".1"></label>
            <label>结束后的场景<select v-model="gift.after"><option value="stay">保留当前状态</option><option value="tree">回到树形</option><option value="scatter">保持散开</option></select></label>
            <label>内置礼物<select v-model="gift.model"><option value="globe">雪球</option><option value="ring">戒指</option><option value="crystal">冰晶</option><option value="necklace">项链</option><option value="letter">情书</option></select></label>
          </div>
          <label>彩蛋文字<textarea v-model="gift.text" maxlength="6000" rows="4" placeholder="留空使用情书或对应的场景文字"></textarea></label>
          <div class="form-grid"><AssetPicker v-model="gift.image" label="图片资源" :kinds="['photo', 'background']" /><AssetPicker v-model="gift.audio" label="音乐资源" :kinds="['music', 'sound']" /><AssetPicker v-model="gift.video" label="祝福视频" :kinds="['video']" /><AssetPicker v-model="gift.modelAsset" label="自定义 GLB 模型" :kinds="['model']" /></div>
          <p v-if="conflict" class="error" role="alert">{{ conflict }}</p>
          <div class="row"><button type="button" class="primary" :disabled="Boolean(conflict)" @click="preview?.testGift(gift.id)">测试彩蛋</button><button type="button" class="danger" @click="remove">移除彩蛋</button></div>
        </section>
        <section class="studio-card page-stack">
          <div class="card-title"><h2>动画时间线</h2><button type="button" class="secondary" :disabled="gift.timeline.length >= 24" @click="gift.timeline.push({ at: 0, kind: 'text', text: '', zoom: 0 })">添加步骤</button></div>
          <div v-for="(cue, i) in gift.timeline" :key="i" class="form-grid entry-card">
            <label>起始秒数<input v-model.number="cue.at" type="number" min="0" max="60" step=".1"></label>
            <label>动作<select v-model="cue.kind"><option value="text">显示文字</option><option value="music">播放彩蛋音乐</option><option value="camera">移动镜头</option><option value="heart">触发爱心</option><option value="meteor">绘制流星</option><option value="tree">聚合</option><option value="scatter">散开</option></select></label>
            <label v-if="cue.kind === 'text'">字幕<input v-model="cue.text" maxlength="160"></label>
            <label v-if="cue.kind === 'camera'">镜头缩放<input v-model.number="cue.zoom" type="range" min="-.5" max=".5" step=".01"></label>
            <button class="quiet" type="button" @click="gift.timeline.splice(i,1)">删除步骤</button>
          </div>
          <p v-if="!gift.timeline.length" class="muted">可按秒安排字幕、音乐、镜头和场景动作。</p>
        </section>
      </div>
      <Preview ref="preview" />
    </div>
    <p v-else class="empty">还没有彩蛋，点击「新建彩蛋」开始。</p>
  </section>
</template>
