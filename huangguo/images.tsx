import {
  Button, Image, ProgressView, Rectangle, Text, VStack, WebView, ZStack,
  useEffect, useMemo, useObservable, useRef,
} from "scripting"
import { decodeSiteImageAsync } from "./aes"
import { decryptorHtml } from "./decryptor"

type ThumbImage = { width: number; height: number }
const runtime = globalThis as {
  UIImage?: {
    fromData(data: unknown): ThumbImage | null
    fromFile?(path: string): ThumbImage | null
  }
  Data?: {
    fromUint8Array(bytes: Uint8Array): { toBase64String(): string }
    fromBase64String?(b64: string): { toUint8Array(): Uint8Array | null } | null
  }
  FileManager?: {
    documentsDirectory: string
    exists(path: string): Promise<boolean>
    existsSync?(path: string): boolean
    createDirectory(path: string, intermediate?: boolean): Promise<void>
    writeAsBytes(path: string, bytes: Uint8Array): Promise<void>
  }
}

// 封面是加密图片。最终方案和 18mh 一样：两个隐藏解码器在后台解，
// 页面只负责滑动和显示；眼前封面优先，同时下载的张数有限，
// 解好的封面存本地，滑回去或重开脚本不用重复解。
type LoadedImage = { path: string; image?: ThumbImage }
const imageCache = new Map<string, LoadedImage>()
const imageInflight = new Map<string, Promise<LoadedImage | null>>()
let imageActive = 0
const imageWaiters: { url: string; resolve: () => void }[] = []

function boostImage(url: string) {
  const index = imageWaiters.findIndex(waiter => waiter.url === url)
  if (index > 0) imageWaiters.unshift(imageWaiters.splice(index, 1)[0])
}

function cacheDir(): string | null {
  const docs = runtime.FileManager?.documentsDirectory
  return docs ? docs + "/huangguo-image-cache" : null
}

function cacheBase(url: string): string | null {
  const dir = cacheDir()
  if (!dir) return null
  let hash = 5381
  for (let i = 0; i < url.length; i++) {
    hash = ((hash << 5) + hash + url.charCodeAt(i)) >>> 0
  }
  return dir + "/" + hash.toString(16) + "-" + url.length
}

const IMAGE_EXTS = ["jpg", "png", "webp", "gif"]
const diskMiss = new Set<string>()

function sniffExt(bytes: Uint8Array): string {
  if (bytes[0] === 0x89 && bytes[1] === 0x50) return "png"
  if (bytes[0] === 0xff && bytes[1] === 0xd8) return "jpg"
  if (bytes[0] === 0x47 && bytes[1] === 0x49) return "gif"
  return "webp"
}

function cachedFilePath(url: string): string | null {
  if (diskMiss.has(url)) return null
  const base = cacheBase(url)
  if (!base || !runtime.FileManager?.existsSync) return null
  for (const ext of IMAGE_EXTS) {
    const path = base + "." + ext
    try {
      if (runtime.FileManager.existsSync(path)) return path
    } catch { /* ignore */ }
  }
  diskMiss.add(url)
  return null
}

let cacheDirReady: Promise<void> | null = null
function ensureCacheDir(): Promise<void> {
  if (!cacheDirReady) {
    cacheDirReady = (async () => {
      const dir = cacheDir()
      if (dir && runtime.FileManager && !(await runtime.FileManager.exists(dir))) {
        await runtime.FileManager.createDirectory(dir, true)
      }
    })().catch(() => {})
  }
  return cacheDirReady
}

type WebController = {
  addScriptMessageHandler(
    name: string, handler: (params: unknown) => unknown,
  ): Promise<void>
  loadHTML(html: string, baseURL?: string): Promise<boolean>
  evaluateJavaScript(js: string): Promise<unknown>
  dispose(): void
}

const decryptorReadySet = new Set<WebController>()
let decryptorRound = 0
let decryptSeq = 0
const decryptPending = new Map<string, (plain: Uint8Array | null) => void>()

