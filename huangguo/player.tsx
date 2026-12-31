import {
  AVPlayerView, Button, GeometryReader, HStack, Image, LazyVStack, Menu,
  Navigation, ProgressView, Rectangle, ScrollView, Slider, Spacer, Text,
  VStack, ZStack, useEffect, useObservable, useRef,
} from "scripting"
import { fetchPlayback } from "./client"
import { ACCENT, PAGE_BACKGROUND } from "./design"

const runtime = globalThis as {
  AVPlayer?: new () => {
    setSource(url: string, options?: { headers?: Record<string, string> }): boolean
    play(): void
    pause(): void
    stop(): void
    dispose(): void
    rate: number
    defaultRate?: number
    allowsExternalPlayback?: boolean
    currentTime: number
    duration: number
    timeControlStatus?: string
    onReadyToPlay?: () => void
    onEnded?: () => void
    onTimeControlStatusChanged?: (status: string) => void
    onError?: (message: string) => void
  }
  Device?: {
    screen: { width: number; height: number }
    supportedInterfaceOrientations: string[]
    userConfiguredInterfaceOrientations: string[]
  }
  AVAsset?: new (url: string) => {
    loadTracks(mediaType?: string): Promise<{
      loadNaturalSize(): Promise<{ width: number; height: number }>
      loadPreferredTransform(): Promise<{ a: number; b: number }>
    }[]>
  }
  AirPlay?: {
    presentRoutePicker(options?: {
      prioritizesVideoDevices?: boolean
    }): Promise<void>
  }
  Dialog?: {
    alert(options: {
      title: string; message: string; buttonLabel: string
    }): Promise<void>
  }
}

function portraitWidth(): number {
  const screen = runtime.Device?.screen
  return screen ? Math.min(screen.width, screen.height) : 390
}

// 画面用 AVPlayerView layer 模式（只有画面、没有系统控件），控件全部手搓
// 叠在画面上。打开详情不拉流：封面 + 播放按钮，点播放才拉播放地址并在内嵌播放器里播。全屏是 Navigation.present 的横屏 modal，和
// 内嵌共用同一个 AVPlayer 实例（PlayerSession 持有），进出全屏不重拉、
// 进度接着。绝不在 onDisappear 暂停/释放（全屏触发 disappear，v1.2.0
// 的坑）；退出详情靠 destination() 的 pop 信号暂停，缓存保留进度，
// 再进同一视频不重拉、点播放接着播；换视频/切集才释放旧的。
type AVPlayerInstance = InstanceType<NonNullable<typeof runtime.AVPlayer>>
type CachedPlayer = {
  videoId: string
  player: AVPlayerInstance
  owner: object | null   // 当前使用它的 PlayerSession；离开详情后置空
  session: PlayerSession | null   // 同步暂停状态回界面用
  portrait: boolean | null   // 视频本身是否竖向；null=还没探到
}
let cachedPlayer: CachedPlayer | null = null

/** 只暂停缓存播放器，不释放：保留进度，重新点进同一视频不重拉地址。
 *  由 destination() 的 pop 信号调用。必须连 session 状态一起同步，
 *  只 pause 播放器的话再进来图标还显示播放中、要点两次才能继续
 *  （v2.2.0 实测）。 */
export function pauseCachedPlayer() {
  try { cachedPlayer?.player.pause() } catch { /* ignore */ }
  if (cachedPlayer) cachedPlayer.owner = null
  cachedPlayer?.session?.syncPausedOutside()
}

function releaseCachedPlayer() {
  const cached = cachedPlayer
  cachedPlayer = null
  if (!cached) return
  try { cached.player.onError = undefined } catch { /* ignore */ }
  try { cached.player.onEnded = undefined } catch { /* ignore */ }
  try { cached.player.onReadyToPlay = undefined } catch { /* ignore */ }
  try { cached.player.onTimeControlStatusChanged = undefined } catch { /* ignore */ }
  try { cached.player.pause() } catch { /* ignore */ }
  try { cached.player.stop() } catch { /* ignore */ }
  try { cached.player.dispose() } catch { /* ignore */ }
}

export type Episode = { id: string; no: number; locked?: boolean }
type PlayerPhase = "idle" | "loading" | "ready" | "failed"

const fmtTime = (seconds: number) => {
  if (!Number.isFinite(seconds) || seconds < 0) seconds = 0
  const total = Math.floor(seconds)
  const h = Math.floor(total / 3600)
  const m = Math.floor((total % 3600) / 60)
  const s = total % 60
  const mm = h > 0 ? String(m).padStart(2, "0") : String(m)
  return `${h > 0 ? `${h}:` : ""}${mm}:${String(s).padStart(2, "0")}`
}

/** 一个详情页一个会话：内嵌与全屏共用，状态变更通知两个界面重绘。 */
export class PlayerSession {
  owner: object = {}
  videoId = ""
  workId = ""
  title = ""
  episodes: Episode[] = []
  onEpisodeChange: ((id: string) => void) | null = null
  player: AVPlayerInstance | null = null
  phase: PlayerPhase = "idle"
  playing = false
  buffering = false
  ended = false
  error = ""
  current = 0
  duration = 0
  scrubbing = false
  scrubValue = 0
  controls = true
  speed = 1            // 底部栏选的倍速，持续生效
  speed2 = false       // 长按临时 2 倍速
  portrait: boolean | null = null   // 当前视频是否竖向，全屏方向按它定
  hintPortrait: boolean | null = null   // 封面宽高兜底（单视频才用）
  panelOpen = false   // 全屏选集面板打开时不自动隐藏控件
  inFullscreen = false
  private gen = 0
  private wantPlay = false
  private resumeAt = 0
  private streamUrl = ""
  private mounted = false
  private listeners = new Set<() => void>()
  private pollTimer: ReturnType<typeof setInterval> | null = null
  private hideTimer: ReturnType<typeof setTimeout> | null = null

