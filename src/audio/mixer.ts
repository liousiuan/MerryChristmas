import { clamp } from '../core/math'
import { THEMES } from '../core/themes'
import type { ThemeIndex } from '../core/themes'
import { mediaUrl } from '../storage/config'
import type { Personal } from '../storage/config'

export type Sound = 'scatter' | 'gather' | 'theme' | 'album' | 'meteor' | 'gift' | 'heart'

const phrases = [
  { interval: .43, melody: [72, 76, 79, 83, 81, 79, 76, 74, 69, 72, 76, 79, 77, 76, 74, -1], bass: [48, 45, 41, 43], voice: 'sine' },
  { interval: .70, melody: [69, -1, 73, -1, 76, 71, -1, 64, 66, -1, 71, 73, 76, -1, 74, -1], bass: [45, 42, 50, 40], voice: 'sine' },
  { interval: .37, melody: [67, 72, 76, -1, 79, 76, 74, -1, 67, 71, 74, -1, 77, 74, 72, -1, 69, 72, 76, 81, 79, -1, 76, -1, 65, 69, 74, 77, 76, 74, 72, -1], bass: [48, 43, 45, 41, 45, 48, 41, 43], voice: 'triangle' },
] as const

const chimes: Record<Sound, readonly number[]> = {
  scatter: [88, 85, 81, 76, 69], gather: [65, 72, 76, 81], theme: [76, 81, 88],
  album: [79, 86], meteor: [85, 88, 91, 95], gift: [62, 69, 74, 78, 81, 86], heart: [67, 74, 79, 83],
}

interface Track {
  audio: HTMLAudioElement
  gain: GainNode
  input: MediaElementAudioSourceNode
  url: string
  timer?: number
}

export class AudioMixer {
  enabled = false
  private context?: AudioContext
  private instruments?: [GainNode, GainNode, GainNode]
  private analysed?: AnalyserNode
  private master?: GainNode
  private fx?: GainNode
  private bin = new Uint8Array(64)
  private tracks = new Map<ThemeIndex, Track>()
  private cursors = new Map<ThemeIndex, number>()
  private clips = new Set<Track>()
  private config: Personal
  private current: ThemeIndex
  private next = 0
  private phase = 0
  private quiet = 0
  private dead = false

  constructor(config: Personal, initial: ThemeIndex) { this.config = config; this.current = initial }

  private unlock() {
    if (this.dead) return
    if (!this.context) {
      try {
        const context = this.context = new AudioContext()
        this.master = context.createGain()
        this.analysed = context.createAnalyser()
        this.analysed.fftSize = 128
        this.analysed.smoothingTimeConstant = .78
        this.master.gain.value = this.config.volume
        this.analysed.connect(this.master).connect(context.destination)
        this.fx = context.createGain()
        this.fx.gain.value = .61
        this.fx.connect(this.analysed)
        this.instruments = [0, 1, 2].map(() => {
          const gain = context.createGain()
          gain.gain.value = 0
          gain.connect(this.analysed!)
          return gain
        }) as [GainNode, GainNode, GainNode]
      } catch { return }
    }
    if (this.context.state === 'suspended') void this.context.resume().catch(() => {})
  }

  toggle() {
    if (this.config.studio?.audio.enabled === false) return false
    this.enabled = !this.enabled
    if (this.enabled) this.unlock()
    this.balance()
    return this.enabled
  }

  prime() { if (this.config.soundEffects) this.unlock() }

  configure(config: Personal) {
    this.config = config
    if (config.studio?.audio.enabled === false) this.enabled = false
    this.balance()
  }

  changeTheme(theme: ThemeIndex) {
    if (theme === this.current) return
    this.current = theme
    this.phase = 0
    this.next = this.context?.currentTime ?? 0
    this.balance()
  }

  private balance() {
    const context = this.context
    if (!context || !this.analysed || !this.instruments) return
    for (const index of [0, 1, 2] as const) {
      const target = this.enabled && index === this.current
      const playlist = this.playlist(index)
      const selected = playlist[(this.cursors.get(index) ?? 0) % (playlist.length || 1)]
      const source = selected?.src || this.config.music[THEMES[index].id]
      let track = this.tracks.get(index)
      if (track && track.url !== source) {
        this.releaseTrack(track)
        this.tracks.delete(index)
        track = undefined
      }
      if (target && source && !track) {
        const audio = new Audio()
        audio.crossOrigin = 'anonymous'
        audio.preload = 'none'
        audio.src = mediaUrl(source)
        const gain = context.createGain()
        gain.gain.value = 0
        const input = context.createMediaElementSource(audio)
        input.connect(gain).connect(this.analysed)
        track = { audio, gain, input, url: source }
        this.tracks.set(index, track)
        if (selected) audio.onended = () => {
          if (index !== this.current || !this.enabled || this.tracks.get(index)?.audio !== audio) return
          const count = this.playlist(index).length
          const next = (this.cursors.get(index) ?? 0) + 1
          if (count && (next < count || this.config.studio?.audio.loop)) {
            this.cursors.set(index, next % count)
            this.balance()
          }
        }
      }
      if (track) {
        clearTimeout(track.timer)
        const fade = this.config.studio?.audio.fade ?? .78
        track.audio.loop = selected?.loop ?? true
        track.gain.gain.setTargetAtTime(target ? .78 * (selected?.volume ?? 1) : 0, context.currentTime, Math.max(.01, fade / 3))
        if (target) {
          const playing = track
          void track.audio.play().catch(() => {
            if (this.tracks.get(index) === playing && this.enabled && index === this.current) {
              this.instruments?.[index].gain.setTargetAtTime(1, context.currentTime, .24)
            }
          })
        } else {
          const fading = track
          track.timer = window.setTimeout(() => fading.audio.pause(), Math.max(60, fade * 1400))
        }
      }
      this.instruments[index].gain.setTargetAtTime(target && !track ? 1 : 0, context.currentTime, .26)
    }
    this.master?.gain.setTargetAtTime(this.config.volume * (1 - this.quiet * .65), context.currentTime, .20)
  }

