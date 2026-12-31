import {
  Button, HStack, Image, Label, LazyVStack, List, Navigation,
  ProgressView,
  NavigationLink, NavigationStack, Path, Script, ScrollView, Slider,
  Spacer,
  Text, TextField, VStack, WebView,
  ZStack, useEffect, useObservable,
} from "scripting"

declare const FileManager: {
  documentsDirectory: string
  createDirectory(path: string, intermediate: boolean): Promise<void>
  writeAsBytes(path: string, bytes: Uint8Array): Promise<void>
  readAsBytes(path: string): Promise<Uint8Array>
  readDirectory(path: string): Promise<string[]>
  remove(path: string): Promise<void>
  stat(path: string): Promise<{ size?: number; modificationDate?: number }>
  exists(path: string): Promise<boolean>
}
declare const DocumentPicker: {
  exportFiles(options: {
    files: { data: unknown; name: string }[]
  }): Promise<string[]>
}
declare const Data: { fromUint8Array(bytes: Uint8Array): unknown }
declare const UIGlass: { regular(): unknown }
declare const Keyboard: { hide(): void }
declare const ShareSheet: {
  present(items: unknown[]): Promise<boolean>
}

const runtime = globalThis as {
  AVPlayer?: new () => {
    setSource(url: string): boolean
    play(): void
    pause(): void
    currentTime: number
    duration: number
  }
  WebViewController?: new () => WebController
  FileManager?: {
    documentsDirectory: string
    createDirectory(path: string, intermediate: boolean): Promise<void>
    writeAsBytes(path: string, bytes: Uint8Array): Promise<void>
    readAsBytes(path: string): Promise<Uint8Array>
    readDirectory(path: string): Promise<string[]>
    remove(path: string): Promise<void>
    stat(path: string): Promise<{ size?: number; modificationDate?: number }>
    exists(path: string): Promise<boolean>
  }
  DocumentPicker?: {
    exportFiles(options: {
      files: { data: unknown; name: string }[]
    }): Promise<string[]>
  }
  Data?: { fromUint8Array(bytes: Uint8Array): unknown }
  UIGlass?: { regular(): unknown }
  Path?: { join(...parts: string[]): string }
  Dialog?: {
    alert(options: {
      title: string; message: string; buttonLabel: string
    }): Promise<void>
  }
}

type WebController = {
  addScriptMessageHandler(
    name: string, handler: (params: unknown) => unknown): Promise<void>
  loadURL(url: string): Promise<boolean>
  evaluateJavaScript(js: string): Promise<unknown>
  dispose(): void
}

type Song = { id: string; name: string; artist: string; cover?: string }

const BASE = "https://www.fangpiw.com"
let controller: WebController | null = null
let seq = 0
const pending = new Map<string, (value: unknown) => void>()

function callPage(js: string): Promise<unknown> {
  if (!controller) return Promise.reject(new Error("网页未就绪"))
  const id = "c" + (++seq)
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      pending.delete(id); reject(new Error("超时"))
    }, 30000)
    pending.set(id, value => { clearTimeout(timer); resolve(value) })
    void controller!.evaluateJavaScript(
      "(async () => { try { const r = await (" + js + ");" +
      " window.__bridge(" + JSON.stringify(id) + ", r); }" +
      " catch (e) { window.__bridge(" + JSON.stringify(id) +
      ", { error: String(e) }); } })(); return true")
      .catch(error => {
        clearTimeout(timer); pending.delete(id); reject(error)
      })
  })
}

