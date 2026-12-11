<script setup lang="ts">
import { computed, ref } from 'vue'
import { api, download, upload } from './api'
import type { Release } from './model'
import { formatTime } from './model'
import { useStudio } from './store'

const studio = useStudio()
const password = ref(''), oldPassword = ref(''), visitorPassword = ref('')
const privateMode = ref(studio.overview?.private ?? false)
const projectName = ref(''), duplicate = ref(false)
const file = ref<HTMLInputElement>(), restoreFile = ref<File>(), restoring = ref<HTMLDialogElement>()
const exporting = ref<HTMLDialogElement>(), accepted = ref(false), progress = ref(0)
const current = computed(() => studio.overview?.project.id)

function updatePrivacy() {
  return studio.safe(async () => {
    await api('/api/admin/settings/privacy', 'PUT', { enabled: privateMode.value, password: visitorPassword.value })
    visitorPassword.value = ''
    await studio.refreshInfo()
    studio.feedback('前台访问设置已保存')
  })
}
function updatePassword() {
  return studio.safe(async () => {
    await api('/api/auth/password', 'POST', { current: oldPassword.value, password: password.value })
    password.value = oldPassword.value = ''
    studio.feedback('管理员密码已更新')
  })
}
function rollback(release: Release) {
  if (!confirm('将版本 ' + release.number + ' 恢复为正式发布内容？')) return
  return studio.safe(async () => {
    await studio.save()
    await api('/api/admin/releases/' + release.id + '/rollback', 'POST')
    await Promise.all([studio.refreshInfo(), studio.refreshHistory(), studio.refreshAssets()])
    studio.feedback('已发布回滚版本')
  })
}
function reset(mode: 'discard' | 'defaults') {
  if (confirm(mode === 'discard' ? '放弃本项目未发布的草稿修改？' : '将内置示例填入草稿？')) {
    return studio.reset(mode)
  }
}
function newProject() {
  if (!projectName.value.trim()) return
  return studio.safe(async () => {
    await studio.save()
    await api('/api/admin/projects', 'POST', { name: projectName.value.trim(), duplicate: duplicate.value })
    await studio.load()
    projectName.value = ''
    studio.feedback('已建立新项目草稿')
  })
}
function chooseBackup(event: Event) {
  const input = event.target as HTMLInputElement
  restoreFile.value = input.files?.[0]
  input.value = ''
  if (restoreFile.value) restoring.value?.showModal()
}
function restore() {
  const archive = restoreFile.value
  if (!archive) return
  restoring.value?.close()
  return studio.safe(async () => {
    await studio.save().catch(() => {})
    const form = new FormData()
    form.set('file', archive)
    form.set('confirm', 'restore')
    progress.value = 1
    try {
      await upload('/api/admin/backup/restore', form, percent => { progress.value = Math.max(1, percent) })
      await studio.load()
      studio.feedback('备份已恢复')
    } finally { progress.value = 0; restoreFile.value = undefined }
  })
}
function staticSite() {
  if (!accepted.value) return
  exporting.value?.close()
  return studio.safe(async () => {
    await download('/api/admin/export?acknowledged=true', 'Christmas-Wonderland-静态网站.zip')
    studio.feedback('静态网站已下载')
  })
}
</script>

