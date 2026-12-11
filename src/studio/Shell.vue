<script setup lang="ts">
import { onMounted, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { api } from './api'
import { useStudio } from './store'

const store = useStudio(), router = useRouter(), route = useRoute()
const nav = [
  { path: '/admin', name: '工作台', icon: '◈' }, { path: '/admin/photos', name: '相册', icon: '▧' },
  { path: '/admin/themes', name: '主题', icon: '◐' }, { path: '/admin/audio', name: '音乐与音效', icon: '♫' },
  { path: '/admin/messages', name: '祝福与情书', icon: '✎' }, { path: '/admin/gifts', name: '礼物与彩蛋', icon: '◇' },
  { path: '/admin/gestures', name: '手势', icon: '✋' }, { path: '/admin/assets', name: '媒体资源', icon: '▦' },
  { path: '/admin/settings', name: '系统设置', icon: '⚙' },
]
const dark = ref(localStorage.getItem('studio-appearance') === 'dark')
const folded = ref(localStorage.getItem('studio-sidebar') === 'collapsed')
const publishing = ref<HTMLDialogElement>()
const note = ref('')

watch(dark, value => {
  document.documentElement.dataset.studioTheme = value ? 'dark' : 'light'
  localStorage.setItem('studio-appearance', value ? 'dark' : 'light')
}, { immediate: true })
watch(folded, value => localStorage.setItem('studio-sidebar', value ? 'collapsed' : 'expanded'))
onMounted(() => void store.load())

async function publish() {
  publishing.value?.close()
  await store.publish(note.value.trim())
  note.value = ''
}

function logout() {
  return store.safe(async () => {
    await store.save()
    await api('/api/auth/logout', 'POST')
    await router.replace('/admin/login')
  })
}
</script>

<template>
  <div class="studio-shell" :class="{ folded }">
    <aside class="studio-nav">
      <div class="studio-brand">
        <span class="studio-emblem" aria-hidden="true">✧</span>
        <div><strong>Christmas Studio</strong><small>星愿内容管理</small></div>
      </div>
      <nav aria-label="后台导航">
        <RouterLink v-for="item in nav" :key="item.path" :to="item.path" :class="{ selected: route.path === item.path }" :title="item.name" :aria-label="item.name">
          <span aria-hidden="true">{{ item.icon }}</span><span>{{ item.name }}</span>
        </RouterLink>
      </nav>
      <div class="studio-nav-bottom">
        <a href="/" target="_blank" rel="noopener"><span aria-hidden="true">↗</span><span>打开正式网站</span></a>
        <button class="quiet logout" type="button" @click="logout"><span aria-hidden="true">⇥</span><span>退出登录</span></button>
      </div>
    </aside>
    <div class="studio-workspace">
      <header class="studio-bar">
        <button type="button" class="icon-button" :aria-label="folded ? '展开导航' : '折叠导航'" @click="folded = !folded">☰</button>
        <div class="project-name"><strong>{{ store.overview?.project.name || 'Christmas Studio' }}</strong><small>{{ store.saving ? '正在保存草稿' : store.changed ? '有待保存的编辑' : store.overview?.dirty ? '草稿已保存，等待发布' : '已同步' }}</small></div>
        <div class="studio-actions">
          <button type="button" class="icon-button" :aria-label="dark ? '切换浅色模式' : '切换深色模式'" :title="dark ? '浅色模式' : '深色模式'" @click="dark = !dark">{{ dark ? '☀' : '☾' }}</button>
          <button type="button" class="quiet" :disabled="!store.draft || store.busy" @click="store.checkedSave">保存草稿</button>
          <button type="button" class="secondary" :disabled="!store.draft || store.busy" @click="store.openPreview">预览草稿</button>
          <button type="button" class="primary" :disabled="!store.draft || store.busy" @click="publishing?.showModal()">发布</button>
        </div>
      </header>
      <main class="studio-content">
        <p v-if="store.error || store.saveError" class="error surface-message" role="alert">
          {{ store.error || store.saveError }}
          <button v-if="store.saveError" class="quiet" type="button" @click="store.load()">重新载入草稿</button>
        </p>
        <p v-if="store.loading" role="status" class="muted">正在载入项目…</p>
        <RouterView v-else-if="store.content" :key="route.path" />
        <button v-else type="button" class="secondary" @click="store.load()">重新载入</button>
      </main>
    </div>
    <p v-if="store.notice" class="studio-toast" role="status">{{ store.notice }}</p>
    <dialog ref="publishing" class="studio-dialog">
      <form class="form-stack" @submit.prevent="publish">
        <h2>正式发布</h2><p class="muted">保存当前草稿，并生成一个可回滚的新版本。访客重新打开网页时会看到它。</p>
        <label>发布说明<input v-model="note" maxlength="160" placeholder="例如 更新冬日相册"></label>
        <div class="row end"><button type="button" class="secondary" @click="publishing?.close()">取消</button><button type="submit" class="primary">确认发布</button></div>
      </form>
    </dialog>
  </div>
</template>