async function searchSongs(keyword: string): Promise<Song[]> {
  const result = await callPage(`(async () => {
    const res = await fetch("/s/" + encodeURIComponent(${JSON.stringify(keyword)}));
    const html = await res.text();
    if (html.includes("Just a moment")) return { error: "verify" };
    const doc = new DOMParser().parseFromString(html, "text/html");
    const seen = new Set(); const songs = [];
    doc.querySelectorAll('a[href*="/music/"]').forEach(a => {
      const m = a.getAttribute("href").match(/\\/music\\/(\\d+)/);
      if (!m || seen.has(m[1])) return;
      const row = a.closest("li") || a.parentElement;
      const text = (row ? row.textContent : a.textContent)
        .replace(/\\s+/g, " ").trim();
      const name = a.textContent.replace(/\\s+/g, " ").trim();
      if (!name) return;
      seen.add(m[1]);
      let artist = "";
      const singer = row ? row.querySelector('a[href*="/singer/"]') : null;
      if (singer) artist = singer.textContent.trim();
      let title = name;
      const parts = name.split(" - ");
      if (parts.length > 1) {
        title = parts[0].trim();
        if (!artist) artist = parts.slice(1).join(" - ").trim();
      }
      const img = row ? row.querySelector("img") : null;
      const cover = img ? (img.getAttribute("data-src") || img.src) : "";
      songs.push({ id: m[1], name: title, artist, cover });
    });
    return { songs };
  })()`) as { songs?: Song[]; error?: string }
  if (result.error === "verify") throw new Error("verify")
  if (result.error) throw new Error(result.error)
  return result.songs ?? []
}

async function playUrl(song: Song): Promise<string> {
  if (!controller) throw new Error("网页未就绪")
  await controller.loadURL(BASE + "/music/" + song.id)
  await new Promise(r => setTimeout(r, 2500))
  await controller.evaluateJavaScript(
    "window.__bridge = (id, value) => {" +
    " window.webkit.messageHandlers.bridge" +
    ".postMessage({ id, value }); }; return true")
  const result = await callPage(`(async () => {
    if (document.body.innerText.includes("Just a moment"))
      return { error: "verify" };
    const app = window.appData || {};
    const playId = app.play_id || app.playId || app.id ||
      (document.body.innerHTML.match(/play_id["']?\\s*[:=]\\s*["']?(\\d+)/) || [])[1];
    if (!playId) return { error: "no play_id " + JSON.stringify(app).slice(0, 120) };
    const body = new URLSearchParams({ id: String(playId), purpose: "play" });
    const res = await fetch("/member/common-play-url", {
      method: "POST",
      headers: {
        "Content-Type": "application/x-www-form-urlencoded",
        "X-Requested-With": "XMLHttpRequest",
      },
      body: body.toString(),
    });
    const data = await res.json();
    const url = data?.data?.url || data?.url;
    const img = document.querySelector('img[alt*="封面"]') ||
      [...document.querySelectorAll("img")].find(i =>
        (i.getAttribute("data-src") || i.src || "").includes("cover"));
    const cover = img ? (img.getAttribute("data-src") || img.src) : "";
    return url ? { url, cover } : { error: data?.msg || "no url" };
  })()`) as { url?: string; cover?: string; error?: string }
  if (!result.url) throw new Error(result.error || "no url")
  if (result.cover) song.cover = result.cover
  return result.url
}

function fmt(seconds: number): string {
  if (!seconds || !isFinite(seconds)) return "0:00"
  const m = Math.floor(seconds / 60)
  const s = Math.floor(seconds % 60)
  return m + ":" + (s < 10 ? "0" : "") + s
}

const urlCache = new Map<string, string>()
let player: InstanceType<NonNullable<typeof runtime.AVPlayer>> | null = null

function EqualizerBars() {
  const heights = useObservable([10, 16, 7])
  useEffect(() => {
    const timer = setInterval(() => {
      heights.setValue([
        5 + Math.random() * 13,
        5 + Math.random() * 13,
        5 + Math.random() * 13,
      ])
    }, 280)
    return () => clearInterval(timer)
  }, [])
  return <HStack spacing={2.5} alignment="bottom"
    frame={{ width: 26, height: 20, alignment: "bottom" }}>
    {heights.value.map((h, i) =>
      <VStack key={i} frame={{ width: 3.5, height: h }}
        background="#FF2E4D"
        clipShape={{ type: "rect", cornerRadius: 2, style: "continuous" }} />)}
  </HStack>
}