  subscribe(fn: () => void) {
    this.listeners.add(fn)
    return () => { this.listeners.delete(fn) }
  }
  notify() { this.listeners.forEach(fn => { try { fn() } catch { /* ignore */ } }) }

  get episodeIndex() {
    return this.episodes.findIndex(ep => ep.id === this.videoId)
  }
  get currentEpisode() {
    const index = this.episodeIndex
    return index >= 0 ? this.episodes[index] : null
  }
  /** 全屏方向：本地视频尺寸优先，封面兜底，都没有为 null（不锁方向）。 */
  get orientationPortrait(): boolean | null {
    return this.portrait ?? this.hintPortrait
  }

  /** 点播放/点集进全屏前激活：没有小框后详情页不再 attach，
   *  不激活的话 load 完成不会自动播放。 */
  activate() { this.mounted = true }

  /** 外部暂停（返回主界面 pop）后同步状态：图标显示播放三角，
   *  再进来点一次就能继续，不用先点暂停再点播放。 */
  syncPausedOutside() {
    this.wantPlay = false
    this.playing = false
    this.buffering = false
    this.speed2 = false
    this.controls = true
    this.clearHideTimer()
    this.notify()
  }

  setPanelOpen(open: boolean) {
    this.panelOpen = open
    if (open) {
      this.controls = true
      this.clearHideTimer()
    } else {
      this.scheduleHide()
    }
    this.notify()
  }

  /** 详情页挂载：缓存里正是这个视频就接管（暂停态、保留进度、不拉流），
   *  否则停在封面 + 播放按钮，什么都不拉。 */
  attach(videoId: string) {
    this.mounted = true
    if (this.videoId !== videoId) {
      // 选集在详情页里切换时 videoId 先变：已在拉/已就绪的不重置。
      if (this.phase === "idle" || this.phase === "failed") this.videoId = videoId
    }
    const cached = cachedPlayer
    if (cached && cached.videoId === this.videoId &&
        (cached.owner === null || cached.owner === this.owner)) {
      cached.owner = this.owner
      cached.session = this
      if (this.player !== cached.player) {
        this.player = cached.player
        this.phase = "ready"
        this.ended = false
        this.error = ""
        this.portrait = cached.portrait
        this.attachCallbacks(cached.player)
        this.readTimes()
      }
      // 图标必须与播放器实际状态一致：返回时已被暂停就显示播放三角，
      // 点一次继续。同一 session 被导航保留时 playing 可能还是旧值。
      const status = (() => {
        try { return cached.player.timeControlStatus } catch { return undefined }
      })()
      const actuallyPlaying = status === "playing" ||
        status === "waitingToPlayAtSpecifiedRate"
      this.wantPlay = actuallyPlaying
      this.playing = actuallyPlaying
      this.buffering = status === "waitingToPlayAtSpecifiedRate"
      if (!actuallyPlaying) this.controls = true
      this.startPoll()
    } else if (this.player && cachedPlayer?.player !== this.player) {
      // 缓存已被相关视频占用、本页播放器已释放：回到封面，点播放重拉。
      this.player = null
      this.phase = "idle"
      this.playing = false
      this.current = 0
      this.duration = 0
    }
    this.notify()
  }

  /** 离开详情：只暂停断声，播放器留缓存供再进同一视频复用。 */
  detach() {
    this.mounted = false
    this.wantPlay = false
    this.stopPoll()
    this.clearHideTimer()
    if (this.player && cachedPlayer?.player === this.player) {
      try { this.player.pause() } catch { /* ignore */ }
      if (cachedPlayer.owner === this.owner) cachedPlayer.owner = null
    }
    this.syncPausedOutside()
  }

  /** 点内嵌播放按钮：已就绪就接着播（播完则从头），否则拉流后播。 */
  pressPlay(videoId: string) {
    if (this.phase === "ready" && this.player && this.videoId === videoId &&
        cachedPlayer?.player === this.player) {
      if (this.ended) this.seekTo(0)
      this.resume()
      return
    }
    void this.load(videoId, false)
  }

  /** 重新加载：停掉当前、绕过清单缓存强制重拉当前视频/集、从头播。
   *  拉取中也能点，gen 让旧请求回来时直接作废，不盖新状态。 */
  refetch() {
    if (!this.videoId) return
    void this.load(this.videoId, true)
  }

  playEpisode(id: string) {
    const episode = this.episodes.find(item => item.id === id)
    if (episode?.locked) {
      this.error = "第" + episode.no + "集已锁定"
      this.controls = true
      this.notify()
      return
    }
    if (id === this.videoId &&
        (this.phase === "ready" || this.phase === "loading")) return
    this.onEpisodeChange?.(id)
    return this.load(id, false)
  }

  stepEpisode(delta: number) {
    const index = this.episodeIndex
    const next = this.episodes[index + delta]
    if (next) this.playEpisode(next.id)
  }

