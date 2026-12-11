<script setup lang="ts">
import { computed, nextTick, ref } from 'vue'
import { useStudio } from './store'
import AssetPicker from './AssetPicker.vue'
import { richText } from '../ui/rich-text'

const studio = useStudio(), letter = ref<HTMLTextAreaElement>()
const copy = computed(() => studio.content?.messages)
const fields = [
  ['recipient', '收礼人'], ['sender', '赠送人'], ['date', '纪念日期'], ['title', '首页标题'], ['subtitle', '首页副标题'],
  ['wishTitle', '许愿面板标题'], ['wishPrompt', '许愿输入提示'], ['wishDone', '许愿完成祝福'],
  ['heartText', '爱心动画文案'], ['giftTitle', '礼物标题'], ['giftHint', '礼物开启提示'], ['ending', '结束语'],
] as const

async function format(left: string, right: string) {
  const field = letter.value, messages = copy.value
  if (!field || !messages) return
  const start = field.selectionStart, end = field.selectionEnd
  const selection = messages.letter.slice(start, end) || '文字'
  messages.rich = true
  messages.letter = (messages.letter.slice(0, start) + left + selection + right + messages.letter.slice(end)).slice(0, 6000)
  await nextTick()
  field.focus()
  field.setSelectionRange(start + left.length, start + left.length + selection.length)
}
</script>

<template>
  <section v-if="copy" class="page-stack">
    <header class="page-heading"><h1>祝福与情书</h1><p>修改场景里显示的名字、提示和祝福。首页标题留空时显示各主题原有名称。</p></header>
    <section class="studio-card page-stack">
      <h2>场景文字</h2>
      <div class="form-grid"><label v-for="[field, label] in fields" :key="field">{{ label }}<input v-model="copy[field]" :type="field === 'date' ? 'date' : 'text'" maxlength="160"></label></div>
      <label>圣诞祝福<textarea v-model="copy.blessing" maxlength="6000" rows="3"></textarea></label>
    </section>
    <div class="edit-split">
      <section class="studio-card page-stack">
        <div class="card-title"><h2>最终情书</h2><label class="check"><input v-model="copy.rich" type="checkbox">启用排版</label></div>
        <div class="row compact"><button type="button" class="secondary" @click="format('## ', '')">标题</button><button type="button" class="secondary" @click="format('**', '**')">加粗</button><button type="button" class="secondary" @click="format('*', '*')">斜体</button><button type="button" class="secondary" @click="format('', '\n\n')">分段</button></div>
        <label>情书正文<textarea ref="letter" v-model="copy.letter" rows="10" maxlength="6000"></textarea></label>
        <div class="form-grid">
          <label>字体<select v-model="copy.font"><option value="scene">主题默认</option><option value="serif">宋体</option><option value="sans">黑体</option><option value="hand">楷体</option></select></label>
          <AssetPicker v-model="copy.fontAsset" label="使用上传字体" :kinds="['font']" />
          <label>字号<input v-model.number="copy.size" type="number" min="12" max="36"></label>
          <label>文字颜色<span class="row"><input type="color" :value="copy.color || '#ffefd3'" @input="copy.color = ($event.target as HTMLInputElement).value"><button class="quiet" type="button" @click.prevent="copy.color = ''">主题色</button></span></label>
          <label>打字间隔（毫秒）<input v-model.number="copy.typing" type="number" min="0" max="150"></label>
          <label>淡入时间（秒）<input v-model.number="copy.fade" type="number" min="0" max="5" step=".05"></label>
          <label>显示时机<select v-model="copy.showAt"><option value="open">打开礼盒后</option><option value="afterHeart">爱心动画中</option><option value="concept">进入画面时</option></select></label>
          <label>背景装饰<select v-model="copy.decoration"><option value="none">主题默认</option><option value="snow">雪点</option><option value="stars">星光</option></select></label>
        </div>
        <label class="check"><input v-model="copy.autoScroll" type="checkbox">打开时自动滚动</label>
      </section>
      <section class="studio-card copy-preview">
        <h2>排版预览</h2>
        <div class="letter-preview" :data-decoration="copy.decoration" :style="{ fontSize: copy.size + 'px', color: copy.color || undefined, fontFamily: { scene: undefined, serif: 'Songti SC, SimSun, serif', sans: 'Microsoft YaHei, sans-serif', hand: 'KaiTi, cursive' }[copy.font] }">
          <div v-if="copy.rich" v-html="richText(copy.letter)" />
          <p v-else class="preserve-lines">{{ copy.letter }}</p>
        </div>
      </section>
    </div>
  </section>
</template>