  private playlist(index: ThemeIndex) {
    const tracks = this.config.studio?.audio.tracks || []
    const local = tracks.filter(track => track.enabled && track.scope === THEMES[index].id)
    return local.length ? local : tracks.filter(track => track.enabled && track.scope === 'global')
  }

  playClip(source: string, volume = 1) {
    if (!source) return
    this.unlock()
    if (!this.context || !this.fx) return
    const audio = new Audio()
    audio.crossOrigin = 'anonymous'
    audio.src = mediaUrl(source)
    const input = this.context.createMediaElementSource(audio), gain = this.context.createGain()
    gain.gain.value = volume
    input.connect(gain).connect(this.fx)
    const clip = { audio, input, gain, url: source }
    this.clips.add(clip)
    const finish = () => {
      if (!this.clips.delete(clip)) return
      this.releaseTrack(clip)
    }
    audio.onended = finish
    void audio.play().catch(finish)
  }

  private releaseTrack(track: Track) {
    window.clearTimeout(track.timer)
    track.audio.pause()
    track.audio.removeAttribute('src')
    track.audio.load()
    track.input.disconnect()
    track.gain.disconnect()
  }

  private note(output: AudioNode, pitch: number, at: number, duration: number, loudness: number, voice: OscillatorType) {
    const context = this.context!
    const oscillator = context.createOscillator()
    const envelope = context.createGain()
    oscillator.type = voice
    oscillator.frequency.value = 440 * 2 ** ((pitch - 69) / 12)
    envelope.gain.setValueAtTime(.0001, at)
    envelope.gain.exponentialRampToValueAtTime(loudness, at + .025)
    envelope.gain.exponentialRampToValueAtTime(.0001, at + duration)
    oscillator.connect(envelope).connect(output)
    oscillator.start(at)
    oscillator.stop(at + duration + .035)
    oscillator.onended = () => { oscillator.disconnect(); envelope.disconnect() }
  }

  private schedule() {
    const context = this.context!
    const channel = this.instruments![this.current]
    const phrase = phrases[this.current]
    this.next = Math.max(context.currentTime + .008, this.next)
    if (this.next > context.currentTime + .12) return
    const bar = this.phase % phrase.melody.length
    const pitch = phrase.melody[bar]
    if (pitch >= 0) {
      this.note(channel, pitch, this.next, this.current === 1 ? 2.1 : 1.27, .17, phrase.voice)
      this.note(channel, pitch + 12, this.next + .006, .40, .026, 'sine')
    }
    if (bar % 4 === 0) {
      const bass = phrase.bass[Math.floor(bar / 4) % phrase.bass.length]
      this.note(channel, bass, this.next, phrase.interval * 6, .17, 'sine')
      this.note(channel, bass + 7, this.next + .041, phrase.interval * 4.8, .076, 'sine')
    }
    this.phase++
    this.next += phrase.interval
  }

  sound(kind: Sound) {
    if (!this.config.soundEffects) return
    const replacement = this.config.studio?.audio.tracks.find(track => track.enabled && track.scope === kind)
    if (replacement) { this.playClip(replacement.src, replacement.volume); return }
    this.unlock()
    const context = this.context
    if (!context || !this.fx) return
    chimes[kind].forEach((pitch, i) => {
      const at = context.currentTime + .018 + i * (kind === 'gift' ? .077 : .046)
      this.note(this.fx!, pitch, at, .50 + i * .075, .13 - i * .012, 'sine')
    })
  }

  tick(quiet: number) {
    if (!this.context || !this.analysed || this.context.state !== 'running') return 0
    if (Math.abs(quiet - this.quiet) > .018) {
      this.quiet = quiet
      this.master?.gain.setTargetAtTime(this.config.volume * (1 - quiet * .65), this.context.currentTime, .18)
    }
    if (this.enabled && this.instruments && (!this.tracks.has(this.current) || this.instruments[this.current].gain.value > .1)) this.schedule()
    this.analysed.getByteFrequencyData(this.bin)
    return clamp(this.bin.subarray(2, 16).reduce((sum, n) => sum + n, 0) / 1400 * (this.config.studio?.audio.react ?? 1))
  }

  visibility(hidden: boolean) {
    if (hidden) void this.context?.suspend().catch(() => {})
    else if (this.enabled) void this.context?.resume().catch(() => {})
  }

  dispose() {
    this.dead = true
    this.tracks.forEach(track => this.releaseTrack(track))
    this.tracks.clear()
    this.clips.forEach(track => this.releaseTrack(track))
    this.clips.clear()
    void this.context?.close().catch(() => {})
  }
}