  async load(videoId: string, force: boolean) {
    const gen = ++this.gen
    if (videoId !== this.videoId) this.hintPortrait = null
    this.videoId = videoId
    this.phase = "loading"
    this.playing = false
    this.buffering = false
    this.ended = false
    this.error = ""
    this.wantPlay = true
    this.controls = true
    this.notify()
    const cached = cachedPlayer
    if (!force && cached && cached.videoId === videoId &&
        (cached.owner === null || cached.owner === this.owner)) {
      cached.owner = this.owner
      cached.session = this
      this.player = cached.player
      this.phase = "ready"
      this.portrait = cached.portrait
      this.attachCallbacks(cached.player)
      this.readTimes()
      this.startPoll()
      this.resume()
      this.notify()
      return
    }
    releaseCachedPlayer()
    this.player = null
    this.portrait = null
    let stream: string
    let streamHeaders: Record<string, string> = {}
    const streamPortrait: boolean | null = null
    try {
      const episode = this.currentEpisode
      if (!episode) throw new Error("没有集数")
      if (episode.locked) throw new Error("这一集已锁定")
      const playback = await fetchPlayback(this.workId, episode.no)
      stream = playback.url
      streamHeaders = playback.headers
      if (playback.playableRanges.length) {
        this.episodes = this.episodes.map(item => ({
          ...item,
          locked: !playback.playableRanges.some(
            range => item.no >= range[0] && item.no <= range[1]),
        }))
      }
    } catch (error) {
      if (gen === this.gen) {
        this.phase = "failed"
        this.error = error instanceof Error ? error.message : "视频加载失败"
        this.notify()
      }
      return
    }
    if (gen !== this.gen) return
    if (!runtime.AVPlayer) {
          this.phase = "failed"
      this.notify()
      return
    }
    try {
      const audio = (globalThis as { SharedAudioSession?: {
        setCategory(c: string, o: string[]): Promise<void>
        setActive(a: boolean): Promise<void>
        configure?(options: {
          category: string; mode?: string; routeSharingPolicy?: string
        }): Promise<void>
      } }).SharedAudioSession
      // longFormVideo 让系统隔空播放按长视频处理；不支持就退回旧设置。
      if (audio?.configure) {
        await audio.configure({
          category: "playback", mode: "moviePlayback",
          routeSharingPolicy: "longFormVideo",
        })
      } else {
        await audio?.setCategory("playback", [])
      }
      await audio?.setActive(true)
    } catch { /* ignore */ }
    if (gen !== this.gen) return
    const av = new runtime.AVPlayer()
    try { av.allowsExternalPlayback = true } catch { /* ignore */ }
    if (!av.setSource(stream, { headers: streamHeaders })) {
      try { av.dispose() } catch { /* ignore */ }
          if (gen === this.gen) {
        this.phase = "failed"
        this.notify()
      }
      return
    }
    cachedPlayer = {
      videoId, player: av, owner: this.mounted ? this.owner : null,
      session: this, portrait: streamPortrait,
    }
    this.player = av
    this.streamUrl = stream
    // 方向在拉到地址后探轨道并缓存，点全屏直接用。
    this.portrait = streamPortrait
    this.phase = "ready"
    void this.probePortrait(videoId, stream)
    this.current = 0
    this.duration = 0
    this.attachCallbacks(av)
    this.startPoll()
    if (this.wantPlay && this.mounted) this.resume()
    this.notify()
  }

  /** 拉到地址后探播放轨道尺寸并缓存，决定全屏方向。 */
  async probePortrait(videoId: string, stream: string) {
    try {
      if (!runtime.AVAsset || this.portrait !== null) return
      const tracks = await new runtime.AVAsset(stream).loadTracks("video")
      if (!tracks.length) return
      const size = await tracks[0].loadNaturalSize()
      let width = size.width
      let height = size.height
      try {
        const t = await tracks[0].loadPreferredTransform()
        if (Math.abs(t.b) > Math.abs(t.a)) { width = size.height; height = size.width }
      } catch { /* ignore */ }
      if (!width || !height || this.videoId !== videoId) return
      this.portrait = height > width
      if (cachedPlayer?.videoId === videoId) {
        cachedPlayer.portrait = this.portrait
      }
      this.notify()
    } catch { /* 探不到就不锁方向，封面兜底 */ }
  }

  private attachCallbacks(av: AVPlayerInstance) {
    av.onReadyToPlay = () => {
      if (this.player !== av) return
      // 播放器一就绪就确认方向（拉流时没读到的在这里补探一次）。
      if (this.portrait === null && this.streamUrl) {
        void this.probePortrait(this.videoId, this.streamUrl)
      }
      this.readTimes()
      if (this.wantPlay && this.mounted && !this.playing) this.resume()
      this.notify()
    }
    av.onTimeControlStatusChanged = (status: string) => {
      if (this.player !== av) return
      // 用户意图为准：已暂停却报在播（长按松手写 rate 等误恢复），
      // 立刻再暂停，图标不被状态回调带偏。
      if (!this.wantPlay &&
          (status === "playing" ||
           status === "waitingToPlayAtSpecifiedRate")) {
        try { av.pause() } catch { /* ignore */ }
        this.playing = false
        this.buffering = false
        this.notify()
        return
      }
      this.buffering = status === "waitingToPlayAtSpecifiedRate" &&
        this.wantPlay
      if (status === "playing") this.error = ""
      this.notify()
    }
    av.onEnded = () => {
      if (this.player !== av) return
      this.playing = false
      this.buffering = false
      const next = this.episodes[this.episodeIndex + 1]
      if (next && !next.locked) {
        this.playEpisode(next.id)   // 播完自动下一集
        return
      }
      if (next?.locked) this.error = "下一集已锁定"
      this.ended = true
      this.controls = true
      this.clearHideTimer()
      this.notify()
    }
    av.onError = () => {
      if (this.player !== av) return
      if (this.current <= 0 && !this.playing) {
        this.phase = "failed"
      } else {
        this.error = "播放卡住了，可点重新加载"
        this.controls = true
      }
      this.notify()
    }
  }

