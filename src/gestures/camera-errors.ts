export type CameraStartupStage = 'script' | 'device' | 'playback' | 'model'

export function cameraStartupMessage(stage: CameraStartupStage, error: unknown): string {
  if (stage === 'script') return '手势资源下载失败。请确认预览地址可以访问，刷新页面后重试。'
  if (stage === 'model') return '手势模型初始化失败。请刷新页面重试，或用 Chrome、Edge 打开同一地址。'
  if (stage === 'playback') return '摄像头已连接，但浏览器无法播放画面。请刷新页面重试。'

  const name = error instanceof Error ? error.name : ''
  switch (name) {
    case 'NotAllowedError':
    case 'SecurityError':
      return '摄像头权限未开启。请在浏览器的站点权限中允许摄像头。'
    case 'NotFoundError':
    case 'OverconstrainedError':
      return '未找到可用的摄像头。请检查设备是否已连接并启用。'
    case 'NotReadableError':
    case 'AbortError':
      return '摄像头启动失败。请关闭可能正在使用摄像头的其他应用，再试一次。'
    default:
      return '无法访问摄像头。请检查系统与浏览器的摄像头权限。'
  }
}
