import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'
import { execFileSync } from 'node:child_process'
import { createReadStream } from 'node:fs'
import { mkdir, mkdtemp, readFile } from 'node:fs/promises'
import { createServer } from 'node:http'
import { extname, resolve, sep } from 'node:path'

const serverUrl = process.env.STUDIO_TEST_URL
test.skip(!serverUrl, '需要专用于测试的 Studio 服务和空存储目录')
test.describe.configure({ timeout: 245000 })

const username = 'studio-qa'
const passphrase = 'Studio-acceptance-2026!'
const visitPassword = 'Guest-Winter-2026'
const python = process.env.STUDIO_TEST_PYTHON ||
  (process.platform === 'win32' ? '.studio-venv/Scripts/python.exe' : '.studio-venv/bin/python')

async function range(page: Page, label: RegExp, value: string) {
  await page.getByLabel(label).and(page.locator('input[type="range"]')).evaluate((field: HTMLInputElement, next) => {
    field.value = next
    field.dispatchEvent(new Event('input', { bubbles: true }))
  }, value)
}

function wave() {
  const samples = 3200
  const audio = Buffer.alloc(44 + samples * 2)
  audio.write('RIFF', 0); audio.writeUInt32LE(audio.length - 8, 4)
  audio.write('WAVEfmt ', 8); audio.writeUInt32LE(16, 16)
  audio.writeUInt16LE(1, 20); audio.writeUInt16LE(1, 22)
  audio.writeUInt32LE(8000, 24); audio.writeUInt32LE(16000, 28)
  audio.writeUInt16LE(2, 32); audio.writeUInt16LE(16, 34)
  audio.write('data', 36); audio.writeUInt32LE(samples * 2, 40)
  for (let i = 0; i < samples; i++) audio.writeInt16LE(Math.round(Math.sin(i * .29) * 1600), 44 + i * 2)
  return audio
}

