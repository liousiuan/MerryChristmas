<script setup lang="ts">
import { computed } from 'vue'
import { formatSize, formatTime, schema } from './model'
import { useStudio } from './store'

const studio = useStudio(), status = computed(() => studio.overview)
const links = [['/admin/photos', '上传照片'], ['/admin/messages', '编辑祝福'],
  ['/admin/themes', '修改默认主题'], ['/admin/audio', '设置背景音乐']]
</script>

<template>
  <section v-if="status" class="page-stack">
    <header class="dashboard-hero">
      <div><h1>工作台</h1><p>管理 {{ status.project.name }} 的相册、主题与祝福。</p>
      <div class="row"><a href="/" class="primary" target="_blank" rel="noopener">打开正式网站 ↗</a><a href="/preview" class="secondary" target="_blank" rel="noopener" @click.prevent="studio.openPreview">预览圣诞树 ↗</a></div></div>
    </header>
    <div class="status-grid">
      <section class="studio-card"><p class="muted">正式发布版本</p><strong>{{ status.release.project }}.{{ status.release.number }}</strong><small>{{ formatTime(status.release.created_at) }}</small></section>
      <section class="studio-card"><p class="muted">当前默认主题</p><strong>{{ schema.themes[status.theme] }}</strong><small>线上主题 {{ schema.themes[status.publishedTheme] }}</small></section>
      <section class="studio-card"><p class="muted">相册与资源</p><strong>{{ status.photos }} 张</strong><small>媒体库 {{ status.assets }} 项</small></section>
      <section class="studio-card"><p class="muted">存储空间</p><strong>{{ formatSize(status.used) }}</strong><progress :value="status.used" :max="status.limit" aria-label="媒体存储占用" /><small>容量 {{ formatSize(status.limit) }}</small></section>
    </div>
    <div class="edit-split dashboard-columns">
      <section class="studio-card page-stack">
        <h2>快速操作</h2>
        <div class="quick-links"><RouterLink v-for="[url, label] in links" :key="url" :to="url">{{ label }} <span aria-hidden="true">↗</span></RouterLink></div>
        <div class="row"><button type="button" class="secondary" :disabled="studio.busy" @click="studio.publish()">保存并发布</button><button type="button" class="secondary" :disabled="studio.busy" @click="studio.backup()">备份项目</button></div>
      </section>
      <section class="studio-card">
        <div class="card-title"><h2>发布状态</h2><span class="status-dot">{{ status.site.published ? '服务在线' : '展示待构建' }}</span></div>
        <dl class="summary-list">
          <div><dt>前台访问</dt><dd>{{ status.private ? '访问密码保护' : '公开' }}</dd></div>
          <div><dt>草稿</dt><dd>{{ studio.changed || status.dirty ? '有未发布修改' : '与正式版本一致' }}</dd></div>
          <div><dt>最近修改</dt><dd>{{ formatTime(status.modified) }}</dd></div>
          <div><dt>最近发布</dt><dd>{{ formatTime(status.release.created_at) }}</dd></div>
        </dl>
      </section>
    </div>
  </section>
</template>