<template>
  <section class="page-stack">
    <header class="page-heading"><h1>系统设置</h1><p>管理访客访问、项目、发布历史与备份。</p></header>
    <div class="edit-split">
      <section class="studio-card page-stack">
        <h2>访客访问</h2>
        <form class="form-stack" @submit.prevent="updatePrivacy"><label class="check"><input v-model="privateMode" type="checkbox">启用作品访问密码</label><label v-if="privateMode">访客密码<input v-model="visitorPassword" type="password" autocomplete="new-password" minlength="8" maxlength="256" :required="!studio.overview?.private" placeholder="启用时至少 8 个字符"></label>
          <p class="muted">开启后，正文和已发布媒体均需通过访问验证。</p><button type="submit" class="primary" :disabled="studio.busy">保存访问设置</button></form>
      </section>
      <section class="studio-card page-stack">
        <h2>管理员密码</h2>
        <form class="form-stack" @submit.prevent="updatePassword"><label>原密码<input v-model="oldPassword" type="password" autocomplete="current-password" required></label><label>新密码<input v-model="password" type="password" autocomplete="new-password" minlength="12" required></label><button type="submit" class="secondary" :disabled="studio.busy">修改密码</button></form>
      </section>
    </div>
    <section v-if="studio.overview" class="studio-card page-stack">
      <div class="card-title"><h2>项目与草稿</h2><select aria-label="切换项目" :value="current" :disabled="studio.busy" @change="studio.selectProject(Number(($event.target as HTMLSelectElement).value))"><option v-for="project in studio.overview.projects" :key="project.id" :value="project.id">{{ project.name }}</option></select></div>
      <form class="row" @submit.prevent="newProject"><input v-model="projectName" aria-label="新项目名称" placeholder="新项目名称" maxlength="120" required><label class="check"><input v-model="duplicate" type="checkbox">复制当前草稿</label><button type="submit" class="secondary" :disabled="studio.busy">新建项目</button></form>
      <div class="row"><button type="button" class="secondary" @click="reset('discard')">放弃未发布修改</button><button type="button" class="secondary" @click="reset('defaults')">恢复默认草稿</button></div>
    </section>
    <section class="studio-card page-stack">
      <h2>发布历史</h2>
      <div class="table-scroll"><table><thead><tr><th>版本</th><th>发布说明</th><th>时间</th><th>操作</th></tr></thead><tbody>
        <tr v-for="release in studio.history" :key="release.id"><td>{{ release.project }}.{{ release.number }} <span v-if="release.id === studio.overview?.release.id" class="status-dot">当前</span></td><td>{{ release.note }}</td><td>{{ formatTime(release.created_at) }}</td><td><button class="quiet" type="button" :disabled="studio.busy || release.id === studio.overview?.release.id" @click="rollback(release)">回滚</button></td></tr>
      </tbody></table></div>
      <p v-if="!studio.history.length" class="empty">当前项目还没有发布记录。</p>
    </section>
    <section class="studio-card page-stack">
      <h2>备份与导出</h2>
      <p class="muted">完整备份包含项目的私人文字、照片和原始媒体。请妥善保存。</p>
      <div class="row"><button type="button" class="secondary" :disabled="studio.busy" @click="studio.backup()">下载项目备份</button><button type="button" class="secondary" :disabled="studio.busy" @click="file?.click()">导入备份</button><button type="button" class="primary" :disabled="studio.busy" @click="accepted = false; exporting?.showModal()">导出静态网站</button></div>
      <input ref="file" class="sr-only" type="file" accept=".zip" aria-label="选择备份 ZIP" @change="chooseBackup">
      <progress v-if="progress" :value="progress" max="100" aria-label="恢复上传进度" />
    </section>
    <dialog ref="restoring" class="studio-dialog">
      <div class="form-stack"><h2>覆盖恢复项目</h2><p>将用「{{ restoreFile?.name }}」覆盖项目、媒体、草稿和发布历史。管理员账号与访问密码会保留。</p>
      <div class="row end"><button type="button" class="secondary" @click="restoring?.close()">取消</button><button type="button" class="danger" @click="restore">确认覆盖恢复</button></div></div>
    </dialog>
    <dialog ref="exporting" class="studio-dialog">
      <div class="form-stack"><h2>导出正式发布版本</h2><p>静态站点不会继承访问密码。部署到公开平台后，照片、情书和其他媒体可能被直接访问。</p>
      <label class="check"><input v-model="accepted" type="checkbox">我已确认可以导出当前发布内容</label>
      <div class="row end"><button type="button" class="secondary" @click="exporting?.close()">取消</button><button type="button" class="primary" :disabled="!accepted" @click="staticSite">下载静态网站 ZIP</button></div></div>
    </dialog>
  </section>
</template>
