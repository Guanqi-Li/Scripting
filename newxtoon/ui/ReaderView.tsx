// ui/ReaderView.tsx — UI 层：连续长图阅读。
// 轻点切换控制栏；读到章末自动接下一章；后续图片预加载；按页记录进度，续读恢复页码。

import {
  Button,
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
import { loadChapter, preloadImages } from "../services/client"
import { Library } from "../services/library"

type Segment = {
  chapter: Chapter
  page: ChapterPage
}

export function ReaderView({
  comic,
  initialChapter,
  initialPage = 0,
}: {
  comic: Comic
  initialChapter: Chapter
  initialPage?: number
}) {
  const [segments, setSegments] = useState<Segment[]>([])
  const [loading, setLoading] = useState(true)
  const [appending, setAppending] = useState(false)
  const [error, setError] = useState("")
  const [showControls, setShowControls] = useState(false)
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
    preloadImages(page.images.slice(0, 8))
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
          : [...prev, segment]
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

  useEffect(() => {
    start(initialChapter)
  }, [])

  const firstSegment = segments[0]
  const lastSegment = segments[segments.length - 1]

  return (
    <ZStack
      navigationTitle={translateFixed(current.chapter.title) || "阅读"}
      navigationBarTitleDisplayMode="inline"
      toolbarVisibility={{ visibility: "hidden", bars: ["tabBar", "bottomBar"] }}
      background="#000000"
    >
      <ScrollViewReader>
        {(proxy) => (
          <ScrollView>
            <LazyVStack spacing={0} onTapGesture={() => setShowControls((v) => !v)}>
              {loading ? (
                <VStack spacing={12} padding>
                  <ProgressView progressViewStyle="circular" />
                  <Text>加载章节中…</Text>
                </VStack>
              ) : null}
              {error ? (
                <VStack spacing={12} padding>
                  <Text>{error}</Text>
                  <Button title="重试" action={() => start(initialChapter)} />
                </VStack>
              ) : null}

              {segments.map((segment) => (
                <VStack key={segment.chapter.chapterId} spacing={0}>
                  <VStack padding>
                    <Text font="headline">{translateFixed(segment.chapter.title)}</Text>
                  </VStack>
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
        <VStack>
          <Spacer />
          <HStack spacing={24} padding glassEffect>
            {firstSegment.page.prev ? (
              <Button
                title="上一章"
                action={() => start(firstSegment.page.prev!)}
              />
            ) : (
              <Text font="caption">没有上一章</Text>
            )}
            <Text font="caption">
              {`${translateFixed(current.chapter.title)} · ${current.page + 1}/${current.total || "?"}`}
            </Text>
            {lastSegment?.page.next ? (
              <Button title="下一章" action={appendNext} />
            ) : (
              <Text font="caption">没有下一章</Text>
            )}
          </HStack>
        </VStack>
      ) : null}
    </ZStack>
  )
}
