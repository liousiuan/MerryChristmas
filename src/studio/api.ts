export class StudioError extends Error {
  constructor(readonly status: number, message: string) { super(message) }
}

async function problem(response: Response): Promise<never> {
  const data = await response.json().catch(() => null)
  throw new StudioError(response.status, typeof data?.detail === 'string'
    ? data.detail : (response.status === 401 ? '请重新登录。' : '操作失败，请稍后重试。'))
}

export async function api<T>(path: string, method = 'GET', body?: unknown): Promise<T> {
  const response = await fetch(path, {
    method, credentials: 'same-origin',
    headers: body === undefined || body instanceof FormData ? undefined : { 'Content-Type': 'application/json' },
    body: body === undefined ? undefined : body instanceof FormData ? body : JSON.stringify(body),
  })
  if (!response.ok) return problem(response)
  return response.json()
}

export function upload<T>(path: string, form: FormData, progress: (percent: number) => void): Promise<T> {
  return new Promise((resolve, reject) => {
    const request = new XMLHttpRequest()
    request.open('POST', path)
    request.responseType = 'json'
    request.upload.onprogress = event => { if (event.lengthComputable) progress(Math.round(event.loaded / event.total * 100)) }
    request.onerror = () => reject(new StudioError(0, '连接中断，可重试该文件。'))
    request.onload = () => {
      if (request.status >= 200 && request.status < 300) resolve(request.response as T)
      else reject(new StudioError(request.status, request.response?.detail || '上传失败，请检查文件或登录状态。'))
    }
    request.send(form)
  })
}

export async function download(path: string, filename: string) {
  const response = await fetch(path, { credentials: 'same-origin' })
  if (!response.ok) return problem(response)
  const url = URL.createObjectURL(await response.blob())
  const link = Object.assign(document.createElement('a'), { href: url, download: filename })
  link.click()
  window.setTimeout(() => URL.revokeObjectURL(url), 1500)
}

export const errorText = (error: unknown) => error instanceof Error ? error.message : '操作未成功。'
