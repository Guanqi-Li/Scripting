// ui/ReaderView.tsx — UI 层：连续长图阅读。
// 轻点切换控制栏；读到章末自动接下一章；后续图片预加载；按页记录进度，续读恢复页码。

import {
  Button,
  Divider,
  HStack,
  Image,
  LazyVStack,
  ProgressView,
  ScrollView,
  ScrollViewReader,
  Spacer,
  Text,
  VStack,
  ZStack,
  useEffect,
  useRef,
  useState,
} from "scripting"
import { translateFixed } from "../domain/format"
import type { Chapter, ChapterPage, Comic } from "../domain/types"
import { loadChapter, loadFullChapters, preloadImages } from "../services/client"
import { Library } from "../services/library"

type Segment = {
  chapter: Chapter
  page: ChapterPage
}

export function ReaderView({
  comic,
  initialChapter,
  initialPage = 0,
  onClose,
}: {
  comic: Comic
  initialChapter: Chapter
  initialPage?: number
  onClose?: () => void
}) {
  const [segments, setSegments] = useState<Segment[]>([])
  const [loading, setLoading] = useState(true)
  const [appending, setAppending] = useState(false)
  const [error, setError] = useState("")
  const [showControls, setShowControls] = useState(true)
  const [showCatalog, setShowCatalog] = useState(false)
  const [catalog, setCatalog] = useState<Chapter[]>([])
  const [catalogLoading, setCatalogLoading] = useState(false)
  const [current, setCurrent] = useState<{ chapter: Chapter; page: number; total: number }>({
    chapter: initialChapter,
    page: initialPage,
    total: 0,
  })
  const appendingRef = useRef(false)
  const resumedRef = useRef(false)

  async function loadSegment(chapter: Chapter): Promise<Segment> {
    const page = await loadChapter(chapter)
    if (page.images.length === 0) {
      throw new Error(`没解析到正文图片（HTML ${page.htmlLength} 字符）`)
    }
    preloadImages(page.images.slice(0, 3))
    return { chapter: { ...chapter, title: page.title || chapter.title }, page }
  }

  async function start(chapter: Chapter) {
    setSegments([])
    setLoading(true)
    setError("")
    resumedRef.current = false
    try {
      const segment = await loadSegment(chapter)
      setSegments([segment])
      setCurrent({ chapter: segment.chapter, page: 0, total: segment.page.images.length })
      Library.recordHistory(comic, segment.chapter, 0)
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e))
    } finally {
      setLoading(false)
    }
  }

  async function appendNext() {
    const last = segments[segments.length - 1]
    if (!last?.page.next || appendingRef.current) return
    appendingRef.current = true
    setAppending(true)
    try {
      const segment = await loadSegment(last.page.next)
      setSegments((prev) =>
        prev.some((item) => item.chapter.chapterId === segment.chapter.chapterId)
          ? prev
          : [...prev.slice(-1), segment]
      )
    } catch {
      // 接章失败不打断当前阅读，章末按钮可手动重试
    } finally {
      appendingRef.current = false
      setAppending(false)
    }
  }

  function onImageAppear(segment: Segment, index: number) {
    setCurrent({
      chapter: segment.chapter,
      page: index,
      total: segment.page.images.length,
    })
    Library.recordHistory(comic, segment.chapter, index)
    const isLastSegment =
      segments[segments.length - 1]?.chapter.chapterId === segment.chapter.chapterId
    if (isLastSegment && index >= segment.page.images.length - 3) {
      appendNext()
    } else if (index + 6 < segment.page.images.length) {
      preloadImages(segment.page.images.slice(index + 1, index + 6))
    }
  }

  function jumpTo(chapter: Chapter) {
    toggleCatalog(false)
    start(chapter)
  }

  function toggleCatalog(open: boolean) {
    // Animation/withAnimation 是 runtime 全局，不是 scripting 导入
    const runtime = globalThis as any
    if (runtime.withAnimation && runtime.Animation) {
      runtime.withAnimation(runtime.Animation.easeInOut(0.28), () =>
        setShowCatalog(open)
      )
    } else {
      setShowCatalog(open)
    }
    if (open && catalog.length === 0 && !catalogLoading) {
      setCatalogLoading(true)
      const cached = Library.cachedChapters(comic.id)
      if (cached.length > 0) setCatalog(cached)
      loadFullChapters(comic.id, () => {})
        .then((chapters) => {
          setCatalog(chapters)
          Library.cacheChapters(comic.id, chapters)
        })
        .catch(() => {})
        .finally(() => setCatalogLoading(false))
    }
  }

  useEffect(() => {
    start(initialChapter)
  }, [])

  const firstSegment = segments[0]
  const currentSegment =
    segments.find((item) => item.chapter.chapterId === current.chapter.chapterId) ??
    firstSegment
  const lastSegment = segments[segments.length - 1]

  return (
    <ZStack
      navigationBarVisibility="hidden"
      navigationBarBackButtonHidden={true}
      toolbarVisibility={{ visibility: "hidden", bars: ["tabBar", "bottomBar"] }}
      background="#ffffff"
      colorScheme="light"
      ignoresSafeArea={{ regions: "container", edges: "top" }}
    >
      <ScrollViewReader>
        {(proxy) => (
          <ScrollView
            background="#ffffff"
            scrollPosition={{
              value: null,
              anchor: "top",
              onChanged: (id: string | number | null) => {
                if (typeof id !== "string") return
                const split = id.lastIndexOf("-")
                const chapterId = id.slice(0, split)
                const index = Number(id.slice(split + 1))
                const segment = segments.find(
                  (item) => item.chapter.chapterId === chapterId
                )
                if (segment && Number.isFinite(index)) {
                  onImageAppear(segment, index)
                }
              },
            }}
          >
            <LazyVStack
              spacing={0}
              scrollTargetLayout
              onTapGesture={() => setShowControls((v) => !v)}
            >
              {loading ? (
                <VStack
                  spacing={12}
                  padding
                  frame={{ maxWidth: "infinity", minHeight: 600, alignment: "center" }}
                >
                  <ProgressView progressViewStyle="circular" />
                  <Text>加载章节中…</Text>
                </VStack>
              ) : null}
              {error ? (
                <VStack
                  spacing={12}
                  padding
                  frame={{ maxWidth: "infinity", minHeight: 600, alignment: "center" }}
                >
                  <Text>{error}</Text>
                  <Button title="重试" action={() => start(initialChapter)} />
                  <Button title="‹ 返回" action={() => onClose?.()} />
                </VStack>
              ) : null}

              {segments.map((segment) => (
                <VStack key={segment.chapter.chapterId} spacing={0}>
                  {segment.page.images.map((url, index) => (
                    <Image
                      key={`${segment.chapter.chapterId}-${index}`}
                      imageUrl={url}
                      resizable
                      scaleToFit
                      onAppear={() => {
                        onImageAppear(segment, index)
                        if (
                          !resumedRef.current &&
                          initialPage > 0 &&
                          segment.chapter.chapterId === initialChapter.chapterId
                        ) {
                          resumedRef.current = true
                          proxy.scrollTo(
                            `${initialChapter.chapterId}-${initialPage}`,
                            "top"
                          )
                        }
                      }}
                      placeholder={
                        <VStack padding>
                          <Text font="caption">{`第 ${index + 1} 页加载中…`}</Text>
                        </VStack>
                      }
                    />
                  ))}
                </VStack>
              ))}

              {lastSegment ? (
                <VStack spacing={12} padding>
                  {appending ? (
                    <HStack spacing={12}>
                      <ProgressView progressViewStyle="circular" />
                      <Text>正在接下一章…</Text>
                    </HStack>
                  ) : lastSegment.page.next ? (
                    <Button title="下一章" action={appendNext} />
                  ) : (
                    <Text font="caption" foregroundStyle="secondaryLabel">
                      已经是最新一章了
                    </Text>
                  )}
                </VStack>
              ) : null}
            </LazyVStack>
          </ScrollView>
        )}
      </ScrollViewReader>

      {showControls && firstSegment ? (
        <VStack spacing={0} padding={{ horizontal: 12, top: 64, bottom: 18 }}>
          <HStack spacing={6} padding={{ horizontal: 14, vertical: 15 }} glassEffect>
            <Button buttonStyle="plain" action={() => onClose?.()}>
              <Text font="subheadline" foregroundStyle="label">‹ 返回</Text>
            </Button>
            <Spacer />
            <Text font="subheadline" fontWeight="semibold" lineLimit={1}>
              {translateFixed(current.chapter.title)}
            </Text>
            <Spacer />
            <Text font="caption" foregroundStyle="secondaryLabel">
              {`第 ${current.page + 1}/${current.total || "?"} 页`}
            </Text>
          </HStack>
          <Spacer />
          <HStack spacing={6} padding={{ horizontal: 14, vertical: 15 }} glassEffect>
            {currentSegment?.page.prev ? (
              <Button
                buttonStyle="plain"
                action={() => start(currentSegment.page.prev!)}
              >
                <Text font="subheadline" foregroundStyle="label">上一章</Text>
              </Button>
            ) : (
              <Text font="subheadline" foregroundStyle="tertiaryLabel">上一章</Text>
            )}
            <Spacer />
            <Button buttonStyle="plain" action={() => toggleCatalog(true)}>
              <Text
                font="subheadline"
                foregroundStyle="label"
                padding={{ horizontal: 18, vertical: 8 }}
              >
                目录
              </Text>
            </Button>
            <Spacer />
            {currentSegment?.page.next ? (
              <Button
                buttonStyle="plain"
                action={() => start(currentSegment.page.next!)}
              >
                <Text font="subheadline" foregroundStyle="label">下一章</Text>
              </Button>
            ) : (
              <Text font="subheadline" foregroundStyle="tertiaryLabel">下一章</Text>
            )}
          </HStack>
        </VStack>
      ) : null}

      {showCatalog ? (
        <HStack
          spacing={0}
          alignment="top"
          frame={{ maxWidth: "infinity", maxHeight: "infinity", alignment: "topLeading" }}
          background="rgba(0,0,0,0.35)"
        >
          <VStack
            alignment="leading"
            spacing={0}
            frame={{ width: 300, maxHeight: "infinity", alignment: "topLeading" }}
            background="systemBackground"
            shadow={{ color: "rgba(0,0,0,0.25)", radius: 16, x: 4, y: 0 }}
          >
            <HStack
              padding={{ horizontal: 16, top: 64, bottom: 12 }}
              frame={{ maxWidth: "infinity" }}
            >
              <Text font="headline">目录</Text>
              <Spacer />
              <Button buttonStyle="plain" action={() => toggleCatalog(false)}>
                <Text font="subheadline" foregroundStyle="secondaryLabel">✕</Text>
              </Button>
            </HStack>
            <Divider />
            <ScrollView frame={{ maxWidth: "infinity", maxHeight: "infinity" }}>
              <LazyVStack alignment="leading" spacing={0}>
                {catalogLoading && catalog.length === 0 ? (
                  <HStack spacing={10} padding>
                    <ProgressView progressViewStyle="circular" />
                    <Text font="subheadline">加载目录中…</Text>
                  </HStack>
                ) : null}
                {[...catalog].reverse().map((chapter) => (
                  <Button
                    key={chapter.chapterId}
                    buttonStyle="plain"
                    action={() => jumpTo(chapter)}
                  >
                    <HStack
                      spacing={8}
                      padding={{ horizontal: 16, vertical: 13 }}
                      frame={{ maxWidth: "infinity", alignment: "leading" }}
                    >
                      <Text
                        font="subheadline"
                        fontWeight={
                          chapter.chapterId === current.chapter.chapterId
                            ? "bold"
                            : "regular"
                        }
                        foregroundStyle={
                          chapter.chapterId === current.chapter.chapterId
                            ? "systemBlue"
                            : "label"
                        }
                        lineLimit={1}
                      >
                        {translateFixed(chapter.title)}
                      </Text>
                      {chapter.chapterId === current.chapter.chapterId ? (
                        <Text font="caption" foregroundStyle="systemBlue">
                          当前
                        </Text>
                      ) : null}
                    </HStack>
                  </Button>
                ))}
              </LazyVStack>
            </ScrollView>
          </VStack>
          <VStack
            frame={{ maxWidth: "infinity", maxHeight: "infinity" }}
            onTapGesture={() => toggleCatalog(false)}
          >
            <Spacer />
          </VStack>
        </HStack>
      ) : null}
    </ZStack>
  )
}
