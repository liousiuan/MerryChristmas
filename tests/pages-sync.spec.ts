import { randomUUID } from 'node:crypto'
import { readFile } from 'node:fs/promises'
import { expect, test } from '@playwright/test'

const pagesUrl = process.env.STUDIO_PAGES_TEST_URL

test('Pages 读取最新发布与跨域媒体，隔离草稿并遵守访客密码', async ({ request, page, baseURL }) => {
  test.skip(!pagesUrl || !process.env.STUDIO_TEST_URL, '需要独立的 Studio 测试库和 Pages 构建地址')
  const pagesOrigin = new URL(pagesUrl!).origin
  const studioOrigin = new URL(baseURL!).origin
  const headers = { Origin: pagesOrigin }
  const release = () => request.get('/api/pages/config', { headers })

  const bootstrap = await request.get('/api/bootstrap')
  expect((await bootstrap.json()).initialized).toBe(false)
  const setup = await request.post('/api/auth/setup', { data: {
    username: 'pages-sync-test', password: randomUUID(),
  } })
  expect(setup.status()).toBe(201)

  const initial = await release()
  expect(initial.headers()['access-control-allow-origin']).toBe(pagesOrigin)
  const initialVersion = (await initial.json()).studio.release
  expect((await request.get('/api/pages/config', { headers: { Origin: 'https://other.example' } }))
    .headers()['access-control-allow-origin']).toBeUndefined()

  const upload = await request.post('/api/admin/assets', { multipart: {
    kind: 'photo', file: {
      name: 'pages-photo.webp', mimeType: 'image/webp', buffer: await readFile('public/assets/art/starry.webp'),
    },
  } })
  expect(upload.status()).toBe(201)
  const asset = (await upload.json()).asset
  const draft = await (await request.get('/api/admin/draft')).json()
  const title = '发布验证 · 雪夜来信'
  draft.content.messages.title = title
  draft.content.photos = [{ asset: asset.id, title: 'Pages 测试照片' }]
  draft.content.quality = 'low'
  const save = await request.put('/api/admin/draft', { data: {
    project: 1, revision: draft.revision, content: draft.content,
  } })
  expect(save.ok()).toBe(true)
  expect((await (await release()).json()).studio.release).toBe(initialVersion)
  const mediaPath = '/api/pages/media/' + asset.id + '/image.webp'
  expect((await request.get(mediaPath, { headers })).status()).toBe(404)

  const publish = await request.post('/api/admin/releases', { data: {
    project: 1, revision: (await save.json()).revision,
  } })
  expect(publish.status()).toBe(201)
  const content = await (await release()).json()
  expect(content.studio.release).not.toBe(initialVersion)
  expect(content.photos[0].src).toBe(mediaPath)
  expect((await request.get(mediaPath, { headers: { ...headers, Range: 'bytes=0-7' } })).status()).toBe(206)

  await page.goto(pagesUrl!)
  await expect(page.getByRole('heading', { name: title })).toBeVisible()
  await expect(page.locator('[data-release]')).toHaveAttribute('data-release', content.studio.release)
  expect(await page.evaluate(async source => {
    const image = new Image()
    image.crossOrigin = 'anonymous'
    image.src = source
    await image.decode()
    const canvas = document.createElement('canvas')
    const context = canvas.getContext('2d')!
    context.drawImage(image, 0, 0)
    return context.getImageData(0, 0, 1, 1).data[3]
  }, new URL(mediaPath, studioOrigin).href)).toBe(255)

  const password = await request.put('/api/admin/settings/privacy', { data: { enabled: true, password: randomUUID() } })
  expect(password.ok()).toBe(true)
  expect((await release()).status()).toBe(401)
  expect((await request.get(mediaPath, { headers })).status()).toBe(401)
  await page.reload()
  await expect(page.getByRole('link', { name: '验证密码并打开作品' })).toHaveAttribute('href', studioOrigin + '/access')
})
