import { defineStore } from 'pinia'
import { computed, ref, watch } from 'vue'
import { api, download, errorText, StudioError } from './api'
import { clone } from './model'
import type { Asset, Draft, Overview, Release } from './model'

export const useStudio = defineStore('christmas-studio', () => {
  const overview = ref<Overview>()
  const draft = ref<Draft>()
  const assets = ref<Asset[]>([])
  const history = ref<Release[]>([])
  const notice = ref('')
  const error = ref('')
  const saveError = ref('')
  const loading = ref(true)
  const saving = ref(false)
  const busy = ref(false)
  const changed = ref(false)
  const content = computed(() => draft.value?.content)
  let suspend = false
  let serial = 0, saved = 0, timer = 0
  let job: Promise<void> | undefined
  let notifyTimer = 0

  function feedback(text: string) {
    notice.value = text
    clearTimeout(notifyTimer)
    notifyTimer = window.setTimeout(() => { notice.value = '' }, 4500)
  }

  async function refreshInfo() {
    overview.value = await api<Overview>('/api/admin/overview')
  }

  async function refreshAssets() { assets.value = await api<Asset[]>('/api/admin/assets') }
  async function refreshHistory() {
    history.value = (await api<{ releases: Release[] }>('/api/admin/releases')).releases
  }

  function receiveDraft(data: Draft) {
    clearTimeout(timer)
    suspend = true
    draft.value = data
    serial = saved = 0
    changed.value = false
    saveError.value = ''
    suspend = false
  }

  async function load() {
    loading.value = true
    error.value = ''
    if (job) await job.catch(() => {})
    try {
      const [summary, current, library, releases] = await Promise.all([
        api<Overview>('/api/admin/overview'), api<Draft>('/api/admin/draft'),
        api<Asset[]>('/api/admin/assets'), api<{ releases: Release[] }>('/api/admin/releases'),
      ])
      overview.value = summary
      receiveDraft(current)
      assets.value = library
      history.value = releases.releases
    } catch (reason) {
      if (reason instanceof StudioError && reason.status === 401) {
        location.replace('/admin/login')
        return
      }
      error.value = errorText(reason)
    } finally { loading.value = false }
  }

  function save(): Promise<void> {
    clearTimeout(timer)
    if (job) return job.then(() => save())
    if (!draft.value || !overview.value || serial === saved) return Promise.resolve()
    const snapshot = clone(draft.value.content), version = draft.value.revision, editing = serial
    const project = overview.value.project.id
    saving.value = true
    saveError.value = ''
    job = api<Draft>('/api/admin/draft', 'PUT', { project, revision: version, content: snapshot }).then(current => {
      if (!draft.value) return
      draft.value.revision = current.revision
      draft.value.updated_at = current.updated_at
      saved = editing
      changed.value = saved !== serial
      if (overview.value) {
        overview.value.theme = current.content.theme
        overview.value.photos = current.content.photos.length
        overview.value.modified = current.updated_at
        overview.value.dirty = true
      }
    }).catch(reason => {
      saveError.value = errorText(reason)
      throw reason
    }).finally(() => { job = undefined; saving.value = false })
    return job
  }

  watch(() => draft.value?.content, () => {
    if (suspend) return
    serial++
    changed.value = true
    clearTimeout(timer)
    timer = window.setTimeout(() => { void save().catch(() => {}) }, 780)
  }, { deep: true, flush: 'sync' })

  async function safe(task: () => Promise<void>) {
    if (busy.value) return
    busy.value = true
    error.value = ''
    try { await task() }
    catch (reason) {
      error.value = errorText(reason)
      if (reason instanceof StudioError && reason.status === 401) location.assign('/admin/login')
    } finally { busy.value = false }
  }

  function checkedSave() {
    return safe(async () => { await save(); feedback('草稿已保存') })
  }

  async function openPreview() {
    const tab = window.open('about:blank', '_blank')
    if (tab) tab.opener = null
    try {
      await save()
      while (changed.value) await save()
      if (tab) tab.location.href = '/preview'
      else location.assign('/preview')
    } catch { tab?.close() }
  }

  function publish(note = '') {
    return safe(async () => {
      if (!draft.value || !overview.value) return
      await save()
      while (changed.value) await save()
      const release = await api<Release>('/api/admin/releases', 'POST', {
        project: overview.value.project.id, revision: draft.value.revision, note,
      })
      await Promise.all([refreshInfo(), refreshHistory(), refreshAssets()])
      feedback('已发布版本 ' + release.number)
    })
  }

  function reset(mode: 'defaults' | 'discard') {
    return safe(async () => {
      if (!draft.value || !overview.value) return
      clearTimeout(timer)
      if (job) await job
      receiveDraft(await api<Draft>('/api/admin/draft/reset/' + mode, 'POST', {
        project: overview.value.project.id, revision: draft.value.revision,
      }))
      await Promise.all([refreshInfo(), refreshAssets()])
      feedback(mode === 'defaults' ? '已恢复默认草稿' : '已恢复上次发布内容')
    })
  }

  function selectProject(id: number) {
    return safe(async () => {
      await save()
      await api('/api/admin/projects/' + id + '/select', 'PUT')
      await load()
    })
  }

  function backup() {
    return safe(async () => {
      await save()
      await download('/api/admin/backup', 'Christmas-Studio-备份.zip')
      feedback('项目备份已下载')
    })
  }

  return { overview, draft, assets, history, notice, error, saveError, loading, busy, saving, changed, content,
    load, save, checkedSave, openPreview, safe, feedback, refreshInfo, refreshAssets, refreshHistory, publish, reset, selectProject, backup }
})