  resume() {
    if (!this.player) return
    this.wantPlay = true
    this.resumeAt = Date.now()
    this.ended = false
    // 用 defaultRate 定起播速度，不直接写 rate：给暂停中的播放器写
    // 非零 rate 等于恢复播放，正是 v2.0.0 暂停失效的根因（长按手势
    // 松手回调无条件把 rate 写回 1，刚暂停就被顶回去播）。
    try {
      this.player.defaultRate = this.speed2 ? 2 : this.speed
    } catch { /* ignore */ }
    try { this.player.play() } catch { /* ignore */ }
    this.playing = true
    this.scheduleHide()
    this.notify()
  }

  pause() {
    this.wantPlay = false
    this.speed2 = false
    try { this.player?.pause() } catch { /* ignore */ }
    this.playing = false
    this.buffering = false
    this.controls = true
    this.clearHideTimer()
    this.notify()
  }

  togglePlay() {
    if (this.phase !== "ready" || !this.player) return
    // 以播放器实际状态为准：已被外部暂停时点一次就继续。
    let status: string | undefined
    try { status = this.player.timeControlStatus } catch { /* ignore */ }
    if (this.wantPlay && status !== "paused") this.pause()
    else {
      if (this.ended) this.seekTo(0)
      this.resume()
    }
  }

  /** 底部栏倍速：选了持续生效。只在正在播时写 rate，暂停时只记下，
   *  下次起播用 defaultRate 带上，绝不靠写 rate 把暂停顶成播放。 */
  setSpeed(value: number) {
    this.speed = value
    try {
      if (this.player) this.player.defaultRate = value
      if (this.player && this.wantPlay && !this.speed2) {
        this.player.rate = value
      }
    } catch { /* ignore */ }
    this.showControls()
  }

  seekTo(seconds: number) {
    if (!this.player) return
    const max = this.duration > 0 ? this.duration : seconds
    const target = Math.min(Math.max(0, seconds), max)
    try { this.player.currentTime = target } catch { /* ignore */ }
    this.current = target
    if (target < max) this.ended = false
    this.notify()
  }

  seekBy(delta: number) {
    this.seekTo((this.scrubbing ? this.scrubValue : this.current) + delta)
    this.showControls()
  }

  setSpeed2(on: boolean) {
    if (on && !this.wantPlay) return   // 暂停时长按不误播
    this.speed2 = on
    // 松手回到所选倍速；暂停状态绝不写 rate，否则等于恢复播放。
    try {
      if (this.player && this.wantPlay) {
        this.player.rate = on ? 2 : this.speed
      }
    } catch { /* ignore */ }
    this.notify()
  }

  showControls() {
    this.controls = true
    this.scheduleHide()
    this.notify()
  }

  toggleControls() {
    this.controls = !this.controls
    if (this.controls) this.scheduleHide()
    else this.clearHideTimer()
    this.notify()
  }

  private scheduleHide() {
    this.clearHideTimer()
    if (!this.playing || this.panelOpen) return
    this.hideTimer = setTimeout(() => {
      this.controls = false
      this.notify()
    }, 3000)
  }
  private clearHideTimer() {
    if (this.hideTimer) clearTimeout(this.hideTimer)
    this.hideTimer = null
  }

  private readTimes() {
    if (!this.player) return
    try {
      const duration = this.player.duration
      if (Number.isFinite(duration) && duration > 0) this.duration = duration
      const current = this.player.currentTime
      if (Number.isFinite(current) && current >= 0) {
        this.current = current
        if (!this.scrubbing) this.scrubValue = current
      }
    } catch { /* ignore */ }
  }

  private startPoll() {
    if (this.pollTimer) return
    this.pollTimer = setInterval(() => {
      if (!this.player || cachedPlayer?.player !== this.player) return
      const beforeCurrent = Math.floor(this.current)
      const beforeDuration = Math.floor(this.duration)
      const beforePlaying = this.playing
      this.readTimes()
      try {
        const status = this.player.timeControlStatus
        if (status) {
          // 轮询只同步缓冲状态，不覆盖用户暂停/播放意图。
          this.buffering = this.wantPlay &&
            status === "waitingToPlayAtSpecifiedRate"
          if (!this.wantPlay && status === "playing") {
            try { this.player.pause() } catch { /* ignore */ }
          }
          // 系统层面暂停（返回/来电等）后同步图标；起播后 1.5 秒内
          // 状态可能短暂报 paused，不误判。
          if (this.wantPlay && status === "paused" &&
              Date.now() - this.resumeAt > 1500 && !this.ended) {
            this.syncPausedOutside()
          }
        }
      } catch { /* ignore */ }
      if (Math.floor(this.current) !== beforeCurrent ||
          Math.floor(this.duration) !== beforeDuration ||
          this.playing !== beforePlaying) {
        this.notify()
      }
    }, 500)
  }
  private stopPoll() {
    if (this.pollTimer) clearInterval(this.pollTimer)
    this.pollTimer = null
  }
}

function useSession(session: PlayerSession) {
  const tick = useObservable(0)
  useEffect(
    () => session.subscribe(() => tick.setValue(tick.value + 1)),
    [session],
  )
}

function PlayerIconButton({ icon, size = 20, action, disabled, hitSize }: {
  icon: string; size?: number; action: () => void; disabled?: boolean
  hitSize?: number   // 点击范围边长（图标大小不变）
}) {
  const hit = hitSize ?? size + 20
  return <Button buttonStyle="plain" action={action}>
    <Image systemName={icon} font={size} foregroundStyle="white"
      frame={{ width: hit, height: hit }}
      contentShape="rect"
      shadow={{ color: "rgba(0,0,0,0.85)", radius: 4, x: 0, y: 1 }}
      opacity={disabled ? 0.35 : 1} />
  </Button>
}

/** 全屏中间三按钮：纯白色图标 + 黑底阴影，不要液态玻璃；
 *  点击范围保持整个圆的直径大小。 */
