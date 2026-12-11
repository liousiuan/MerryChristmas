import { mkdir, readFile } from 'node:fs/promises'
import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'

const sample = 'public/assets/photos/winter-05.webp'
const scene = (page: Page) => page.locator('#viewport')
const panel = (page: Page) => page.locator('#panel')
async function open(page: Page) {
  await page.goto('./')
  await expect(scene(page)).toHaveAttribute('data-state', 'TREE')
}

test('本地运行使用 WebGL，快速反向控制并切换三个主题', async ({ page }) => {
  const errors: string[] = []
  const http: string[] = []
  page.on('pageerror', error => errors.push(error.message))
  page.on('console', message => { if (message.type() === 'error') errors.push(message.text()) })
  page.on('response', response => { if (response.status() >= 400) http.push(response.url()) })
  await open(page)
  await expect(scene(page)).toHaveAttribute('data-renderer', 'webgl')
  await expect(page.getByRole('heading', { name: '星月夜' })).toBeVisible()
  await page.keyboard.press('Space')
  await expect(scene(page)).toHaveAttribute('data-state', 'SCATTER')
  await page.keyboard.press('Space')
  await page.keyboard.press('Space')
  await page.keyboard.press('Space')
  await expect(scene(page)).toHaveAttribute('data-state', 'TREE')
  const names = ['樱花之梦', '极光之境', '星月夜']
  for (const i of [0, 1, 2]) {
    await page.keyboard.press(String(i + 1))
    await expect(scene(page)).toHaveAttribute('data-state', 'TRANSITION')
    await expect(page.getByRole('heading', { name: names[i], exact: true })).toBeVisible()
    await expect(scene(page)).toHaveAttribute('data-state', 'TREE')
  }
  await page.keyboard.press('1')
  await page.keyboard.press('2')
  await page.keyboard.press('3')
  await expect(page.getByRole('heading', { name: '星月夜' })).toBeVisible()
  await expect(scene(page)).toHaveAttribute('data-state', 'TREE')
  expect(errors).toEqual([])
  expect(http).toEqual([])
})

test('拒绝摄像头权限后仍可切换场景与浏览相册', async ({ page }) => {
  await page.addInitScript(() => {
    Object.defineProperty(navigator.mediaDevices, 'getUserMedia', {
      value: () => Promise.reject(new DOMException('Permission denied', 'NotAllowedError')),
    })
  })
  await open(page)
  await page.getByRole('button', { name: '开启摄像头' }).click()
  await expect(page.getByRole('status').filter({ hasText: '摄像头权限未开启' })).toBeVisible()
  await expect(scene(page)).toHaveAttribute('data-camera', 'off')
  await page.getByRole('button', { name: '散开', exact: true }).click()
  await expect(scene(page)).toHaveAttribute('data-state', 'SCATTER')
  await page.keyboard.press('a')
  await expect(panel(page).getByRole('heading', { name: '回忆相册' })).toBeVisible()
})

test('操作指南可查看和下载手势图解 PDF，并展示项目介绍', async ({ page }) => {
  await open(page)
  await page.getByRole('button', { name: '操作指南', exact: true }).click()
  const guide = panel(page)
  await expect(guide.getByRole('heading', { name: '项目介绍' })).toBeVisible()

  const view = guide.getByRole('link', { name: '查看 PDF' })
  const save = guide.getByRole('link', { name: '下载 PDF' })
  await expect(view).toHaveAttribute('target', '_blank')
  const url = await view.evaluate((link: HTMLAnchorElement) => link.href)
  expect(new URL(url).origin).toBe(new URL(page.url()).origin)
  const source = await readFile('output/pdf/星愿手势操作指南.pdf')
  const response = await page.request.get(url)
  expect(response.ok()).toBeTruthy()
  expect(response.headers()['content-type']).toMatch(/^application\/pdf(?:;|$)/)
  expect((await response.body()).equals(source)).toBe(true)

  const downloading = page.waitForEvent('download')
  await save.click()
  const download = await downloading
  expect(download.suggestedFilename()).toBe('星愿手势操作指南.pdf')
  expect((await readFile((await download.path())!)).equals(source)).toBe(true)
  await expect(guide).toBeVisible()
})

