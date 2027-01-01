// ui/DetailView.tsx — UI 层：作品详情（头图/简介/收藏/续读）与完整目录（正序/倒序）。

import {
  Button,
  HStack,
  Image,
  LazyVStack,
  Navigation,
  NavigationLink,
  Picker,
  ProgressView,
  Rectangle,
  Script,
  ScrollView,
  Spacer,
  Text,
  VStack,
  ZStack,
  useEffect,
  useState,
} from "scripting"
import { translateFixed } from "../domain/format"
import type { Chapter, Comic } from "../domain/types"
import { loadDetail, loadFullChapters } from "../services/client"
import { Library } from "../services/library"
import { ROOT_TOP_INSET, TopGradient } from "./chrome"
import { ReaderView } from "./ReaderView"

export function DetailView({ comic }: { comic: Comic }) {
  const dismiss = Navigation.useDismiss()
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
  const [reading, setReading] = useState<{ chapter: Chapter; page: number } | null>(null)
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

  const divider = (
    <Rectangle
      frame={{ maxWidth: "infinity", height: 0.5 }}
      fill="separator"
    />
  )

  return (
    <ZStack
      alignment="topLeading"
      frame={{ maxWidth: "infinity", maxHeight: "infinity" }}
      ignoresSafeArea={{ regions: "container", edges: ["top", "bottom"] }}
      background="systemGroupedBackground"
      navigationBarVisibility="hidden"
      toolbarVisibility={{ visibility: "hidden", bars: ["tabBar", "bottomBar"] }}
    >
    <ScrollView
      navigationDestination={{
        isPresented: reading !== null,
        onChanged: (presented: boolean) => {
          if (!presented) setReading(null)
        },
        content: reading ? (
          <ReaderView
            key={reading.chapter.chapterId}
            comic={comic}
            initialChapter={reading.chapter}
            initialPage={reading.page}
            onClose={() => setReading(null)}
          />
        ) : (
          <VStack />
        ),
      }}
    >
      <VStack alignment="leading" spacing={16} padding={{ horizontal: 16, top: ROOT_TOP_INSET, bottom: 32 }}>
        <VStack
          alignment="leading"
          spacing={14}
          padding={16}
          frame={{ maxWidth: "infinity", alignment: "leading" }}
          background={{
            style: "secondarySystemGroupedBackground",
            shape: { type: "rect", cornerRadius: 18, style: "continuous" },
          }}
        >
          <HStack alignment="top" spacing={14}>
            {cover ? (
              <ZStack
                alignment="bottomTrailing"
                frame={{ width: 104, height: 140 }}
                onTapGesture={() => setFavorite(Library.toggleFavorite(comic))}
              >
                <Image
                  imageUrl={cover}
                  resizable
                  scaleToFill
                  frame={{ width: 104, height: 140 }}
                  clipShape={{ type: "rect", cornerRadius: 10 }}
                  placeholder={<ProgressView progressViewStyle="circular" />}
                />
                <Image
                  systemName={favorite ? "star.fill" : "star"}
                  font="title3"
                  foregroundStyle={favorite ? "systemYellow" : "white"}
                  shadow={{ color: "rgba(0,0,0,0.45)", radius: 3, x: 0, y: 1 }}
                  padding={{ trailing: 6, bottom: 6 }}
                />
              </ZStack>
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
              {lastEntry ? (
                <Button
                  buttonStyle="borderedProminent"
                  title={`▶ 继续阅读 ${translateFixed(lastEntry.chapter.title)}`}
                  action={() =>
                    setReading({ chapter: lastEntry.chapter, page: lastEntry.page ?? 0 })
                  }
                />
              ) : firstChapter ? (
                <Button
                  buttonStyle="borderedProminent"
                  title="▶ 开始阅读"
                  action={() => setReading({ chapter: firstChapter, page: 0 })}
                />
              ) : null}
            </VStack>
          </HStack>
          {tags.length > 0 ? (
            <Text font="caption" foregroundStyle="secondaryLabel">
              {tags.map((tag) => `#${translateFixed(tag)}`).join("  ")}
            </Text>
          ) : null}
          {description ? <Text font="caption">{description}</Text> : null}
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
        </VStack>

        <Text font="headline" foregroundStyle="secondaryLabel">
          {`目录（共 ${chapters.length} 话）`}
        </Text>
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
        <LazyVStack
          alignment="leading"
          spacing={0}
          padding={{ horizontal: 16 }}
          frame={{ maxWidth: "infinity", alignment: "leading" }}
          background={{
            style: "secondarySystemGroupedBackground",
            shape: { type: "rect", cornerRadius: 18, style: "continuous" },
          }}
        >
          {shown.map((chapter, index) => (
            <VStack key={chapter.chapterId} alignment="leading" spacing={0}>
              {index > 0 ? divider : null}
              <Button
                buttonStyle="plain"
                action={() => setReading({ chapter, page: 0 })}
              >
                <HStack spacing={8} padding={{ vertical: 13 }} frame={{ maxWidth: "infinity" }} contentShape="rect">
                  <Text foregroundStyle="label">{translateFixed(chapter.title)}</Text>
                  {readIds.includes(chapter.chapterId) ? (
                    <Text font="caption" foregroundStyle="secondaryLabel">
                      ✓ 已读
                    </Text>
                  ) : null}
                  <Spacer />
                  <Image systemName="chevron.right" font="caption" foregroundStyle="tertiaryLabel" />
                </HStack>
              </Button>
            </VStack>
          ))}
        </LazyVStack>
      </VStack>
    </ScrollView>
    <TopGradient height={148} grouped />
    <VStack
      spacing={0}
      frame={{ maxWidth: "infinity", height: 104 }}
      ignoresSafeArea={{ regions: "container", edges: "top" }}
    >
      <Spacer />
      <ZStack
        alignment="center"
        padding={{ horizontal: 16, bottom: 10 }}
        frame={{ maxWidth: "infinity", height: 44 }}
      >
        <HStack frame={{ maxWidth: "infinity" }}>
          <Button
            accessibilityLabel="返回"
            buttonStyle="plain"
            action={() => dismiss()}
          >
            <Image
              systemName="chevron.left"
              font="headline"
              frame={{ width: 38, height: 38 }}
              glassEffect
            />
          </Button>
          <Spacer />
          <Button
            accessibilityLabel="退出"
            buttonStyle="plain"
            action={() => Script.exit()}
          >
            <Image
              systemName="xmark"
              font="subheadline"
              frame={{ width: 38, height: 38 }}
              glassEffect
            />
          </Button>
        </HStack>
      </ZStack>
    </VStack>
    <Rectangle
      fill="rgba(0,0,0,0.001)"
      frame={{ width: 24, maxHeight: "infinity" }}
      ignoresSafeArea={{ regions: "container", edges: "top" }}
      onDragGesture={{
        minDistance: 12,
        coordinateSpace: "global",
        onEnded: (details: {
          translation: { width: number; height: number }
        }) => {
          if (
            details.translation.width > 70 &&
            Math.abs(details.translation.width) >
              Math.abs(details.translation.height) * 1.5
          ) {
            dismiss()
          }
        },
      }}
    />
    </ZStack>
  )
}
