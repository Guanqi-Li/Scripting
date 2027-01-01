// ui/DetailView.tsx — UI 层：作品详情（头图/简介/收藏/续读）与完整目录（正序/倒序）。

import {
  Button,
  HStack,
  Image,
  List,
  NavigationLink,
  Picker,
  ProgressView,
  Section,
  Text,
  VStack,
  useEffect,
  useState,
} from "scripting"
import { translateFixed } from "../domain/format"
import type { Chapter, Comic } from "../domain/types"
import { loadDetail, loadFullChapters } from "../services/client"
import { Library } from "../services/library"
import { ReaderView } from "./ReaderView"

export function DetailView({ comic }: { comic: Comic }) {
  const [chapters, setChapters] = useState<Chapter[]>([])
  const [loading, setLoading] = useState(true)
  const [completing, setCompleting] = useState(false)
  const [error, setError] = useState("")
  const [status, setStatus] = useState("")
  const [description, setDescription] = useState("")
  const [meta, setMeta] = useState<string[]>([])
  const [tags, setTags] = useState<string[]>([])
  const [cover, setCover] = useState(comic.cover)
  const [favorite, setFavorite] = useState(() => Library.isFavorite(comic.id))
  const [readIds, setReadIds] = useState<string[]>(() => Library.readChapters(comic.id))
  const [order, setOrder] = useState("asc")
  const lastEntry = Library.lastEntry(comic.id)

  async function load() {
    setLoading(true)
    setError("")
    const cached = Library.cachedChapters(comic.id)
    if (cached.length > 0) {
      setChapters(cached)
      setStatus(`完整目录共 ${cached.length} 话（缓存，正在后台更新…）`)
    }
    try {
      const result = await loadDetail(comic)
      setDescription(result.info.description)
      setMeta(
        [
          result.info.author,
          result.info.platform ? translateFixed(result.info.platform) : "",
          result.info.categoryLabel ? translateFixed(result.info.categoryLabel) : "",
          result.info.schedule ? translateFixed(result.info.schedule) : "",
          result.info.status ? translateFixed(result.info.status) : "",
        ].filter(Boolean)
      )
      setTags(result.info.tags)
      if (result.info.cover) setCover(result.info.cover)
      if (cached.length === 0) {
        setChapters(result.chapters)
        setStatus(`已显示 ${result.chapters.length} 话，正在补全完整目录…`)
      }
      if (result.chapters.length === 0 && cached.length === 0) {
        setError("详情页没解析到章节链接。")
      }
    } catch (e) {
      if (cached.length === 0) {
        setError(e instanceof Error ? e.message : String(e))
      }
    } finally {
      setLoading(false)
    }

    setCompleting(true)
    try {
      const full = await loadFullChapters(comic.id, (count) => {
        setStatus(`正在补全完整目录…已获取 ${count} 条`)
      })
      if (full.length > 0) {
        setChapters(full)
        Library.cacheChapters(comic.id, full)
        setReadIds(Library.readChapters(comic.id))
        setStatus(`完整目录共 ${full.length} 话`)
      } else if (cached.length === 0) {
        setStatus("完整目录补全失败，先显示已解析到的章节")
      }
    } catch (e) {
      if (cached.length === 0) {
        setStatus(
          `完整目录补全失败（${e instanceof Error ? e.message : String(e)}），先显示已解析到的章节`
        )
      }
    } finally {
      setCompleting(false)
    }
  }

  useEffect(() => {
    load()
  }, [])

  const shown = order === "asc" ? chapters : [...chapters].reverse()
  const firstChapter = chapters[0]
  const latestChapter = chapters[chapters.length - 1]

  return (
    <List navigationTitle={comic.title} navigationBarTitleDisplayMode="inline">
      <Section>
        <HStack alignment="top" spacing={14}>
          {cover ? (
            <Image
              imageUrl={cover}
              resizable
              scaleToFill
              frame={{ width: 104, height: 140 }}
              clipShape={{ type: "rect", cornerRadius: 10 }}
              placeholder={<ProgressView progressViewStyle="circular" />}
            />
          ) : null}
          <VStack alignment="leading" spacing={8}>
            <Text font="headline">{comic.title}</Text>
            {comic.latest ? (
              <Text font="caption" foregroundStyle="secondaryLabel">
                {`最新 ${translateFixed(comic.latest)}`}
              </Text>
            ) : null}
            {meta.length > 0 ? (
              <Text font="caption" foregroundStyle="secondaryLabel">
                {meta.join(" · ")}
              </Text>
            ) : null}
            {chapters.length > 0 ? (
              <Text font="caption" foregroundStyle="secondaryLabel">
                {`共 ${chapters.length} 话 · 已读 ${readIds.length} 话`}
              </Text>
            ) : null}
            <Button
              buttonStyle={favorite ? "borderedProminent" : "bordered"}
              title={favorite ? "★ 已收藏" : "☆ 收藏"}
              action={() => setFavorite(Library.toggleFavorite(comic))}
            />
          </VStack>
        </HStack>
        {tags.length > 0 ? (
          <Text font="caption" foregroundStyle="secondaryLabel">
            {tags.map((tag) => `#${translateFixed(tag)}`).join("  ")}
          </Text>
        ) : null}
        {description ? <Text font="caption">{description}</Text> : null}
        <VStack alignment="leading" spacing={10}>
          {lastEntry ? (
            <NavigationLink
              destination={
                <ReaderView
                  comic={comic}
                  initialChapter={lastEntry.chapter}
                  initialPage={lastEntry.page ?? 0}
                />
              }
            >
              <Text fontWeight="semibold">{`▶ 继续阅读 ${translateFixed(lastEntry.chapter.title)}`}</Text>
            </NavigationLink>
          ) : firstChapter ? (
            <NavigationLink
              destination={<ReaderView comic={comic} initialChapter={firstChapter} />}
            >
              <Text fontWeight="semibold">▶ 开始阅读</Text>
            </NavigationLink>
          ) : null}
          {latestChapter && latestChapter !== firstChapter ? (
            <NavigationLink
              destination={<ReaderView comic={comic} initialChapter={latestChapter} />}
            >
              <Text>{`最新 ${translateFixed(latestChapter.title)}`}</Text>
            </NavigationLink>
          ) : null}
        </VStack>
        {status ? (
          <Text font="caption" foregroundStyle="secondaryLabel">
            {status}
          </Text>
        ) : null}
        {completing ? (
          <HStack spacing={12}>
            <ProgressView progressViewStyle="circular" />
            <Text font="caption">补全目录中，可以先点开已显示的章节看</Text>
          </HStack>
        ) : null}
      </Section>

      <Section title={`目录（共 ${chapters.length} 话）`}>
        <Picker
          title="顺序"
          pickerStyle="segmented"
          value={order}
          onChanged={setOrder}
        >
          <Text tag="asc">正序</Text>
          <Text tag="desc">倒序</Text>
        </Picker>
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
        {shown.map((chapter) => (
          <NavigationLink
            key={chapter.chapterId}
            destination={<ReaderView comic={comic} initialChapter={chapter} />}
          >
            <HStack spacing={8}>
              <Text>{translateFixed(chapter.title)}</Text>
              {readIds.includes(chapter.chapterId) ? (
                <Text font="caption" foregroundStyle="secondaryLabel">
                  ✓ 已读
                </Text>
              ) : null}
            </HStack>
          </NavigationLink>
        ))}
      </Section>
    </List>
  )
}