test('Studio 实际编辑、草稿隔离、发布、回滚、备份恢复与静态导出', async ({ page, browser }) => {
  const publicBrowser = await browser.newContext({ baseURL: serverUrl })
  const publicPage = await publicBrowser.newPage()
  const published = async () => (await publicBrowser.request.get('/api/public/config')).json()
  const draft = async () => (await page.request.get('/api/admin/draft')).json()
  const save = () => page.getByRole('button', { name: '保存草稿', exact: true }).click()
  const nav = (name: string) => page.getByRole('navigation', { name: '后台导航' }).getByRole('link', { name, exact: true }).click()
  try {
    expect((await publicBrowser.request.get('/api/admin/draft')).status()).toBe(401)
    expect((await publicBrowser.request.get('/api/preview/config')).status()).toBe(401)
    expect((await publicBrowser.request.get('/preview', { maxRedirects: 0 })).status()).toBe(303)
    const baseline = await published()
    expect(baseline.photos).toHaveLength(12)

    await page.goto('/admin/login')
    await expect(page.getByRole('heading', { name: '创建管理员' })).toBeVisible()
    await page.getByLabel('管理员账号').fill(username)
    await page.getByLabel('密码', { exact: true }).fill(passphrase)
    await page.getByLabel('确认密码').fill(passphrase)
    await page.getByRole('button', { name: '创建并登录' }).click()
    await expect(page.getByRole('heading', { name: '工作台', exact: true })).toBeVisible()
    await nav('相册')
    const gallery = await page.evaluate(() => Array.from({ length: 12 }, (_, i) => {
      const image = document.createElement('canvas')
      image.width = 320
      image.height = 240
      const brush = image.getContext('2d')!
      brush.fillStyle = 'hsl(' + i * 27 + ' 70% 36%)'
      brush.fillRect(0, 0, 320, 240)
      brush.fillStyle = 'white'
      brush.font = '26px sans-serif'
      brush.fillText('Winter ' + (i + 1), 40, 80)
      return image.toDataURL().split(',')[1]
    }))
    const uploads = gallery.map((buffer, i) => ({ name: '冬日测试-' + (i + 1) + '.png', mimeType: 'image/png', buffer: Buffer.from(buffer, 'base64') }))
    await page.getByLabel('上传照片', { exact: true }).setInputFiles(uploads)
    await expect(page.getByRole('heading', { name: '照片 · 24 张' })).toBeVisible({ timeout: 30000 })
    await page.getByLabel('上传照片', { exact: true }).setInputFiles(uploads[0])
    await expect(page.getByText('重复文件，已使用资源库中的原件')).toBeVisible()
    await page.getByRole('button', { name: '编辑 冬日测试-1', exact: true }).click()
    await page.getByLabel('照片标题').fill('验收相册封面')
    await page.getByLabel('回忆文字').fill('在雪地里拍下的照片。')
    await page.getByRole('button', { name: '前移 验收相册封面', exact: true }).click()
    await page.getByRole('button', { name: '裁剪', exact: true }).click()
    await page.getByRole('button', { name: '顺时针旋转' }).click()
    await page.getByRole('button', { name: '保存裁剪' }).click()
    await expect.poll(async () => (await draft()).content.photos[11]?.crop.rotate).toBe(90)
    expect((await draft()).content.photos[11].note).toBe('在雪地里拍下的照片。')

    await nav('主题')
    await range(page, /粒子数量/, '54000')
    await range(page, /旋转速度/, '.52')
    await page.getByRole('button', { name: '灯光', exact: true }).click()
    await range(page, /灯光亮度/, '1.4')
    const preview = page.frameLocator('iframe[title="草稿三维预览"]')
    await expect(preview.locator('#viewport')).toHaveAttribute('data-renderer', 'webgl')
    await expect(preview.locator('canvas#scene')).toHaveAttribute('data-particle-count', '54000', { timeout: 25000 })
    await save()
    await expect.poll(async () => (await draft()).content.themes.starry.params.light).toBe(1.4)

    await nav('音乐与音效')
    await page.getByLabel('上传音乐', { exact: true }).setInputFiles({ name: '冬日测试.wav', mimeType: 'audio/wav', buffer: wave() })
    await expect.poll(async () => (await draft()).content.audio.tracks.length).toBe(1)
    await nav('祝福与情书')
    await page.getByLabel('首页标题').fill('验收星愿 · 冬日来信')
    await page.getByLabel('圣诞祝福').fill('给收礼人的新祝福')
    await page.getByLabel('情书正文').fill('## 冬夜\n\n**一起看雪**')
    await page.getByLabel('启用排版').check()
    await expect(page.getByRole('heading', { name: '冬夜', exact: true })).toBeVisible()
    const popupPromise = page.waitForEvent('popup')
    await page.getByRole('button', { name: '预览草稿', exact: true }).click()
    const popup = await popupPromise
    try {
      await popup.waitForURL('**/preview')
      await expect(popup.getByRole('heading', { name: '验收星愿 · 冬日来信' })).toBeVisible()
    } finally { await popup.close() }
    await expect.poll(async () => (await draft()).content.messages.title).toBe('验收星愿 · 冬日来信')

    await nav('礼物与彩蛋')
    await page.getByRole('button', { name: '新建彩蛋' }).click()
    await page.getByLabel('彩蛋名称').fill('月光情书')
    await page.getByLabel('彩蛋类型').selectOption('letter')
    await page.getByLabel('彩蛋文字').fill('给你的秘密信件。')
    await page.getByLabel('键盘快捷键').count().then(count => expect(count).toBe(0))
    await page.getByLabel('触发方式').selectOption('keyboard')
    await page.getByLabel('键盘快捷键').fill('z')
    await page.getByRole('button', { name: '测试彩蛋' }).click()
    await expect(page.frameLocator('iframe').getByRole('heading', { name: '月光情书' })).toBeVisible({ timeout: 24000 })
    await save()
    await expect.poll(async () => (await draft()).content.gifts.length).toBe(2)

    await page.reload()
    await expect(page.getByRole('button', { name: '月光情书' })).toBeVisible()
    expect((await draft()).content.messages.letter).toContain('一起看雪')
    expect((await published()).studio.release).toBe(baseline.studio.release)
    expect((await published()).photos).toHaveLength(12)

    await page.getByRole('button', { name: '发布', exact: true }).click()
    await page.getByLabel('发布说明').fill('端到端验收')
    await page.getByRole('button', { name: '确认发布' }).click()
    await expect.poll(async () => (await published()).photos.length).toBe(24)
    const live = await published()
    expect(live.photos[11].src).toContain('/crop-')
    expect((await publicBrowser.request.get(live.photos[11].src)).status()).toBe(200)
    expect((await publicBrowser.request.get(live.studio.audio.tracks[0].src)).status()).toBe(200)
    await publicPage.goto('/')
    await expect(publicPage.getByRole('heading', { name: '验收星愿 · 冬日来信' })).toBeVisible()
    await publicPage.keyboard.press('z')
    await expect(publicPage.getByRole('heading', { name: '月光情书' })).toBeVisible()

    const backup = await page.request.get('/api/admin/backup')
    expect(backup.ok()).toBeTruthy()
    const backupBytes = await backup.body()
    expect(backupBytes.subarray(0, 2).toString()).toBe('PK')
    await nav('系统设置')
    page.once('dialog', dialog => dialog.accept())
    await page.getByRole('row').filter({ hasText: '初始示例内容' }).getByRole('button', { name: '回滚' }).click()
    await expect.poll(async () => (await published()).photos.length).toBe(12)
    await page.getByLabel('选择备份 ZIP', { exact: true }).setInputFiles({ name: 'backup.zip', mimeType: 'application/zip', buffer: backupBytes })
    await page.getByRole('button', { name: '确认覆盖恢复' }).click()
    await expect.poll(async () => (await published()).photos.length).toBe(24)

    const media = await page.request.get('/api/admin/assets').then(response => response.json())
    const audio = media.find((asset: { kind: string }) => asset.kind === 'music')
    expect((await page.request.delete('/api/admin/assets/' + audio.id)).status()).toBe(409)
    expect((await page.request.post('/api/admin/assets', { multipart: {
      kind: 'photo', file: { name: 'invalid.png', mimeType: 'image/png', buffer: Buffer.from('invalid image') },
    } })).status()).toBe(415)
    const invalidArchiveDir = await mkdtemp(resolve('.qa-local', 'studio-invalid-'))
    const invalidZip = resolve(invalidArchiveDir, 'invalid.zip')
    execFileSync(python, ['-c', 'import sys,zipfile; z=zipfile.ZipFile(sys.argv[1],"w"); z.writestr("../invalid.txt","fixture"); z.close()', invalidZip])
    const invalidRestore = await page.request.post('/api/admin/backup/restore', { multipart: {
      confirm: 'restore', file: { name: 'invalid.zip', mimeType: 'application/zip', buffer: await readFile(invalidZip) },
    } })
    expect(invalidRestore.status()).toBe(422)
    expect((await published()).photos).toHaveLength(24)

    await page.getByLabel('启用作品访问密码').check()
    await page.getByLabel('访客密码').fill(visitPassword)
    await page.getByRole('button', { name: '保存访问设置' }).click()
    await expect.poll(async () => (await publicBrowser.request.get(live.photos[11].src)).status()).toBe(401)
    await publicPage.goto('/')
    await expect(publicPage.getByRole('heading', { name: '打开你的星愿' })).toBeVisible()
    await publicPage.getByLabel('访问密码').fill(visitPassword)
    await publicPage.getByRole('button', { name: '打开作品' }).click()
    await expect(publicPage.getByRole('heading', { name: '验收星愿 · 冬日来信' })).toBeVisible()
    expect((await publicBrowser.request.get('/api/admin/draft')).status()).toBe(401)

    await page.getByRole('button', { name: '导出静态网站', exact: true }).click()
    await page.getByLabel('我已确认可以导出当前发布内容').check()
    const downloaded = page.waitForEvent('download')
    await page.getByRole('button', { name: '下载静态网站 ZIP' }).click()
    const archive = await downloaded
    expect(archive.suggestedFilename()).toBe('Christmas-Wonderland-静态网站.zip')
    const directory = resolve('.qa-local', 'studio-static-tests')
    await mkdir(directory, { recursive: true })
    const extracted = await mkdtemp(resolve(directory, 'site-'))
    execFileSync(python, ['-m', 'zipfile', '-e', (await archive.path())!, extracted])
    const mime: Record<string, string> = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript',
      '.css': 'text/css', '.json': 'application/json', '.webp': 'image/webp', '.wasm': 'application/wasm' }
    const staticServer = createServer((request, response) => {
      const path = decodeURI(new URL(request.url || '/', 'http://localhost').pathname)
      const target = resolve(extracted, path === '/gift/' ? 'index.html' : path.slice('/gift/'.length))
      if (!path.startsWith('/gift/') || !target.startsWith(resolve(extracted) + sep)) { response.writeHead(404).end(); return }
      const stream = createReadStream(target)
      stream.once('error', () => response.writeHead(404).end())
      stream.once('open', () => { response.setHeader('Content-Type', mime[extname(target)] || 'application/octet-stream'); stream.pipe(response) })
    }).listen(0, '127.0.0.1')
    await new Promise<void>(done => staticServer.once('listening', () => done()))
    const address = staticServer.address()
    if (!address || typeof address === 'string') throw new Error('静态预览端口无效')
    try {
      const staticContext = await browser.newContext()
      try {
        const offline = await staticContext.newPage()
        await offline.goto('http://127.0.0.1:' + address.port + '/gift/')
        await expect(offline.getByRole('heading', { name: '验收星愿 · 冬日来信' })).toBeVisible()
        await expect(offline.locator('#viewport')).toHaveAttribute('data-renderer', 'webgl')
        const response = await offline.request.get('http://127.0.0.1:' + address.port + '/gift/config/personal.json')
        const config = await response.json()
        expect(config.photos[11].src).toMatch(/^assets\/studio-media\//)
        expect((await offline.request.get('http://127.0.0.1:' + address.port + '/gift/' + config.photos[11].src)).ok()).toBeTruthy()
      } finally { await staticContext.close() }
    } finally {
      await new Promise<void>(done => staticServer.close(() => done()))
    }
    await page.getByRole('button', { name: '退出登录' }).click()
    await expect(page.getByRole('heading', { name: '管理员登录' })).toBeVisible()
    await page.getByLabel('管理员账号').fill(username)
    await page.getByLabel('密码', { exact: true }).fill(passphrase)
    await page.getByRole('button', { name: '登录', exact: true }).click()
    await expect(page.getByRole('heading', { name: '工作台', exact: true })).toBeVisible()
  } finally { await publicBrowser.close() }
})
