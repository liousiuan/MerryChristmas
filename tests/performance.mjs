import { chromium } from 'playwright'

const base = process.env.WONDERLAND_TEST_URL || 'http://127.0.0.1:5173/'
const browser = await chromium.launch({
  channel: process.env.WONDERLAND_BROWSER || undefined,
  args: ['--enable-unsafe-swiftshader'],
})

async function frames(page) {
  return page.evaluate(() => new Promise(resolve => {
    const samples = []
    let start = 0, before = 0
    function frame(now) {
      if (!start) start = now
      if (before) samples.push(now - before)
      before = now
      if (now - start < 2800) requestAnimationFrame(frame)
      else {
        const sorted = [...samples].sort((a, b) => a - b)
        const n = samples.length
        resolve({
          frames: n, meanFps: +(1000 * n / (now - start)).toFixed(1),
          medianMs: +sorted[Math.floor(n * .5)].toFixed(1), p95Ms: +sorted[Math.floor(n * .95)].toFixed(1),
        })
      }
    }
    requestAnimationFrame(frame)
  }))
}

async function heap(cdp) {
  await cdp.send('HeapProfiler.collectGarbage')
  const { metrics } = await cdp.send('Performance.getMetrics')
  const read = (name) => metrics.find(metric => metric.name === name)?.value ?? 0
  return { usedMiB: +(read('JSHeapUsedSize') / 1024 ** 2).toFixed(2), nodes: read('Nodes') }
}

async function measure(profile, viewport, dpr) {
  const context = await browser.newContext({ viewport, deviceScaleFactor: dpr })
  try {
    const page = await context.newPage()
    const errors = []
    page.on('pageerror', error => errors.push(error.message))
    page.on('console', message => { if (message.type() === 'error') errors.push(message.text()) })
    await page.route('**/config/personal.json', route => route.fulfill({ json: { version: 1, quality: profile } }))
    await page.goto(base)
    await page.locator('[data-renderer="webgl"][data-state="TREE"]').waitFor()
    await page.waitForTimeout(1200)
    const cdp = await context.newCDPSession(page)
    await cdp.send('Performance.enable')
    const hardware = await page.locator('#scene').evaluate(canvas => {
      const gl = canvas.getContext('webgl2')
      const ext = gl.getExtension('WEBGL_debug_renderer_info')
      return { renderer: ext ? gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER), buffer: [canvas.width, canvas.height] }
    })
    const steady = await frames(page)
    const before = await heap(cdp)
    await page.keyboard.press('Space')
    const scatter = await frames(page)
    await page.keyboard.press('Space')
    for (const key of ['1', '2', '3']) {
      await page.keyboard.press(key)
      await page.locator('[data-state="TRANSITION"]').waitFor()
      await page.locator('[data-state="TREE"]').waitFor()
    }
    await page.keyboard.press('a')
    await page.locator('dialog[open]').waitFor()
    await page.keyboard.press('ArrowRight')
    await page.keyboard.press('Escape')
    await page.locator('dialog[open]').waitFor({ state: 'hidden' })
    const after = await heap(cdp)
    return { profile, viewport, dpr, hardware, steady, scatter, before, after, errors }
  } finally { await context.close() }
}

try {
  const results = []
  for (const profile of ['low', 'high', 'ultra']) results.push(await measure(profile, { width: 1440, height: 900 }, 1))
  results.push(await measure('medium', { width: 390, height: 844 }, 2))
  console.log(JSON.stringify({ browser: browser.version(), results }, null, 2))
  if (results.some(result => result.errors.length)) process.exitCode = 1
} finally { await browser.close() }
