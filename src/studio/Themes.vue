<script setup lang="ts">
import { computed, ref } from 'vue'
import { useStudio } from './store'
import { clone, emptyTheme, schema, themeKeys } from './model'
import type { Control, ThemeConfig, Value } from './model'
import type { ThemeId } from '../core/themes'
import Preview from './Preview.vue'
import AssetPicker from './AssetPicker.vue'

const studio = useStudio()
const chosen = ref<ThemeId>(studio.content?.theme || 'starry'), group = ref('圣诞树')
const destination = ref<ThemeId>('sakura'), presetName = ref(''), importing = ref<HTMLInputElement>()
const controls = Object.entries(schema.rules) as [Control, (typeof schema.rules)[Control]][]
const groups = [...new Set(controls.map(([, rule]) => rule.section))]
const theme = computed(() => studio.content?.themes[chosen.value])
const value = (key: Control) => theme.value?.params[key] ?? schema.rules[key].default
const set = (key: Control, newValue: Value) => { if (theme.value) theme.value.params[key] = newValue }
function clear(key: Control) { if (theme.value) delete theme.value.params[key] }
function defaults() { if (studio.content) studio.content.themes[chosen.value] = emptyTheme() }
function copyTo() {
  if (!studio.content || !theme.value || destination.value === chosen.value) return
  studio.content.themes[destination.value] = clone(theme.value)
  studio.feedback('已复制到' + schema.themes[destination.value])
}
function bookmark() {
  const name = presetName.value.trim()
  if (!theme.value || !studio.content || !name) return
  if (studio.content.presets.length >= 24) { studio.feedback('最多保存 24 个主题预设'); return }
  studio.content.presets.push({ name, theme: clone(theme.value) })
  presetName.value = ''
}
function loadPreset(value: ThemeConfig) { if (studio.content) studio.content.themes[chosen.value] = clone(value) }
function exportTheme() {
  const href = URL.createObjectURL(new Blob([JSON.stringify(theme.value, null, 2)], { type: 'application/json' }))
  Object.assign(document.createElement('a'), { href, download: schema.themes[chosen.value] + '-主题.json' }).click()
  window.setTimeout(() => URL.revokeObjectURL(href), 1000)
}
async function importTheme(event: Event) {
  const input = event.target as HTMLInputElement
  const file = input.files?.[0]
  input.value = ''
  if (!file || !studio.content) return
  await studio.safe(async () => {
    if (file.size > 64 * 1024) throw new Error('主题文件需小于 64 KB。')
    const candidate = JSON.parse(await file.text())
    if (!candidate || typeof candidate.params !== 'object' || Array.isArray(candidate.params)) throw new Error('请选择 Studio 导出的主题配置。')
    const content = clone(studio.content!)
    content.themes[chosen.value] = candidate
    const { api } = await import('./api')
    await api('/api/admin/preview', 'POST', content)
    loadPreset(candidate)
    studio.feedback('主题配置已导入草稿')
  })
}
</script>

<template>
  <section v-if="studio.content && theme" class="page-stack">
    <header class="page-heading"><h1>主题编辑器</h1><p>调整各主题的视觉细节，并在右侧对照真实场景。</p></header>
    <div class="tabs theme-tabs" aria-label="艺术主题"><button v-for="key in themeKeys" :key="key" type="button" :aria-pressed="chosen === key" @click="chosen = key">{{ schema.themes[key] }}</button><button type="button" class="secondary" :disabled="studio.content.theme === chosen" @click="studio.content.theme = chosen">{{ studio.content.theme === chosen ? '当前默认主题' : '设为默认主题' }}</button></div>
    <div class="edit-split">
      <div class="page-stack">
        <section class="studio-card">
          <div class="card-title"><h2>{{ schema.themes[chosen] }}</h2><button type="button" class="quiet" @click="defaults">恢复主题默认</button></div>
          <div class="tabs" aria-label="主题参数分组"><button v-for="section in groups" :key="section" type="button" :aria-pressed="group === section" @click="group = section">{{ section }}</button></div>
          <div class="form-stack">
            <label v-for="[key, rule] in controls.filter(([, rule]) => rule.section === group)" :key="key" :class="{ check: typeof rule.default === 'boolean' }">
              <template v-if="typeof rule.default === 'boolean'"><input type="checkbox" :checked="Boolean(value(key))" @change="set(key, ($event.target as HTMLInputElement).checked)">{{ rule.label }}</template>
              <template v-else-if="'min' in rule"><span class="range-label">{{ rule.label }} <span class="range-value" aria-hidden="true">{{ value(key) }}</span></span><input type="range" :min="rule.min" :max="rule.max" :step="rule.step" :value="value(key)" @input="set(key, Number(($event.target as HTMLInputElement).value))"></template>
              <template v-else><span>{{ rule.label }}</span><span class="row"><input type="color" :value="String(value(key) || '#ffcc99')" @input="set(key, ($event.target as HTMLInputElement).value)"><button type="button" class="quiet" @click.prevent="clear(key)">{{ value(key) ? '恢复主题色' : '使用主题色' }}</button></span></template>
            </label>
            <p v-if="group === '圣诞树' && Number(value('particleCount')) > 80000" class="muted detail">粒子超过 8 万时，低性能设备可能出现掉帧。</p>
            <AssetPicker v-if="group === '圣诞树'" v-model="theme.texture" label="自定义粒子纹理" :kinds="['texture', 'photo']" placeholder="主题内置纹理" />
            <AssetPicker v-if="group === '环境'" v-model="theme.background" label="自定义背景" :kinds="['background', 'photo']" placeholder="主题内置背景" />
          </div>
        </section>
        <section class="studio-card page-stack">
          <h2>主题配置与预设</h2>
          <div class="row"><select v-model="destination" aria-label="要复制到的主题"><option v-for="key in themeKeys" :key="key" :value="key">{{ schema.themes[key] }}</option></select><button type="button" class="secondary" :disabled="destination === chosen" @click="copyTo">复制配置</button></div>
          <div class="row"><input v-model="presetName" maxlength="120" placeholder="预设名称" aria-label="预设名称"><button type="button" class="secondary" :disabled="!presetName.trim()" @click="bookmark">保存预设</button></div>
          <div v-for="(preset, index) in studio.content.presets" :key="index" class="row spread"><span>{{ preset.name }}</span><span class="row"><button type="button" class="quiet" @click="loadPreset(preset.theme)">应用</button><button type="button" class="quiet" @click="studio.content.presets.splice(index, 1)">移除</button></span></div>
          <div class="row"><button type="button" class="secondary" @click="importing?.click()">导入 JSON</button><button type="button" class="secondary" @click="exportTheme">导出当前主题</button><input ref="importing" class="sr-only" type="file" accept=".json" aria-label="导入主题配置" @change="importTheme"></div>
        </section>
      </div>
      <Preview :theme="chosen" />
    </div>
  </section>
</template>
