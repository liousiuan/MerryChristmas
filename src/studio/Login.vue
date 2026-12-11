<script setup lang="ts">
import { onMounted, ref } from 'vue'
import { useRouter } from 'vue-router'
import { api, errorText } from './api'

const { visitor = false } = defineProps<{ visitor?: boolean }>()
const router = useRouter()
const ready = ref(false), initializing = ref(false), tokenNeeded = ref(false)
const busy = ref(false), error = ref('')
const username = ref(''), password = ref(''), repeated = ref(''), token = ref('')

onMounted(async () => {
  try {
    const state = await api<{ initialized: boolean; authenticated: boolean; setupNeedsToken: boolean }>('/api/bootstrap')
    if (!visitor && state.authenticated) { await router.replace('/admin'); return }
    initializing.value = !visitor && !state.initialized
    tokenNeeded.value = state.setupNeedsToken
    ready.value = true
  } catch (reason) { error.value = errorText(reason) }
})

async function submit() {
  if (busy.value) return
  if (initializing.value && password.value !== repeated.value) { error.value = '两次输入的密码不一致。'; return }
  error.value = ''
  busy.value = true
  try {
    if (visitor) {
      await api('/api/auth/visitor', 'POST', { password: password.value })
      location.assign('/')
    } else {
      await api('/api/auth/' + (initializing.value ? 'setup' : 'login'), 'POST', {
        username: username.value.trim(), password: password.value, ...(initializing.value ? { token: token.value } : {}),
      })
      await router.replace('/admin')
    }
  } catch (reason) { error.value = errorText(reason) }
  finally { busy.value = false }
}
</script>

<template>
  <main class="auth-page">
    <div class="auth-card">
      <div class="studio-brand"><span class="studio-emblem" aria-hidden="true">✧</span><div><strong>{{ visitor ? '星愿' : 'Christmas Studio' }}</strong><small>Christmas Wonderland</small></div></div>
      <h1>{{ visitor ? '打开你的星愿' : initializing ? '创建管理员' : '管理员登录' }}</h1>
      <p class="muted">{{ visitor ? '输入赠送人提供的访问密码，打开你的圣诞礼物。' : initializing ? '首次使用请设置账号和至少 12 个字符的密码。' : '登录后可编辑、预览和发布你的圣诞作品。' }}</p>
      <form v-if="ready" class="form-stack" @submit.prevent="submit">
        <label v-if="!visitor">管理员账号<input v-model="username" name="username" autocomplete="username" :minlength="initializing ? 3 : 1" maxlength="48" required></label>
        <label>{{ visitor ? '访问密码' : '密码' }}<input v-model="password" type="password" name="password" :autocomplete="initializing ? 'new-password' : 'current-password'" :minlength="initializing ? 12 : 1" maxlength="256" required></label>
        <label v-if="initializing">确认密码<input v-model="repeated" type="password" autocomplete="new-password" minlength="12" maxlength="256" required></label>
        <label v-if="initializing && tokenNeeded">初始化令牌<input v-model="token" type="password" maxlength="256" required></label>
        <button type="submit" class="primary" :disabled="busy">{{ busy ? '正在验证' : visitor ? '打开作品' : initializing ? '创建并登录' : '登录' }}</button>
      </form>
      <p v-if="error" class="error" role="alert">{{ error }}</p>
      <a v-if="!visitor" href="/" class="quiet">返回圣诞树</a>
    </div>
  </main>
</template>