function CenterIconButton({ icon, size, diameter, action }: {
  icon: string; size: number; diameter: number; action: () => void
}) {
  return <Button buttonStyle="plain" action={action}>
    <Image systemName={icon} font={size} foregroundStyle="white"
      frame={{ width: diameter, height: diameter }}
      contentShape="circle"
      shadow={{ color: "rgba(0,0,0,0.85)", radius: 5, x: 0, y: 1 }} />
  </Button>
}

function ProgressRow({ session, compact, showNext }: {
  session: PlayerSession; compact?: boolean; showNext?: boolean
}) {
  const index = session.episodeIndex
  const nextEpisode = index >= 0 ? session.episodes[index + 1] : undefined
  const hasNext = !!nextEpisode && !nextEpisode.locked
  const duration = session.duration > 0 ? session.duration : 1
  const value = Math.min(
    session.scrubbing ? session.scrubValue : session.current, duration)
  return <HStack spacing={8} frame={{ maxWidth: "infinity" }}>
    {showNext
      ? <PlayerIconButton icon="forward.end.fill" size={20}
          disabled={!hasNext}
          action={() => { if (hasNext) session.stepEpisode(1) }} />
      : null}
    <Text font={13} foregroundStyle="white"
      shadow={{ color: "rgba(0,0,0,0.85)", radius: 4, x: 0, y: 1 }}>
      {fmtTime(session.scrubbing ? session.scrubValue : session.current)}
    </Text>
    <GeometryReader frame={{ maxWidth: "infinity", height: 28 }}>
      {(proxy: { size: { width: number } }) => {
        const width = Math.max(proxy.size.width, 1)
        const ratio = Math.min(Math.max(value / duration, 0), 1)
        return <ZStack alignment="leading"
          frame={{ width, height: 28 }}
          onTouchGesture={{
            onEvent: (event: {
              phase: string
              location: { x: number; y: number }
            }) => {
              const next = Math.min(Math.max(
                event.location.x / width, 0), 1) * duration
              if (event.phase === "began" || event.phase === "moved") {
                session.scrubbing = true
                session.controls = true
                session.scrubValue = next
                session.notify()
              } else if (event.phase === "ended") {
                session.scrubbing = false
                session.seekTo(next)
                session.showControls()
                session.notify()
              } else if (event.phase === "cancelled") {
                session.scrubbing = false
                session.notify()
              }
            },
          }}>
          <Rectangle fill="rgba(255,255,255,0.35)"
            frame={{ width, height: 4 }}
            clipShape={{ type: "rect", cornerRadius: 2, style: "continuous" }} />
          <Rectangle fill="#FF2E4D"
            frame={{ width: width * ratio, height: 4 }}
            clipShape={{ type: "rect", cornerRadius: 2, style: "continuous" }} />
          <Rectangle fill="white"
            frame={{ width: 12, height: 12 }} clipShape="circle"
            offset={{ x: width * ratio - 6, y: 0 }} />
          {session.scrubbing
            ? <Text font={13} fontWeight="semibold" foregroundStyle="white"
                padding={{ horizontal: 8, vertical: 3 }}
                background="rgba(20,20,26,0.9)"
                clipShape={{ type: "rect", cornerRadius: 6, style: "continuous" }}
                offset={{
                  x: Math.min(Math.max(width * ratio - 24, 0), width - 48),
                  y: -30,
                }}>
                {fmtTime(session.scrubValue)}
              </Text>
            : null}
        </ZStack>
      }}
    </GeometryReader>
    <Text font={13} foregroundStyle="white"
      shadow={{ color: "rgba(0,0,0,0.85)", radius: 4, x: 0, y: 1 }}>
      {session.duration > 0 ? fmtTime(session.duration) : "--:--"}
    </Text>
    {compact ? null : null}
  </HStack>
}

/** 画面上的手势层：小窗和全屏一样，单击显隐控件、双击播放/暂停；
 *  全屏另有长按 2 倍速。单击延迟判定，避免双击时先闪两次控件显隐。 */
function GestureLayer({ session, fullscreen, onIdleTap }: {
  session: PlayerSession; fullscreen?: boolean; onIdleTap?: () => void
}) {
  const lastTapRef = useRef(0)
  const singleTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const longPressedRef = useRef(false)

  function handleTap() {
    if (longPressedRef.current) {
      longPressedRef.current = false
      return
    }
    if (session.phase === "idle" || session.phase === "failed") {
      onIdleTap?.()
      return
    }
    const now = Date.now()
    if (now - lastTapRef.current < 320) {
      lastTapRef.current = 0
      if (singleTimerRef.current) clearTimeout(singleTimerRef.current)
      singleTimerRef.current = null
      session.togglePlay()
      session.showControls()
      return
    }
    lastTapRef.current = now
    if (singleTimerRef.current) clearTimeout(singleTimerRef.current)
    singleTimerRef.current = setTimeout(() => {
      singleTimerRef.current = null
      session.toggleControls()
    }, 320)
  }

  return <Rectangle fill="rgba(0,0,0,0.001)"
    frame={{ maxWidth: "infinity", maxHeight: "infinity" }}
    onTapGesture={handleTap}
    onLongPressGesture={fullscreen ? {
      minDuration: 400,
      perform: () => {
        longPressedRef.current = true
        session.setSpeed2(true)
      },
      onPressingChanged: (pressing: boolean) => {
        // 只有真长按触发过才恢复速度：普通点按松手也会走这里，
        // 无条件恢复会把刚点的暂停顶回去（v2.0.0 暂停失效根因）。
        if (!pressing && longPressedRef.current) {
          session.setSpeed2(false)
          // 长按松手若没触发单击，别让标记吞掉下一次真单击。
          setTimeout(() => { longPressedRef.current = false }, 400)
        }
      },
    } : undefined} />
}