function decryptViaWeb(url: string, bytes: Uint8Array): Promise<Uint8Array | null> {
  const pool = [...decryptorReadySet]
  if (!pool.length || !runtime.Data) return Promise.resolve(null)
  const decryptor = pool[decryptorRound++ % pool.length]
  const id = "d" + (++decryptSeq)
  return new Promise(resolve => {
    const timer = setTimeout(() => {
      decryptPending.delete(id)
      resolve(null)
    }, 8000)
    decryptPending.set(id, plain => {
      clearTimeout(timer)
      resolve(plain)
    })
    try {
      const b64 = runtime.Data!.fromUint8Array(bytes).toBase64String()
      void decryptor.evaluateJavaScript(
        "window.__decrypt(" + JSON.stringify(id) + ", " +
        JSON.stringify(url) + ", " + JSON.stringify(b64) + "); return true",
      ).catch(() => {
        decryptPending.delete(id)
        clearTimeout(timer)
        resolve(null)
      })
    } catch {
      decryptPending.delete(id)
      clearTimeout(timer)
      resolve(null)
    }
  })
}

export function DecryptorHost() {
  const controller = useMemo(() => {
    try {
      return new (globalThis as {
        WebViewController: new () => WebController
      }).WebViewController()
    } catch {
      return null
    }
  }, [])

  useEffect(() => {
    if (!controller) return
    void (async () => {
      await controller.addScriptMessageHandler("decryptor", (raw: unknown) => {
        const message = raw as { id?: string; data?: string; ready?: boolean }
        if (message.ready) {
          decryptorReadySet.add(controller)
          return true
        }
        if (message.id) {
          const resolve = decryptPending.get(message.id)
          decryptPending.delete(message.id)
          if (resolve) {
            let plain: Uint8Array | null = null
            if (message.data && runtime.Data?.fromBase64String) {
              try {
                plain = runtime.Data.fromBase64String(message.data)
                  ?.toUint8Array() ?? null
              } catch { plain = null }
            }
            resolve(plain)
          }
        }
        return true
      })
      await controller.loadHTML(decryptorHtml())
    })()
    return () => {
      decryptorReadySet.delete(controller)
      try { controller.dispose() } catch { /* ignore */ }
    }
  }, [])

  if (!controller) return null
  return <WebView controller={controller} opacity={0}
    frame={{ width: 1, height: 1 }} />
}

let fallbackActive = 0
const fallbackWaiters: (() => void)[] = []

async function decryptImage(url: string, bytes: Uint8Array): Promise<Uint8Array> {
  const viaWeb = await decryptViaWeb(url, bytes)
  if (viaWeb) return viaWeb
  // 隐藏解码器没响应时才退回页面解，并且一次只解一张，避免滑动卡死。
  if (fallbackActive >= 1) {
    await new Promise<void>(resolve => fallbackWaiters.push(resolve))
  }
  fallbackActive++
  try {
    return await decodeSiteImageAsync(url, bytes)
  } finally {
    fallbackActive--
    fallbackWaiters.shift()?.()
  }
}