function RootView() {
  const keyword = useObservable("")
  const songs = useObservable<Song[]>([])
  const loading = useObservable(false)
  const status = useObservable("正在打开放屁网…")
  const statusTimer = { current: 0 as unknown as ReturnType<typeof setTimeout> }
  function showStatus(text: string, hold = false) {
    status.setValue(text)
    clearTimeout(statusTimer.current)
    if (text && !hold) {
      statusTimer.current = setTimeout(() => status.setValue(""), 3000)
    }
  }
  const ready = useObservable(false)
  const showWeb = useObservable(false)
  const playing = useObservable<Song | null>(null)
  const paused = useObservable(false)
  const position = useObservable(0)
  const duration = useObservable(0)
  const downloading = useObservable("")
  const page = useObservable<"search" | "downloads">("search")
  const downloaded = useObservable<{ name: string; path: string; time: number }[]>([])
  const dlKeyword = useObservable("")
  const selected = useObservable<Set<string>>(new Set())
  const selecting = useObservable(false)

  async function shareFiles(paths: string[]) {
    try { await ShareSheet.present(paths) } catch { /* ignore */ }
  }

  function playLocal(item: { name: string; path: string }) {
    if (!runtime.AVPlayer) return
    if (!player) player = new runtime.AVPlayer()
    player.pause()
    if (!player.setSource(item.path)) return
    player.play()
    const base = item.name.replace(/\.mp3$/i, "")
    const parts = base.split(" - ")
    playing.setValue({
      id: "local:" + item.path,
      name: parts[0] || base,
      artist: parts.slice(1).join(" - "),
    })
    paused.setValue(false)
    position.setValue(0)
    duration.setValue(0)
  }

  async function loadDownloaded() {
    const fm = FileManager
    const path = Path
    const dir = path.join(fm.documentsDirectory, "放屁网音乐下载")
    try {
      const names = await fm.readDirectory(dir)
      const items = []
      for (const name of names) {
        if (!name.toLowerCase().endsWith(".mp3")) continue
        const full = path.join(dir, name)
        let time = 0
        try {
          const stat = await fm.stat(full)
          time = stat.modificationDate ?? 0
        } catch { /* ignore */ }
        items.push({ name, path: full, time })
      }
      items.sort((a, b) => b.time - a.time)
      downloaded.setValue(items)
    } catch {
      downloaded.setValue([])
    }
  }

  async function exportFiles(paths: string[]) {
    const fm = FileManager
    const files = []
    for (const p of paths) {
      const bytes = await fm.readAsBytes(p)
      files.push({
        data: Data.fromUint8Array(bytes),
        name: p.split("/").pop() ?? "song.mp3",
      })
    }
    await DocumentPicker.exportFiles({ files })
  }

  async function deleteFiles(paths: string[]) {
    const fm = FileManager
    for (const p of paths) {
      try { await fm.remove(p) } catch { /* ignore */ }
    }
    selected.setValue(new Set())
    await loadDownloaded()
  }

  useEffect(() => {
    if (!runtime.WebViewController) {
      showStatus("当前环境不支持网页")
      return
    }
    controller = new runtime.WebViewController()
    void (async () => {
      await controller!.addScriptMessageHandler("bridge", raw => {
        const msg = raw as { id?: string; value?: unknown }
        if (msg.id && pending.has(msg.id)) {
          pending.get(msg.id)!(msg.value)
          pending.delete(msg.id)
        }
        return true
      })
      await controller!.loadURL(BASE + "/")
      await new Promise(r => setTimeout(r, 3500))
      await controller!.evaluateJavaScript(
        "window.__bridge = (id, value) => {" +
        " window.webkit.messageHandlers.bridge" +
        ".postMessage({ id, value }); }; return document.title")
      ready.setValue(true)
      showStatus("")
    })()
    const timer = setInterval(() => {
      if (player && playing.value && !paused.value) {
        position.setValue(player.currentTime || 0)
        if (player.duration) duration.setValue(player.duration)
      }
    }, 500)
    return () => clearInterval(timer)
  }, [])

  async function search() {
    const key = keyword.value.trim()
    if (!key || loading.value) return
    if (!ready.value) { showStatus("正在打开放屁网，稍等…", true); return }
    loading.setValue(true)
    showStatus("")
    try {
      const result = await searchSongs(key)
      songs.setValue(result)
      if (!result.length) showStatus("没有找到歌曲")
    } catch (error) {
      if (String(error).includes("verify")) {
        showStatus("需要先过一下验证，点完自动回来")
        showWeb.setValue(true)
      } else {
        showStatus("搜索失败，请重试")
      }
    } finally {
      loading.setValue(false)
    }
  }

  async function play(song: Song) {
    showStatus("正在获取播放链接…", true)
    try {
      let url = urlCache.get(song.id) ?? await playUrl(song)
      urlCache.set(song.id, url)
      if (!runtime.AVPlayer) throw new Error("no player")
      if (!player) player = new runtime.AVPlayer()
      player.pause()
      if (!player.setSource(url)) {
        url = await playUrl(song)
        urlCache.set(song.id, url)
        if (!player.setSource(url)) throw new Error("setSource failed")
      }
      player.play()
      playing.setValue({ ...song })
      paused.setValue(false)
      position.setValue(0)
      duration.setValue(0)
      showStatus("")
    } catch (error) {
      if (String(error).includes("verify")) {
        showStatus("需要先过一下验证，点完自动回来")
        showWeb.setValue(true)
      } else {
        showStatus("播放失败：" + String(error).slice(0, 80))
      }
    }
  }

  async function download(song: Song) {
    if (downloading.value) return
    downloading.setValue(song.id)
    showStatus("正在下载 " + song.name + "…", true)
    try {
      let url = urlCache.get(song.id) ?? await playUrl(song)
      urlCache.set(song.id, url)
      let response = await fetch(url)
      if (!response.ok) {
        url = await playUrl(song)
        urlCache.set(song.id, url)
        response = await fetch(url)
      }
      if (!response.ok) throw new Error("HTTP " + response.status)
      const bytes = new Uint8Array(await response.arrayBuffer())
      const fm = FileManager
      const path = Path
      const dir = path.join(fm.documentsDirectory, "放屁网音乐下载")
      await fm.createDirectory(dir, true)
      const clean = (v: string) =>
        v.replace(/[\\/:*?"<>|]/g, " ").trim()
      const file = path.join(dir,
        clean(song.name) + " - " + clean(song.artist || "未知歌手") + ".mp3")
      await fm.writeAsBytes(file, bytes)
      showStatus("已下载 " + song.name)
    } catch (error) {
      showStatus("下载失败：" + String(error).slice(0, 80))
    } finally {
      downloading.setValue("")
    }
  }

  const downloadsPage = <VStack spacing={0} background="#FFFFFF"
          frame={{ maxWidth: "infinity", maxHeight: "infinity" }}
          navigationTitle="已下载歌曲"
          navigationBarTitleDisplayMode="inline"
          onAppear={() => void loadDownloaded()}
          toolbar={{
            primaryAction: <Button buttonStyle="plain"
              action={() => Script.exit()}>
              <Image systemName="xmark" font="body" foregroundStyle="black" />
            </Button>,
          }}>
          <HStack spacing={8} padding={{ horizontal: 16, bottom: 10 }}>
            <HStack spacing={8} padding={{ horizontal: 14, vertical: 9 }}
              frame={{ maxWidth: "infinity" }} glassEffect>
            <Image systemName="magnifyingglass" font="subheadline"
              foregroundStyle="secondaryLabel" />
            <TextField title="搜索" value={dlKeyword.value}
              onChanged={(value: string) => dlKeyword.setValue(value)}
              prompt="搜索已下载歌曲" submitLabel="search"
              onSubmit={() => Keyboard.hide()} />
            </HStack>
          </HStack>
          <HStack spacing={10} padding={{ horizontal: 16, bottom: 8 }}>
            {selecting.value
              ? <>
                  <Button buttonStyle="plain" action={() => {
                    const all = downloaded.value
                      .filter(item => !dlKeyword.value.trim() ||
                        item.name.includes(dlKeyword.value.trim()))
                    selected.setValue(
                      selected.value.size === all.length
                        ? new Set() : new Set(all.map(item => item.path)))
                  }}>
                    <HStack spacing={8}>
                      <Image systemName={selected.value.size &&
                          selected.value.size === downloaded.value
                            .filter(item => !dlKeyword.value.trim() ||
                              item.name.includes(dlKeyword.value.trim())).length
                          ? "checkmark.circle.fill" : "circle"}
                        font="title3"
                        foregroundStyle={selected.value.size
                          ? "#FF2E4D" : "secondaryLabel"} />
                      <Text font="body" foregroundStyle="black">全选</Text>
                    </HStack>
                  </Button>
                  <Spacer />
                  <Button buttonStyle="plain" action={() => {
                    selecting.setValue(false)
                    selected.setValue(new Set())
                  }}>
                    <Text font="body" fontWeight="semibold"
                      foregroundStyle="#FF2E4D">完成</Text>
                  </Button>
                </>
              : <>
                  <Button buttonStyle="plain"
                    action={() => selecting.setValue(true)}>
                    <Image systemName="checklist" font="title3"
                      foregroundStyle="black" />
                  </Button>
                  <Spacer />
                </>}
          </HStack>
          <List listStyle="plain">
            {downloaded.value
              .filter(item => !dlKeyword.value.trim() ||
                item.name.includes(dlKeyword.value.trim()))
              .map((item, index) => {
                const base = item.name.replace(/\.mp3$/i, "")
                const parts = base.split(" - ")
                return <HStack key={item.path} spacing={10}
                  listRowSeparator="hidden"
                  padding={{ vertical: 2 }}
                  trailingSwipeActions={{
                    actions: [
                      <Button action={() => void exportFiles([item.path])}>
                        <Label title="保存"
                          systemImage="square.and.arrow.down" />
                      </Button>,
                      <Button action={() => void shareFiles([item.path])}>
                        <Label title="分享"
                          systemImage="square.and.arrow.up" />
                      </Button>,
                      <Button role="destructive"
                        action={() => void deleteFiles([item.path])}>
                        <Label title="删除" systemImage="trash" />
                      </Button>,
                    ],
                  }}>
                  {selecting.value
                    ? <Button buttonStyle="plain" action={() => {
                        const next = new Set(selected.value)
                        if (next.has(item.path)) next.delete(item.path)
                        else next.add(item.path)
                        selected.setValue(next)
                      }}>
                        <Image systemName={selected.value.has(item.path)
                            ? "checkmark.circle.fill" : "circle"}
                          font="title3"
                          foregroundStyle={selected.value.has(item.path)
                            ? "#FF2E4D" : "secondaryLabel"} />
                      </Button>
                    : playing.value?.id === "local:" + item.path && !paused.value
                      ? <EqualizerBars />
                      : <Text font="subheadline"
                          foregroundStyle="secondaryLabel"
                          frame={{ width: 26, alignment: "center" }}>
                          {String(index + 1)}
                        </Text>}
                  <Button buttonStyle="plain" action={() => {
                    if (selecting.value) {
                      const next = new Set(selected.value)
                      if (next.has(item.path)) next.delete(item.path)
                      else next.add(item.path)
                      selected.setValue(next)
                    } else {
                      playLocal(item)
                    }
                  }}>
                    <VStack alignment="leading" spacing={1}
                      frame={{ maxWidth: "infinity", alignment: "leading" }}>
                      <Text font="body" foregroundStyle="black" lineLimit={1}>
                        {parts[0] || base}
                      </Text>
                      {parts.length > 1
                        ? <Text font="caption"
                            foregroundStyle="secondaryLabel" lineLimit={1}>
                            {parts.slice(1).join(" - ")}
                          </Text>
                        : null}
                    </VStack>
                  </Button>
                </HStack>
              })}
          </List>
          {selected.value.size
            ? <HStack spacing={12}
                padding={{ horizontal: 16, vertical: 12 }}>
                <Text font="footnote" foregroundStyle="secondaryLabel">
                  {"已选 " + selected.value.size + " 首"}
                </Text>
                <Spacer />
                <Button buttonStyle="plain" action={() =>
                  void exportFiles([...selected.value])}>
                  <Text font="subheadline" fontWeight="semibold"
                    foregroundStyle="black"
                    padding={{ horizontal: 16, vertical: 8 }} glassEffect>
                    保存到文件
                  </Text>
                </Button>
                <Button buttonStyle="plain" action={() =>
                  void shareFiles([...selected.value])}>
                  <Text font="subheadline" fontWeight="semibold"
                    foregroundStyle="black"
                    padding={{ horizontal: 16, vertical: 8 }} glassEffect>
                    分享
                  </Text>
                </Button>
                <Button buttonStyle="plain" action={() =>
                  void deleteFiles([...selected.value])}>
                  <Text font="subheadline" fontWeight="semibold"
                    foregroundStyle="white"
                    padding={{ horizontal: 16, vertical: 8 }}
                    background="#FF2E4D"
                    clipShape={{ type: "rect", cornerRadius: 999,
                      style: "continuous" }}>
                    删除
                  </Text>
                </Button>
              </HStack>
            : null}
        </VStack>

  return <NavigationStack>
  <ZStack frame={{ maxWidth: "infinity", maxHeight: "infinity" }}
    background="#FFFFFF" navigationBarVisibility="hidden">
    <VStack spacing={0}
      frame={{ maxWidth: "infinity", maxHeight: "infinity" }}>
      <HStack spacing={8} padding={{ horizontal: 16, top: 14, bottom: 10 }}>
        <Text font="title2" fontWeight="bold" foregroundStyle="black"
          onTapGesture={() => Keyboard.hide()}>
          放屁网音乐下载
        </Text>
        <Text font="caption" foregroundStyle="secondaryLabel" lineLimit={2}
          frame={{ maxWidth: "infinity", alignment: "leading" }}>
          {status.value}
        </Text>
        <NavigationLink destination={downloadsPage}>
          <Image systemName="arrow.down.circle" font="title3"
            foregroundStyle="black" padding={8} glassEffect />
        </NavigationLink>
        <Button buttonStyle="plain" action={() => Script.exit()}>
          <Image systemName="xmark" font="title3" foregroundStyle="black"
            padding={8} glassEffect />
        </Button>
      </HStack>
      <HStack spacing={10} padding={{ horizontal: 16, bottom: 12 }}>
        <HStack spacing={8} padding={{ horizontal: 14, vertical: 9 }}
          frame={{ maxWidth: "infinity" }} glassEffect>
          <Image systemName="magnifyingglass" font="subheadline"
            foregroundStyle="secondaryLabel" />
          <TextField title="搜索" value={keyword.value}
            onChanged={(value: string) => keyword.setValue(value)}
            prompt="搜索歌曲或歌手" submitLabel="search"
            onSubmit={() => { Keyboard.hide(); void search() }} />
        </HStack>
        <Button buttonStyle="plain" action={() => { Keyboard.hide(); void search() }}>
          <Text font="subheadline" fontWeight="semibold" foregroundStyle="white"
            padding={{ horizontal: 18, vertical: 10 }} background="#FF2E4D"
            clipShape={{ type: "rect", cornerRadius: 999, style: "continuous" }}>
            搜索
          </Text>
        </Button>
      </HStack>
      <ScrollView scrollIndicator="hidden">
        <LazyVStack alignment="leading" spacing={0}
          padding={{ horizontal: 16, bottom: 120 }}
          frame={{ maxWidth: "infinity", alignment: "leading" }}>
          {loading.value
            ? <HStack spacing={8} padding={{ vertical: 20 }}>
                <ProgressView />
                <Text font="footnote" foregroundStyle="secondaryLabel">
                  正在搜索…
                </Text>
              </HStack>
            : songs.value.map((song, index) =>
              <VStack key={song.id} spacing={0}
                frame={{ maxWidth: "infinity", alignment: "leading" }}>
              <HStack spacing={10}
                padding={{ vertical: 7 }}
                frame={{ maxWidth: "infinity", alignment: "leading" }}>
                <Button buttonStyle="plain" action={() => void play(song)}>
                  <HStack spacing={10}
                    frame={{ maxWidth: "infinity", alignment: "leading" }}>
                    {playing.value?.id === song.id && !paused.value
                      ? <EqualizerBars />
                      : <Text font="subheadline" foregroundStyle="secondaryLabel"
                          frame={{ width: 26, alignment: "center" }}>
                          {String(index + 1)}
                        </Text>}
                    <VStack alignment="leading" spacing={1}
                      frame={{ maxWidth: "infinity", alignment: "leading" }}>
                      <Text font="body" foregroundStyle="black" lineLimit={1}>
                        {song.name}
                      </Text>
                      {song.artist
                        ? <Text font="caption"
                            foregroundStyle="secondaryLabel" lineLimit={1}>
                            {song.artist}
                          </Text>
                        : null}
                    </VStack>
                  </HStack>
                </Button>
                <Button buttonStyle="plain"
                  action={() => void download(song)}>
                  <HStack spacing={4}
                    padding={{ horizontal: 12, vertical: 6 }} glassEffect>
                    {downloading.value === song.id
                      ? <ProgressView />
                      : <Image systemName="arrow.down.circle"
                          font="subheadline" foregroundStyle="black" />}
                    <Text font="footnote" fontWeight="semibold"
                      foregroundStyle="black">
                      下载
                    </Text>
                  </HStack>
                </Button>
              </HStack>
              </VStack>)}
        </LazyVStack>
      </ScrollView>
    </VStack>
    <VStack frame={{ maxWidth: "infinity", maxHeight: "infinity",
        alignment: "bottom" }} padding={{ horizontal: 12, bottom: 6 }}
      ignoresSafeArea={{ regions: "keyboard", edges: "bottom" }}>
      <VStack spacing={4} padding={{ horizontal: 14, vertical: 10 }}
        glassEffect={{ glass: UIGlass.regular(),
          shape: { type: "rect", cornerRadius: 24 } }}>
        <HStack spacing={12}>
          {playing.value?.cover
            ? <Image imageUrl={playing.value.cover}
                frame={{ width: 44, height: 44 }}
                clipShape={{ type: "rect", cornerRadius: 8,
                  style: "continuous" }} />
            : <Image systemName="music.note" font="title3"
                foregroundStyle="secondaryLabel"
                frame={{ width: 44, height: 44 }} />}
          <VStack alignment="leading" spacing={2}
            frame={{ maxWidth: "infinity", alignment: "leading" }}>
            <Text font="subheadline" fontWeight="semibold"
              foregroundStyle="black" lineLimit={1}>
              {playing.value ? playing.value.name : "未在播放"}
            </Text>
            {playing.value
              ? <Text font="caption" foregroundStyle="secondaryLabel"
                  lineLimit={1}>{playing.value.artist}</Text>
              : null}
          </VStack>
          <Button buttonStyle="plain" action={() => {
            if (!player) return
            if (paused.value) { player.play(); paused.setValue(false) }
            else { player.pause(); paused.setValue(true) }
          }}>
            <Image systemName={paused.value
                ? "play.circle.fill" : "pause.circle.fill"}
              font="largeTitle" foregroundStyle="#FF2E4D" />
          </Button>
        </HStack>
        {playing.value
          ? <HStack spacing={8}>
          <Text font="caption" foregroundStyle="secondaryLabel">
            {fmt(position.value)}
          </Text>
          <Slider frame={{ maxWidth: "infinity" }} min={0} max={1}
            value={duration.value
              ? position.value / duration.value : 0}
            tint="#FF2E4D"
            onChanged={(value: number) => {
              if (player && duration.value) {
                player.currentTime = value * duration.value
                position.setValue(player.currentTime)
              }
            }} />
          <Text font="caption" foregroundStyle="secondaryLabel">
            {fmt(duration.value)}
          </Text>
        </HStack>
          : null}
      </VStack>
    </VStack>
    {controller
      ? <WebView controller={controller}
          frame={showWeb.value
            ? { maxWidth: "infinity", maxHeight: "infinity" }
            : { width: 1, height: 1 }}
          opacity={showWeb.value ? 1 : 0} />
      : null}
    {showWeb.value
      ? <VStack frame={{ maxWidth: "infinity", maxHeight: "infinity",
            alignment: "bottom" }} padding={{ bottom: 30 }}>
          <Button buttonStyle="plain" action={() => {
            showWeb.setValue(false)
            void controller?.evaluateJavaScript(
              "window.__bridge = (id, value) => {" +
              " window.webkit.messageHandlers.bridge" +
              ".postMessage({ id, value }); }; return true")
            showStatus("验证好了，再搜一次")
          }}>
            <Text font="body" fontWeight="semibold" foregroundStyle="white"
              padding={{ horizontal: 24, vertical: 12 }} background="#FF2E4D"
              clipShape={{ type: "rect", cornerRadius: 999,
                style: "continuous" }}>
              验证完成，返回
            </Text>
          </Button>
        </VStack>
      : null}
  </ZStack>
  </NavigationStack>
}

async function main() {
  try {
    await Navigation.present({
      element: <RootView />,
      modalPresentationStyle: "fullScreen",
    })
  } catch {
    try {
      await runtime.Dialog?.alert({
        title: "放屁网音乐下载", message: "打开失败，请重试",
        buttonLabel: "知道了",
      })
    } catch { /* ignore */ }
  }
  Script.exit()
}

void main()
