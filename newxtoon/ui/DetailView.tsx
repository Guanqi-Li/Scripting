// ui/DetailView.tsx — UI 层：作品详情与目录，只管展示；数据来自 services。

import { Button, HStack, List, NavigationLink, ProgressView, Section, Text, useEffect, useState } from "scripting"
import type { Chapter, Comic } from "../domain/types"
import { loadDetail, loadFullChaptersViaWebView } from "../services/client"
import { Library } from "../services/library"
import { ComicRow } from "./ComicRow"
import { ReaderView } from "./ReaderView"

export function DetailView({ comic }: { comic: Comic }) {
  const [chapters, setChapters] = useState<Chapter[]>([])
  const [loading, setLoading] = useState(true)
  const [completing, setCompleting] = useState(false)
  const [error, setError] = useState("")
  const [diagnostic, setDiagnostic] = useState("")
  const [description, setDescription] = useState("")
  const [favorite, setFavorite] = useState(() => Library.isFavorite(comic.id))
  const [readIds, setReadIds] = useState<string[]>(() => Library.readChapters(comic.id))
  const lastChapter = Library.lastChapter(comic.id)

  async function load() {
    setLoading(true)
    setError("")
    const cached = Library.cachedChapters(comic.id)
    if (cached.length > 0) {
      setChapters(cached)
      setDiagnostic(`完整目录共 ${cached.length} 话 · 正序（缓存，正在后台更新…）`)
    }
    try {
      const result = await loadDetail(comic)
      setDescription(result.info.description)
      if (cached.length === 0) {
        setChapters(result.chapters)
        setDiagnostic(`已显示 ${result.chapters.length} 话，正在补全完整目录…`)
      }
      if (result.chapters.length === 0) {
        setError("详情页没解析到章节链接。")
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e))
    } finally {
      setLoading(false)
    }

    // 后台补全完整目录（正序），补到多少显示多少
    setCompleting(true)
    try {
      const full = await loadFullChaptersViaWebView(comic.id, (count) => {
        setDiagnostic(`正在补全完整目录…已获取 ${count} 条`)
      })
      if (full.length > 0) {
        setChapters(full)
        Library.cacheChapters(comic.id, full)
        setReadIds(Library.readChapters(comic.id))
        setDiagnostic(`完整目录共 ${full.length} 话 · 正序`)
      } else {
        setDiagnostic("完整目录补全失败，先显示已解析到的章节")
      }
    } catch (e) {
      setDiagnostic(
        `完整目录补全失败（${e instanceof Error ? e.message : String(e)}），先显示已解析到的章节`
      )
    } finally {
      setCompleting(false)
    }
  }

  useEffect(() => {
    load()
  }, [])

  return (
    <List navigationTitle={comic.title}>
      <Section>
        <ComicRow comic={comic} />
        {description ? <Text font="caption">{description}</Text> : null}
        <HStack spacing={24}>
          <Button
            title={favorite ? "★ 已收藏" : "☆ 收藏"}
            action={() => setFavorite(Library.toggleFavorite(comic))}
          />
          {lastChapter ? (
            <NavigationLink
              destination={<ReaderView comic={comic} initialChapter={lastChapter} />}
            >
              <Text>{`继续阅读 ${lastChapter.title}`}</Text>
            </NavigationLink>
          ) : null}
        </HStack>
        {diagnostic ? <Text font="caption">{diagnostic}</Text> : null}
        {completing ? (
          <HStack spacing={12}>
            <ProgressView progressViewStyle="circular" />
            <Text font="caption">补全目录中，可以先点开已显示的章节看</Text>
          </HStack>
        ) : null}
      </Section>

      <Section title={`章节（正序 · 共 ${chapters.length} 话）`}>
        {loading ? (
          <HStack spacing={12}>
            <ProgressView progressViewStyle="circular" />
            <Text>加载中…</Text>
          </HStack>
        ) : null}
        {error ? (
          <VStack alignment="leading" spacing={8}>
            <Text>{error}</Text>
            <Button title="重试" action={load} />
          </VStack>
        ) : null}
        {chapters.map((chapter) => (
          <NavigationLink
            key={chapter.chapterId}
            destination={<ReaderView comic={comic} initialChapter={chapter} />}
          >
            <HStack spacing={8}>
              <Text>{chapter.title}</Text>
              {readIds.includes(chapter.chapterId) ? (
                <Text font="caption">✓ 已读</Text>
              ) : null}
            </HStack>
          </NavigationLink>
        ))}
      </Section>
    </List>
  )
}