async function loadImage(url: string): Promise<LoadedImage | null> {
  const cached = imageCache.get(url)
  if (cached) return cached
  const onDisk = cachedFilePath(url)
  if (onDisk) {
    const loaded: LoadedImage = { path: onDisk }
    try { loaded.image = runtime.UIImage?.fromFile?.(onDisk) ?? undefined } catch { /* ignore */ }
    imageCache.set(url, loaded)
    return loaded
  }
  const inflight = imageInflight.get(url)
  if (inflight) return inflight

  const task = (async () => {
    if (imageActive >= 6) {
      await new Promise<void>(resolve => imageWaiters.push({ url, resolve }))
    }
    imageActive++
    try {
      const response = await fetch(url, {
        headers: { Referer: "https://huangguoai.com/" },
      })
      if (!response.ok) return null
      const data = await (response as unknown as {
        data(): Promise<{ toUint8Array(): Uint8Array | null }>
      }).data()
      const bytes = data.toUint8Array()
      if (!bytes) return null
      const plain = await decryptImage(url, bytes)
      const base = cacheBase(url)
      if (!base || !runtime.FileManager) return null
      const path = base + "." + sniffExt(plain)
      await ensureCacheDir()
      await runtime.FileManager.writeAsBytes(path, plain)
      diskMiss.delete(url)
      const loaded: LoadedImage = { path }
      try {
        const plainData = runtime.Data?.fromUint8Array(plain)
        loaded.image = plainData
          ? runtime.UIImage?.fromData(plainData) ?? undefined
          : undefined
      } catch { /* filePath display still works */ }
      imageCache.set(url, loaded)
      return loaded
    } catch {
      return null
    } finally {
      imageActive--
      imageWaiters.shift()?.resolve()
      imageInflight.delete(url)
    }
  })()
  imageInflight.set(url, task)
  return task
}

export function ImagePlaceholder({ width, height, failed }: {
  width: number
  height: number
  failed?: boolean
}) {
  return <ZStack frame={{ width, height, alignment: "center" }}
    clipShape={{ type: "rect", cornerRadius: 10, style: "continuous" }}>
    <Rectangle fill="rgba(120,120,128,0.12)" frame={{ width, height }} />
    <VStack spacing={5} alignment="center">
      {failed
        ? <Image systemName="photo" foregroundStyle="secondaryLabel" font="title3" />
        : <ProgressView />}
      <Text font={10} foregroundStyle="secondaryLabel">
        {failed ? "加载失败，点按重试" : "加载中"}
      </Text>
    </VStack>
  </ZStack>
}

export function RemoteImage({ url, width, height, fit }: {
  url: string
  width: number
  height: number
  fit?: boolean
}) {
  const initial = useMemo(() => {
    const cached = imageCache.get(url)
    if (cached) return cached
    const path = cachedFilePath(url)
    if (!path) return null
    const loaded: LoadedImage = { path }
    try { loaded.image = runtime.UIImage?.fromFile?.(path) ?? undefined } catch { /* ignore */ }
    imageCache.set(url, loaded)
    return loaded
  }, [url])
  const image = useObservable<LoadedImage | null>(initial)
  const failed = useObservable(false)
  const started = useRef(false)
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null)

  function startLoad() {
    if (started.current || image.value || timer.current) return
    timer.current = setTimeout(() => {
      timer.current = null
      if (started.current) return
      started.current = true
      void loadImage(url).then(loaded => {
        if (loaded) image.setValue(loaded)
        else failed.setValue(true)
      })
    }, 200)
  }

  useEffect(() => {
    const fallback = setTimeout(() => startLoad(), 900)
    return () => clearTimeout(fallback)
  }, [])

  if (!url) return <ImagePlaceholder width={width} height={height} failed />
  if (!image.value && failed.value) {
    return <Button buttonStyle="plain" action={() => {
      failed.setValue(false)
      started.current = false
      startLoad()
    }}>
      <ImagePlaceholder width={width} height={height} failed />
    </Button>
  }
  if (!image.value) {
    return <ZStack frame={{ width, height }}
      onScrollVisibilityChange={{
        threshold: 0.1,
        onChanged: (visible: boolean) => {
          if (visible) {
            boostImage(url)
            startLoad()
          }
        },
      }}>
      <ImagePlaceholder width={width} height={height} />
    </ZStack>
  }
  return image.value.image
    ? <Image image={image.value.image} resizable
        scaleToFill={!fit} scaleToFit={!!fit}
        frame={{ width, height, alignment: "center" }}
        clipShape={{ type: "rect", cornerRadius: 10, style: "continuous" }} />
    : <Image key={image.value.path} filePath={image.value.path} resizable
        scaleToFill={!fit} scaleToFit={!!fit}
        frame={{ width, height, alignment: "center" }}
        clipShape={{ type: "rect", cornerRadius: 10, style: "continuous" }} />
}