function CenterOverlay({ session, onPlay, fullscreen }: {
  session: PlayerSession; onPlay: () => void; fullscreen?: boolean
}) {
  if (session.phase === "loading") {
    return <VStack spacing={8}>
      <ProgressView progressViewStyle="circular" tint="white" />
      <Text font="footnote" foregroundStyle="white">正在加载视频…</Text>
    </VStack>
  }
  if (session.phase === "failed") {
    return <VStack spacing={10}>
      <Text foregroundStyle="white">{session.error || "视频加载失败"}</Text>
      <Button buttonStyle="plain" action={() => session.refetch()}>
        <Text font="footnote" foregroundStyle="white"
          padding={{ horizontal: 14, vertical: 7 }}
          background={ACCENT} clipShape="capsule">重新加载</Text>
      </Button>
    </VStack>
  }
  if (session.phase === "idle") {
    return <Button buttonStyle="plain" action={onPlay}>
      <ZStack frame={{ width: 64, height: 64 }}>
        <Rectangle fill="rgba(0,0,0,0.55)" clipShape="circle"
          frame={{ width: 64, height: 64 }} />
        <Image systemName="play.fill" font={28} foregroundStyle="white"
          offset={{ x: 2, y: 0 }} />
      </ZStack>
    </Button>
  }
  if (session.buffering && session.playing) {
    return <ProgressView progressViewStyle="circular" tint="white" />
  }
  // 全屏暂停时中间已有播放钮，不再叠一个。
  if (!fullscreen && !session.playing && session.controls) {
    return <Button buttonStyle="plain" action={() => session.togglePlay()}>
      <ZStack frame={{ width: 56, height: 56 }}>
        <Rectangle fill="rgba(0,0,0,0.45)" clipShape="circle"
          frame={{ width: 56, height: 56 }} />
        <Image systemName="play.fill" font={24} foregroundStyle="white"
          offset={{ x: 2, y: 0 }} />
      </ZStack>
    </Button>
  }
  return null
}

/** 全屏选集：系统弹出层。之前的覆盖面板在竖屏点不出来，换机制，
 *  不再猜原因。点集数关掉弹出层并切集；锁定集只提示不关。 */
function EpisodeSheet({ session, onClose }: {
  session: PlayerSession; onClose: () => void
}) {
  useSession(session)
  const notice = useObservable("")
  const cellWidth = Math.floor((portraitWidth() - 32 - 24) / 4)
  return <VStack alignment="leading" spacing={12}
      frame={{ maxWidth: "infinity", maxHeight: "infinity", alignment: "topLeading" }}
      padding={{ top: 20, leading: 16, trailing: 16, bottom: 24 }}
      background={PAGE_BACKGROUND}
      presentationDetents={["medium"]}
      presentationDragIndicator="visible"
      presentationBackground={PAGE_BACKGROUND}
      preferredColorScheme="dark">
    <HStack frame={{ maxWidth: "infinity" }}>
      <Text font="title3" fontWeight="bold">选集</Text>
      <Spacer />
      <Button title="关闭" action={onClose} />
    </HStack>
    {notice.value
      ? <Text font="footnote" foregroundStyle="systemRed">{notice.value}</Text>
      : null}
    <ScrollView frame={{ maxWidth: "infinity", maxHeight: "infinity" }}>
      <LazyVStack alignment="leading" spacing={8}>
        {Array.from(
          { length: Math.ceil(session.episodes.length / 4) },
          (_, row) =>
            <HStack key={row} spacing={8}>
              {session.episodes.slice(row * 4, row * 4 + 4).map(ep =>
                <Button key={ep.id} buttonStyle="plain" action={() => {
                  if (ep.locked) {
                    notice.setValue("第" + ep.no + "集已锁定")
                    return
                  }
                  onClose()
                  session.playEpisode(ep.id)
                }}>
                  <HStack spacing={3} alignment="center"
                    frame={{ width: cellWidth, height: 44, alignment: "center" }}
                    opacity={ep.locked ? 0.45 : 1}
                    background={ep.id === session.videoId
                      ? ACCENT : "tertiarySystemFill"}
                    clipShape={{ type: "rect", cornerRadius: 8 }}>
                    {ep.locked
                      ? <Image systemName="lock.fill" font="caption2"
                          foregroundStyle={ep.id === session.videoId
                            ? "white" : "secondaryLabel"} />
                      : null}
                    <Text font="subheadline"
                      foregroundStyle={ep.id === session.videoId
                        ? "white" : "label"}>
                      {`第${ep.no}集`}
                    </Text>
                  </HStack>
                </Button>)}
            </HStack>)}
      </LazyVStack>
    </ScrollView>
  </VStack>
}

