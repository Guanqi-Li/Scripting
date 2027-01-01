// ui/ReaderView.tsx — UI 层：章节长图阅读，只管展示与翻话。

import { Button, HStack, Image, LazyVStack, ProgressView, ScrollView, Text, VStack, useEffect, useState } from "scripting"
import type { Chapter, ChapterPage, Comic } from "../domain/types"
import { loadChapter } from "../services/client"
import { Library } from "../services/library"

export function ReaderView({ comic, initialChapter }: { comic: Comic; initialChapter: Chapter }) {
  const [chapter, setChapter] = useState(initialChapter)
  const [page, setPage] = useState<ChapterPage | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState("")

  async function load(target: Chapter) {
    setChapter(target)
    setPage(null)
    setLoading(true)
    setError("")
    try {
      const result = await loadChapter(target)
      if (result.images.length === 0) {
        setError(
          `没解析到正文图片（HTML ${result.htmlLength} 字符），图片可能是客户端加载的。`
        )
      }
      setPage(result)
      if (result.images.length > 0) {
        Library.recordHistory(comic, { ...target, title: result.title || target.title })
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e))
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    load(initialChapter)
  }, [])

  return (
    <ScrollView navigationTitle={page?.title || chapter.title || "阅读"}>
      <LazyVStack spacing={0} key={chapter.chapterId}>
        {loading ? (
          <VStack spacing={12} padding>
            <ProgressView progressViewStyle="circular" />
            <Text>加载章节中…</Text>
          </VStack>
        ) : null}

        {error ? (
          <VStack spacing={12} padding>
            <Text>{error}</Text>
            <Button title="重试" action={() => load(chapter)} />
          </VStack>
        ) : null}

        {page
          ? page.images.map((url, i) => (
              <Image
                key={`${chapter.chapterId}-${i}`}
                imageUrl={url}
                resizable
                scaleToFit
                placeholder={
                  <VStack padding>
                    <Text font="caption">{`第 ${i + 1} 页加载中…`}</Text>
                  </VStack>
                }
              />
            ))
          : null}

        {page ? (
          <VStack spacing={12} padding>
            <Text font="caption">{`共 ${page.images.length} 页`}</Text>
            <HStack spacing={24}>
              {page.prev ? (
                <Button title="上一话" action={() => load(page.prev!)} />
              ) : (
                <Text font="caption">没有上一话</Text>
              )}
              {page.next ? (
                <Button title="下一话" action={() => load(page.next!)} />
              ) : (
                <Text font="caption">没有下一话</Text>
              )}
            </HStack>
          </VStack>
        ) : null}
      </LazyVStack>
    </ScrollView>
  )
}