test('手势模块断连后提示刷新，恢复后本地模型处理虚拟摄像头画面', async ({ page, context, baseURL }) => {
  const tracker = /\/(?:src\/gestures\/tracker\.ts|assets\/tracker-[^/]+\.js)(?:\?.*)?$/
  await context.grantPermissions(['camera'], { origin: new URL(baseURL!).origin })
  const modelRequests: string[] = []
  const external: string[] = []
  const errors: string[] = []
  page.on('request', request => {
    const url = request.url()
    if (url.endsWith('hand_landmarker.task') || /vision_wasm_.*\.wasm/.test(url)) modelRequests.push(url)
    if (/^https?:/.test(url) && new URL(url).origin !== new URL(baseURL!).origin) external.push(url)
  })
  page.on('pageerror', error => errors.push(error.message))
  await page.route('**/config/personal.json', route => route.fulfill({ json: { version: 1, cameraPreview: true, quality: 'low' } }))
  await page.route(tracker, route => route.abort('connectionrefused'))
  await open(page)
  await page.getByRole('button', { name: '开启摄像头' }).click()
  await expect(page.locator('#toast')).toContainText('手势资源下载失败')
  await expect(scene(page)).toHaveAttribute('data-camera', 'off')
  await page.unroute(tracker)
  await page.reload()
  await page.getByRole('button', { name: '开启摄像头' }).click()
  let notice = ''
  await expect.poll(async () => {
    notice = await page.locator('#toast').textContent() || notice
    return { state: await scene(page).getAttribute('data-camera'), notice }
  }, { timeout: 28000 }).toMatchObject({ state: 'on' })
  await expect(page.locator('#camera-panel')).toBeVisible()
  await expect(page.locator('#gesture-hud')).toHaveText('等待手部入镜')
  await expect(page.locator('#gesture-readout')).toContainText('请保持光线充足')
  expect(modelRequests.length).toBeGreaterThanOrEqual(2)
  expect(external).toEqual([])
  expect(errors).toEqual([])
  await page.getByRole('button', { name: '关闭摄像头' }).click()
  await expect(scene(page)).toHaveAttribute('data-camera', 'off')
  await expect(page.locator('#camera-panel')).toBeHidden()
  await expect(page.locator('#gesture-hud')).toBeHidden()
})

test('鼠标转动和缩放改变画面，F 可进入和退出全屏', async ({ page }) => {
  await page.route('**/config/personal.json', route => route.fulfill({ json: {
    version: 1, rotation: 0, reducedMotion: true, quality: 'low',
  } }))
  await open(page)
  await page.waitForTimeout(270)
  const crop = { x: 560, y: 140, width: 575, height: 630 }
  const still = await page.screenshot({ clip: crop })
  await page.mouse.move(1150, 386)
  await page.mouse.down()
  await page.mouse.move(1240, 410, { steps: 9 })
  await page.mouse.up()
  await page.waitForTimeout(280)
  const rotated = await page.screenshot({ clip: crop })
  expect(rotated.equals(still)).toBe(false)
  await page.mouse.wheel(0, -220)
  await page.waitForTimeout(240)
  expect((await page.screenshot({ clip: crop })).equals(rotated)).toBe(false)
  await page.keyboard.press('f')
  await expect(page.getByRole('button', { name: '全屏' })).toHaveAttribute('aria-pressed', 'true')
  await page.keyboard.press('f')
  await expect(page.getByRole('button', { name: '全屏' })).toHaveAttribute('aria-pressed', 'false')
})