function FullscreenPlayer({ session }: { session: PlayerSession }) {
  useSession(session)
  const pipStatus = useObservable()
  const dismiss = Navigation.useDismiss()
  const sheetPresented = useObservable(false)
  const episode = session.currentEpisode

  // 全屏方向按视频本身：拉流/就绪时已从本地读好尺寸并缓存，进全屏
  // 直接用；竖视频竖屏、横视频横屏。极端情况下还没拿到就先不锁
  // （横竖都行），尺寸一到立刻转过来，哪怕已在全屏里。切集同理。
  // 退出先强制竖屏把详情页转回来，再延迟恢复用户配置。
  const orientationPortrait = session.orientationPortrait
  useEffect(() => {
    try {
      if (runtime.Device) {
        runtime.Device.supportedInterfaceOrientations =
          orientationPortrait === null
            ? ["allButUpsideDown"]
            : orientationPortrait
              ? ["portrait"]
              : ["landscapeLeft", "landscapeRight"]
      }
    } catch { /* ignore */ }
  }, [orientationPortrait])
  // 投屏：普通按钮调系统隔空播放面板，点了必有反应；打不开给提示。
  // （之前的 AirPlayRoutePicker 在手势层上点了没反应，换掉。）
  async function presentAirPlay() {
    try {
      if (!runtime.AirPlay?.presentRoutePicker) {
        throw new Error("当前设备不支持投屏")
      }
      await runtime.AirPlay.presentRoutePicker({
        prioritizesVideoDevices: true,
      })
    } catch (caught) {
      const message = caught instanceof Error ? caught.message : "未知错误"
      try {
        if (runtime.Dialog) {
          await runtime.Dialog.alert({
            title: "投屏打不开", message, buttonLabel: "知道了",
          })
          return
        }
      } catch { /* ignore */ }
      session.error = `投屏打不开：${message}`
      session.showControls()
    }
  }

  useEffect(() => {
    session.showControls()
    return () => {
      try {
        if (runtime.Device) {
          runtime.Device.supportedInterfaceOrientations = ["portrait"]
          const configured = runtime.Device.userConfiguredInterfaceOrientations
          setTimeout(() => {
            try {
              if (runtime.Device) {
                runtime.Device.supportedInterfaceOrientations = configured
              }
            } catch { /* ignore */ }
          }, 700)
        }
      } catch { /* ignore */ }
      session.setSpeed2(false)
    }
  }, [])

  // 上下栏间距按当前设备安全区自适应，不写死：灵动岛/刘海/无刘海/iPad
  // 系统给的安全区都不同，读出来加小边距即可。GeometryReader 在
  // ignoresSafeArea 的 ZStack 外层读，拿到的是真实安全区。
  // 横屏取 max(原间距, 安全区+边距)，避开左右刘海/Home 条且观感接近原样；
  // 拿不到安全区时回退基础边距。
  return <GeometryReader>{proxy => {
    const insets = proxy?.safeAreaInsets
    const hasInsets = !!insets
      && [insets.top, insets.bottom, insets.leading, insets.trailing]
        .every(value => typeof value === "number" && isFinite(value))
    const margin = 8
    const topPadding = hasInsets
      ? (orientationPortrait
        ? insets.top + margin
        : Math.max(14, insets.top + margin))
      : 14
    const bottomPadding = hasInsets
      ? (orientationPortrait
        ? insets.bottom + margin
        : Math.max(14, insets.bottom + margin))
      : 14
    const topLeading = hasInsets
      ? Math.max(16, insets.leading + margin) : 16
    const topTrailing = hasInsets
      ? Math.max(16, insets.trailing + margin) : 16
    const bottomLeading = hasInsets
      ? Math.max(20, insets.leading + margin) : 20
    const bottomTrailing = hasInsets
      ? Math.max(20, insets.trailing + margin) : 20
    return <ZStack frame={{ maxWidth: "infinity", maxHeight: "infinity" }}
      background="black" ignoresSafeArea>
    {session.player
      ? <AVPlayerView player={session.player} pipStatus={pipStatus}
          renderingMode="layer" videoGravity="resizeAspect"
          frame={{ maxWidth: "infinity", maxHeight: "infinity" }} />
      : null}
    <GestureLayer session={session} fullscreen />
    <CenterOverlay session={session} fullscreen onPlay={() => session.refetch()} />
    {session.speed2
      ? <VStack frame={{ maxWidth: "infinity", maxHeight: "infinity", alignment: "top" }}
          padding={{ top: topPadding + 40 }}>
          <Text font="subheadline" foregroundStyle="white"
            padding={{ horizontal: 14, vertical: 7 }}
            background="rgba(0,0,0,0.55)" clipShape="capsule">2倍速</Text>
        </VStack>
      : null}
    {session.error
      ? <VStack frame={{ maxWidth: "infinity", maxHeight: "infinity", alignment: "top" }}
          padding={{ top: topPadding + 40 }}>
          <Text font="subheadline" foregroundStyle="white"
            padding={{ horizontal: 14, vertical: 7 }}
            background="rgba(0,0,0,0.55)" clipShape="capsule">{session.error}</Text>
        </VStack>
      : null}
    {session.controls
      ? <VStack spacing={0}
          frame={{ maxWidth: "infinity", maxHeight: "infinity" }}>
          <HStack spacing={4} padding={{ leading: topLeading, trailing: topTrailing, top: topPadding, bottom: 8 }}
              frame={{ maxWidth: "infinity", alignment: "leading" }}>
            <PlayerIconButton icon="xmark" size={20} hitSize={64}
              action={() => dismiss()} />
            <Spacer />
            <VStack spacing={2} alignment="center">
              <Text font="headline" foregroundStyle="white" lineLimit={1}
                shadow={{ color: "rgba(0,0,0,0.85)", radius: 4, x: 0, y: 1 }}>
                {session.title}
              </Text>
              {episode
                ? <Text font="caption" foregroundStyle="rgba(255,255,255,0.75)"
                    shadow={{ color: "rgba(0,0,0,0.85)", radius: 4, x: 0, y: 1 }}>
                    {"第" + episode.no + "集"}
                  </Text>
                : null}
            </VStack>
            <Spacer />
            <Button buttonStyle="plain" action={() => session.refetch()}>
              <HStack spacing={4} padding={{ horizontal: 14, vertical: 8 }}
                  background="rgba(20,20,26,0.55)" clipShape="capsule"
                  contentShape="capsule">
                <Image systemName="arrow.counterclockwise" font={16}
                  foregroundStyle="white" />
                <Text font="subheadline" foregroundStyle="white">重新加载</Text>
              </HStack>
            </Button>
          </HStack>
          <Spacer />
          <VStack spacing={14} padding={{ leading: bottomLeading, trailing: bottomTrailing, top: 8, bottom: bottomPadding }}>
            <ProgressRow session={session} />
            <HStack spacing={10} frame={{ maxWidth: "infinity" }}>
              <Button buttonStyle="plain"
                  action={() => {
                    if (session.episodes.length) {
                      session.setPanelOpen(true)
                      sheetPresented.setValue(true)
                    }
                  }}
                  sheet={{
                    isPresented: sheetPresented.value,
                    onChanged: (presented: boolean) => {
                      sheetPresented.setValue(presented)
                      if (!presented) {
                        session.setPanelOpen(false)
                        session.showControls()
                      }
                    },
                    content: <EpisodeSheet session={session}
                      onClose={() => sheetPresented.setValue(false)} />,
                  }}>
                <Text font="subheadline" foregroundStyle="white"
                  padding={{ horizontal: 16, vertical: 11 }}
                  frame={{ maxWidth: "infinity", alignment: "center" }}
                  background="rgba(20,20,26,0.55)" clipShape="capsule"
                  contentShape="capsule"
                  opacity={session.episodes.length ? 1 : 0.35}>选集</Text>
              </Button>
              <Menu label={
                <Text font="subheadline" foregroundStyle="white"
                  padding={{ horizontal: 16, vertical: 11 }}
                  frame={{ maxWidth: "infinity", alignment: "center" }}
                  background="rgba(20,20,26,0.55)" clipShape="capsule"
                  contentShape="capsule">
                  {`倍速 ${session.speed}x`}
                </Text>
              }>
                {[0.5, 1, 2, 3].map(value =>
                  <Button key={value} title={`${value} 倍速`}
                    systemImage={session.speed === value
                      ? "checkmark" : undefined}
                    action={() => session.setSpeed(value)} />)}
              </Menu>
              <Button buttonStyle="plain"
                  action={() => void presentAirPlay()}>
                <HStack spacing={4} padding={{ horizontal: 16, vertical: 9 }}
                    background="rgba(20,20,26,0.55)" clipShape="capsule"
                    contentShape="capsule">
                  <Image systemName="airplayvideo" font={15}
                    foregroundStyle="white" />
                  <Text font="subheadline" foregroundStyle="white">投屏</Text>
                </HStack>
              </Button>
            </HStack>
            <HStack spacing={0} frame={{ maxWidth: "infinity" }}>
              <Spacer />
              <PlayerIconButton icon="gobackward.15" size={22} hitSize={56}
                action={() => session.seekBy(-15)} />
              <PlayerIconButton
                icon={session.playing ? "pause.fill" : "play.fill"}
                size={30} hitSize={64}
                action={() => session.togglePlay()} />
              <PlayerIconButton icon="goforward.15" size={22} hitSize={56}
                action={() => session.seekBy(15)} />
              <Spacer />
              <PlayerIconButton icon="forward.end.fill" size={22} hitSize={56}
                disabled={!(session.episodeIndex >= 0 &&
                  session.episodes[session.episodeIndex + 1] &&
                  !session.episodes[session.episodeIndex + 1].locked)}
                action={() => session.stepEpisode(1)} />
            </HStack>
          </VStack>
        </VStack>
      : null}
    </ZStack>
  }}</GeometryReader>
}

