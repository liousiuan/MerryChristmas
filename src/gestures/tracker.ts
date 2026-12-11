import { FilesetResolver, HandLandmarker } from '@mediapipe/tasks-vision'
import simdLoader from '../../node_modules/@mediapipe/tasks-vision/wasm/vision_wasm_internal.js?url'
import simdBinary from '../../node_modules/@mediapipe/tasks-vision/wasm/vision_wasm_internal.wasm?url'
import scalarLoader from '../../node_modules/@mediapipe/tasks-vision/wasm/vision_wasm_nosimd_internal.js?url'
import scalarBinary from '../../node_modules/@mediapipe/tasks-vision/wasm/vision_wasm_nosimd_internal.wasm?url'
import { asset } from '../storage/config'
import type { CameraStartupStage } from './camera-errors'
import type { GestureController, GestureFrame } from './controller'
import { POSE_NAMES } from './recognizer'
import type { ViewerStudio } from '../studio/model'

export class HandTracker {
  private task?: HandLandmarker
  private stream?: MediaStream
  private epoch = 0
  private timeout = 0
  private lastTime = -1
  private gap = 48
  private debug = false
  private tuning?: ViewerStudio['gestures']

  constructor(private video: HTMLVideoElement, private drawing: HTMLCanvasElement, private status: HTMLElement,
    private gestures: GestureController, private feedback: (frame: GestureFrame) => void,
    private failed: (reason: string) => void) {}

  get active() { return Boolean(this.stream && this.task) }
  setPreview(on: boolean) { this.debug = on }
  configure(tuning?: ViewerStudio['gestures']) { this.tuning = tuning }

  async start(onStage: (stage: Exclude<CameraStartupStage, 'script'>) => void) {
    const token = ++this.epoch
    onStage('device')
    const stream = await navigator.mediaDevices.getUserMedia({
      audio: false, video: { facingMode: 'user', width: { ideal: 640 }, height: { ideal: 480 }, frameRate: { ideal: 24 } },
    })
    if (token !== this.epoch) { stream.getTracks().forEach(track => track.stop()); return false }
    this.stream = stream
    this.video.srcObject = stream
    onStage('playback')
    await this.video.play()
    if (token !== this.epoch) return false
    onStage('model')
    const simd = await FilesetResolver.isSimdSupported()
    if (token !== this.epoch) return false
    const task = await HandLandmarker.createFromOptions({
      wasmLoaderPath: simd ? simdLoader : scalarLoader,
      wasmBinaryPath: simd ? simdBinary : scalarBinary,
    }, {
      baseOptions: { modelAssetPath: asset('assets/models/hand_landmarker.task'), delegate: 'CPU' },
      runningMode: 'VIDEO', numHands: this.tuning?.twoHands === false ? 1 : 2,
      minHandDetectionConfidence: this.tuning?.confidence ?? .53,
      minHandPresenceConfidence: (this.tuning?.confidence ?? .53) - .01,
      minTrackingConfidence: (this.tuning?.confidence ?? .53) - .02,
    })
    if (token !== this.epoch) { task.close(); return false }
    this.task = task
    stream.getVideoTracks().forEach(track => track.onended = () => {
      if (token === this.epoch) this.failed('摄像头已断开。仍可使用鼠标、触屏和键盘。')
    })
    this.gap = 48
    this.lastTime = -1
    this.status.textContent = '等待手部入镜'
    this.schedule(token)
    return true
  }

  private schedule(token: number) {
    // A hidden video can be decoded without being submitted to the compositor.
    this.timeout = window.setTimeout(() => this.frame(token, performance.now()), this.gap)
  }

  private frame(token: number, now: number) {
    if (token !== this.epoch || !this.task) return
    try {
      if (!document.hidden && this.video.readyState >= 2 && this.video.currentTime !== this.lastTime) {
        const start = performance.now()
        this.lastTime = this.video.currentTime
        const result = this.task.detectForVideo(this.video, now)
        const aspect = this.video.videoWidth / this.video.videoHeight || 1
        const hands = result.landmarks.map((points, i) => ({
          points: points.map(({ x, y, z }) => ({ x: this.tuning?.mirror === false ? x : 1 - x, y, z })),
          world: result.worldLandmarks[i],
          score: result.handednesses[i]?.[0]?.score,
        }))
        const frame = this.gestures.frame(hands, aspect, now)
        this.feedback(frame)
        if (this.debug) this.annotate(frame)
        this.gap = Math.min(140, Math.max(45, (performance.now() - start) * 1.8))
      }
      this.schedule(token)
    } catch {
      this.failed('手势识别已停止。仍可使用鼠标、触屏和键盘。')
    }
  }

  private annotate({ hands, pose, pending }: GestureFrame) {
    const ctx = this.drawing.getContext('2d')!
    const w = this.drawing.width, h = this.drawing.height
    ctx.clearRect(0, 0, w, h)
    ctx.strokeStyle = '#ffd999'
    ctx.fillStyle = '#fff0d7'
    ctx.lineWidth = 1.6
    for (const { points } of hands) {
      for (const { start, end } of HandLandmarker.HAND_CONNECTIONS) {
        ctx.beginPath()
        ctx.moveTo(points[start].x * w, points[start].y * h)
        ctx.lineTo(points[end].x * w, points[end].y * h)
        ctx.stroke()
      }
      for (const point of points) {
        ctx.beginPath()
        ctx.arc(point.x * w, point.y * h, 2, 0, Math.PI * 2)
        ctx.fill()
      }
    }
    const label = hands.length ? (pending ? `${POSE_NAMES[pending]} · 保持` : POSE_NAMES[pose]) : '等待手部入镜 · 请保持光线充足'
    if (this.status.textContent !== label) this.status.textContent = label
  }

  stop() {
    this.epoch++
    if (this.timeout) window.clearTimeout(this.timeout)
    this.stream?.getTracks().forEach(track => { track.onended = null; track.stop() })
    this.video.srcObject = null
    this.stream = undefined
    this.task?.close()
    this.task = undefined
    this.gestures.reset()
  }
}