test('拍立得可翻页、放大、替换、调整顺序与重新导入，刷新后恢复', async ({ page }) => {
  await open(page)
  await page.keyboard.press('a')
  await expect(panel(page).locator('.count')).toHaveText('01 / 12')
  await page.keyboard.press('ArrowRight')
  await expect(panel(page).locator('.count')).toHaveText('02 / 12')
  await page.getByRole('button', { name: '放大照片' }).click()
  await expect(panel(page).locator('#polaroid')).toHaveClass(/zoomed/)
  await page.getByRole('button', { name: '恢复大小' }).click()
  await page.getByRole('button', { name: '编辑相册' }).click()
  const replacement = page.waitForEvent('filechooser')
  await page.getByRole('button', { name: '替换照片' }).click()
  await (await replacement).setFiles(sample)
  await expect(panel(page).getByRole('status')).toHaveText('照片已替换')
  await page.getByLabel('标题', { exact: true }).fill('冬夜纪念')
  await page.getByRole('textbox', { name: '回忆', exact: true }).fill('冬夜的一张新照片。')
  await page.getByRole('button', { name: '保存文字' }).click()
  await expect(panel(page).getByRole('status')).toHaveText('回忆文字已保存')
  await page.getByRole('button', { name: '前移', exact: true }).click()
  await expect(panel(page).locator('.count')).toHaveText('01 / 12')
  await page.reload()
  await expect(scene(page)).toHaveAttribute('data-state', 'TREE')
  await page.keyboard.press('a')
  await expect(panel(page).getByRole('heading', { name: '冬夜纪念' })).toBeVisible()
  await expect(panel(page).locator('#polaroid img')).toHaveAttribute('src', /^data:image\//)
  await page.getByRole('button', { name: '编辑相册' }).click()
  await page.getByRole('button', { name: '移除', exact: true }).click()
  await expect(panel(page).locator('.count')).toHaveText('01 / 11')
  const chooser = page.waitForEvent('filechooser')
  await page.getByRole('button', { name: '导入更多' }).click()
  await (await chooser).setFiles(sample)
  await expect(panel(page).locator('.count')).toHaveText('12 / 12')
})

test('许愿文字编辑、静默许愿、爱心、礼盒揭晓与音乐开关', async ({ page }) => {
  await open(page)
  await expect(scene(page)).toHaveAttribute('data-state', 'TREE')
  await page.keyboard.press('w')
  await expect(scene(page)).toHaveAttribute('data-state', 'WISH')
  await expect(panel(page).getByText('闭上眼睛，许下属于你的圣诞愿望。')).toBeVisible()
  const wish = page.getByLabel('写下愿望')
  await wish.fill('愿明年继续一起看雪')
  await wish.press('1')
  await expect(scene(page)).toHaveAttribute('data-theme', 'starry')
  await page.getByRole('button', { name: '放飞愿望' }).click()
  await expect(panel(page)).toBeHidden()
  await expect(page.locator('.wish-trail')).toBeVisible()
  await expect(page.locator('#toast')).toContainText('愿你在每个漫长的冬夜')
  await page.keyboard.press('w')
  await page.getByRole('button', { name: '放飞愿望' }).click()
  await expect(panel(page)).toBeHidden()
  await page.keyboard.press('h')
  await expect(scene(page)).toHaveAttribute('data-state', 'HEART')
  await expect(page.getByText('把这一整片星光，送给你。')).toBeVisible()
  await expect(scene(page)).toHaveAttribute('data-state', 'TREE')
  await page.keyboard.press('g')
  await expect(scene(page)).toHaveAttribute('data-state', 'GIFT')
  await page.getByRole('button', { name: '拉开丝带' }).click()
  await expect(panel(page).getByRole('heading', { name: '给你的冬日星光' })).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(panel(page)).toBeHidden()
  await page.keyboard.press('m')
  await expect(page.getByRole('button', { name: '暂停音乐' })).toHaveAttribute('aria-pressed', 'true')
  await page.keyboard.press('m')
  await expect(page.getByRole('button', { name: '开启音乐' })).toHaveAttribute('aria-pressed', 'false')
})

test('设置支持导入、导出，刷新恢复礼物内容和默认主题', async ({ page }) => {
  await open(page)
  await page.getByRole('button', { name: '个性化设置' }).click()
  const bytes = Buffer.from(JSON.stringify({
    version: 1, theme: 'aurora', quality: 'medium', recipient: '冬日旅人',
    blessing: '愿一路都有灯。', gift: { type: 'letter', trigger: 'manual', title: '给冬日旅人的信', letter: '雨雪停歇时，再见。' },
  }))
  const chosen = page.waitForEvent('filechooser')
  await page.getByRole('button', { name: '导入配置' }).click()
  await (await chosen).setFiles({ name: 'personal.json', mimeType: 'application/json', buffer: bytes })
  await expect(page.getByLabel('收礼人')).toHaveValue('冬日旅人')
  const download = page.waitForEvent('download')
  await page.getByRole('button', { name: '导出配置' }).click()
  const exported = JSON.parse(await readFile((await (await download).path())!, 'utf8'))
  expect(exported.theme).toBe('aurora')
  expect(exported.recipient).toBe('冬日旅人')
  await page.getByRole('button', { name: '应用并保存' }).click()
  await expect(panel(page)).toBeHidden()
  await page.reload()
  await expect(scene(page)).toHaveAttribute('data-theme', 'aurora')
  await expect(scene(page)).toHaveAttribute('data-quality', 'medium')
  await page.keyboard.press('g')
  await page.getByRole('button', { name: '拉开丝带' }).click()
  await expect(panel(page).getByRole('heading', { name: '给冬日旅人的信' })).toBeVisible()
  await expect(panel(page).getByText('雨雪停歇时，再见。')).toBeVisible()
})

test('窄屏触屏、沉浸模式、横屏导航和 Canvas 降级', async ({ browser, baseURL }) => {
  const context = await browser.newContext({ baseURL, viewport: { width: 390, height: 844 }, hasTouch: true, deviceScaleFactor: 2 })
  try {
    const page = await context.newPage()
    await page.addInitScript(() => {
      const get = HTMLCanvasElement.prototype.getContext
      HTMLCanvasElement.prototype.getContext = function(type: string, ...args: unknown[]) {
        if (type === 'webgl2') return null
        return (Reflect.apply(get, this, [type, ...args]))
      } as typeof get
    })
    await open(page)
    await expect(scene(page)).toHaveAttribute('data-renderer', 'canvas')
    await page.getByRole('button', { name: '散开', exact: true }).tap()
    await expect(scene(page)).toHaveAttribute('data-state', 'SCATTER')
    await page.getByRole('button', { name: '相册', exact: true }).tap()
    await expect(panel(page)).toBeVisible()
    const viewport = await page.locator('body').evaluate(node => ({ width: innerWidth, content: node.scrollWidth }))
    expect(viewport.content).toBeLessThanOrEqual(viewport.width)
    await page.getByRole('button', { name: '关闭', exact: true }).tap()
    await expect(panel(page)).toBeHidden()
    await page.getByRole('button', { name: '沉浸模式', exact: true }).tap()
    await expect(scene(page)).toHaveAttribute('data-immersive', 'true')
    await page.keyboard.press('Escape')
    await expect(scene(page)).toHaveAttribute('data-immersive', 'false')
    await page.setViewportSize({ width: 844, height: 390 })
    await page.getByRole('button', { name: '操作指南', exact: true }).tap()
    await expect(panel(page).getByRole('heading', { name: '操作指南' })).toBeVisible()
    await expect(panel(page).getByRole('link', { name: '查看 PDF' })).toBeVisible()
    await expect(panel(page).getByRole('link', { name: '下载 PDF' })).toBeVisible()
  } finally { await context.close() }
})

test('场景截图保存三主题、散开、相册、爱心、礼物与手机竖屏', async ({ page, browser, baseURL }) => {
  test.setTimeout(110000)
  const directory = 'docs/screenshots'
  await mkdir(directory, { recursive: true })
  const shot = async (name: string, source = page) => {
    await source.mouse.move(12, 400)
    await source.screenshot({ path: `${directory}/${name}.jpg`, type: 'jpeg', quality: 93, timeout: 18000 })
  }
  await open(page)
  await expect(scene(page)).toHaveAttribute('data-renderer', 'webgl')
  await page.waitForTimeout(1700)
  await shot('01-starry')
  for (const [key, name, screenshot] of [
    ['1', '樱花之梦', '02-sakura'], ['2', '极光之境', '03-aurora'], ['3', '星月夜', ''],
  ]) {
    await page.keyboard.press(key)
    await expect(page.getByRole('heading', { name, exact: true })).toBeVisible()
    await expect(scene(page)).toHaveAttribute('data-state', 'TRANSITION')
    await expect(scene(page)).toHaveAttribute('data-state', 'TREE')
    if (screenshot) {
      await shot(screenshot)
      await page.keyboard.press('Space')
      await expect(scene(page)).toHaveAttribute('data-state', 'SCATTER')
      await page.waitForTimeout(1650)
      await shot(key === '1' ? '09-sakura-scatter' : '10-aurora-scatter')
      await page.keyboard.press('Space')
      await expect(scene(page)).toHaveAttribute('data-state', 'TREE')
    }
  }
  await page.keyboard.press('Space')
  await page.waitForTimeout(1650)
  await shot('04-scatter')
  await page.keyboard.press('a')
  await expect(panel(page)).toBeVisible()
  await page.waitForTimeout(770)
  await shot('05-album')
  await page.keyboard.press('Escape')
  await expect(panel(page)).toBeHidden()
  await page.keyboard.press('w')
  await expect(panel(page).getByRole('heading', { name: '把愿望交给星空' })).toBeVisible()
  await page.waitForTimeout(900)
  await shot('11-wish')
  await page.keyboard.press('Escape')
  await page.keyboard.press('h')
  await page.waitForTimeout(2000)
  await shot('06-heart')
  await page.keyboard.press('Escape')
  await page.keyboard.press('g')
  await page.getByRole('button', { name: '拉开丝带' }).click()
  await expect(panel(page).getByRole('heading', { name: '给你的冬日星光' })).toBeVisible()
  await page.waitForTimeout(850)
  await shot('07-gift')
  const mobile = await browser.newPage({ baseURL, viewport: { width: 390, height: 844 }, hasTouch: true })
  try {
    await open(mobile)
    await expect(scene(mobile)).toHaveAttribute('data-renderer', 'webgl')
    await mobile.waitForTimeout(1300)
    await shot('08-mobile', mobile)
  } finally { await mobile.close() }
})