async function presentFullscreen(session: PlayerSession) {
  if (session.inFullscreen) return
  // 不等方向：点集立刻进全屏显示拉取中，方向探到后自动转过去；
  // 还没探到就不锁方向。
  session.inFullscreen = true
  session.notify()
  let presentError: unknown = null
  try {
    await Navigation.present({
      element: <FullscreenPlayer session={session} />,
      modalPresentationStyle: "fullScreen",
    })
  } catch (caught) {
    presentError = caught
  } finally {
    session.inFullscreen = false
    session.setSpeed2(false)
    // 退出全屏先强制竖屏，详情页转回来后再恢复用户配置；
    // 延迟再通知一次，让内嵌播放器按竖屏宽度重排。
    try {
      if (runtime.Device) {
        runtime.Device.supportedInterfaceOrientations = ["portrait"]
        const configured = runtime.Device.userConfiguredInterfaceOrientations
        setTimeout(() => {
          try {
            if (runtime.Device) {
              runtime.Device.supportedInterfaceOrientations = configured
            }
          } catch { /* ignore */ }
          session.notify()
        }, 700)
      }
    } catch { /* ignore */ }
    session.pause()
    session.notify()
  }
  if (presentError) throw presentError
}

/** 详情页点播放/点集：先拉到播放地址再进全屏（原脚本的顺序）。
 *  点按当下立刻弹全屏会被界面刷新吞掉，看起来毫无反应。
 *  返回是否成功进全屏；失败时 session.error 有原因。 */
export async function playInFullscreen(
  session: PlayerSession, id: string,
): Promise<boolean> {
  const episode = session.episodes.find(item => item.id === id)
  if (episode?.locked) {
    session.error = "第" + episode.no + "集已锁定"
    session.notify()
    return false
  }
  session.activate()
  if (id === session.videoId && session.phase === "ready" && session.player) {
    if (session.ended) session.seekTo(0)
    session.resume()
  } else {
    await session.playEpisode(id)
    if (session.phase === "failed" || !session.player) return false
  }
  await presentFullscreen(session)
  return true
}

export function usePlayerSession(): PlayerSession {
  const ref = useRef<PlayerSession | null>(null)
  if (!ref.current) ref.current = new PlayerSession()
  return ref.current
}
