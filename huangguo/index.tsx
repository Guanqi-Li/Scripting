import {
  Button, HStack, Image, LazyHStack, LazyVGrid, LazyVStack, Navigation,
  NavigationStack,
  ProgressView, Rectangle, Script, ScrollView, Spacer, Tab as NativeTab,
  TabView, Text, TextField, VStack, ZStack, useEffect, useObservable,
  useRef,
} from "scripting"
import {
  DetailData, HomeData, RankItem, TopicItem, VideoItem, fetchCardPage,
  fetchDetail, fetchHome, fetchRanks, fetchTopicDetail, fetchTopics,
} from "./client"
import { ACCENT, GOLD, PAGE_BACKGROUND, PAGE_PADDING, Pill } from "./design"
import { DecryptorHost, RemoteImage } from "./images"
import {
  pauseCachedPlayer, playInFullscreen, usePlayerSession,
} from "./player"

const runtime = globalThis as {
  Device?: { screen: { width: number; height: number } }
  Keyboard?: { hide(): void }
  Dialog?: {
    alert(options: {
      title: string; message: string; buttonLabel: string
    }): Promise<void>
  }
}

const screenWidth = () => runtime.Device?.screen.width ?? 390
const portraitWidth = () => {
  const screen = runtime.Device?.screen
  return screen ? Math.min(screen.width, screen.height) : 390
}
const cardWidth = () => Math.floor((portraitWidth() - PAGE_PADDING * 2 - 20) / 3)
const topicWidth = () => Math.floor((portraitWidth() - PAGE_PADDING * 2 - 10) / 2)
const Animation = (globalThis as { Animation?: unknown }).Animation as {
  spring: (options: { duration: number }) => unknown
} | undefined
const animate = (fn: () => void) => {
  const rt = globalThis as {
    withAnimation?: (fn: () => void) => void
  }
  if (rt.withAnimation) rt.withAnimation(fn)
  else fn()
}
const errorText = (error: unknown) =>
  error instanceof Error ? error.message : "加载失败，检查网络后重试"

function hideKeyboard() {
  try { runtime.Keyboard?.hide() } catch { /* ignore */ }
}

type Push =
  | { type: "detail"; item: VideoItem }
  | { type: "list"; title: string; path: string; panel?: string; tagPath?: boolean }
  | { type: "topic"; title: string; path: string }

type PushState = {
  value: Push | null
  setValue: (value: Push | null) => void
}

function destination(push: PushState) {
  return {
    isPresented: push.value != null,
    onChanged: (presented: boolean) => {
      if (!presented) {
        pauseCachedPlayer()
        push.setValue(null)
      }
    },
    content: push.value ? <PushContent push={push.value} /> : <Text>加载中…</Text>,
  }
}

function PushContent({ push }: { push: Push }) {
  if (push.type === "detail") {
    return <DetailPage key={push.item.id} initial={push.item} />
  }
  if (push.type === "topic") {
    return <TopicDetailPage key={push.path} title={push.title} path={push.path} />
  }
  return <GenericListPage
    key={push.path}
    title={push.title}
    path={push.path}
    panel={push.panel}
    tagPath={push.tagPath}
  />
}

function StateView({ loading, error, empty, onRetry }: {
  loading?: boolean
  error?: string
  empty?: string
  onRetry?: () => void
}) {
  return <VStack spacing={10} alignment="center"
    frame={{ maxWidth: "infinity", minHeight: 180, alignment: "center" }}
    padding={{ horizontal: 24, vertical: 24 }}>
    {loading
      ? <ProgressView />
      : <Image systemName={error ? "exclamationmark.triangle" : "rectangle.stack.badge.play"}
          font="largeTitle" foregroundStyle={error ? "systemRed" : "tertiaryLabel"} />}
    <Text font="headline" multilineTextAlignment="center">
      {loading ? "正在加载" : error ? "加载失败" : empty || "没有内容"}
    </Text>
    {error
      ? <Text font="footnote" foregroundStyle="secondaryLabel"
          multilineTextAlignment="center">{error}</Text>
      : null}
    {onRetry && !loading
      ? <Button title="重试" action={onRetry} buttonStyle="borderedProminent"
          tint={ACCENT} />
      : null}
  </VStack>
}

function Pressable({ action, children }: {
  action: () => void
  children: unknown
}) {
  const pressed = useObservable(false)
  return <Button buttonStyle="plain" action={() => {
    pressed.setValue(true)
    setTimeout(() => {
      pressed.setValue(false)
      action()
    }, 120)
  }}>
    <VStack spacing={0}
      background={pressed.value ? "rgba(120,120,128,0.18)" : "rgba(0,0,0,0)"}
      clipShape={{ type: "rect", cornerRadius: 10 }}
      scaleEffect={pressed.value ? 0.97 : 1}
      opacity={pressed.value ? 0.85 : 1}>
      {children as never}
    </VStack>
  </Button>
}

function VideoCard({ item, onOpen }: {
  item: VideoItem
  onOpen: (item: VideoItem) => void
}) {
  const width = cardWidth()
  const height = Math.round(width * 4 / 3)
  return <Pressable action={() => onOpen(item)}>
    <VStack alignment="leading" spacing={5} frame={{ width }}>
      <ZStack frame={{ width, height }}>
        <RemoteImage url={item.cover} width={width} height={height} />
        {item.score
          ? <Text font={10} fontWeight="bold" foregroundStyle={GOLD}
              padding={{ horizontal: 5, vertical: 2 }}
              background="rgba(0,0,0,0.6)" clipShape="capsule"
              frame={{ maxWidth: "infinity", maxHeight: "infinity",
                alignment: "topLeading" }}
              offset={{ x: 5, y: 5 }}>{item.score}</Text>
          : null}
        {item.episode
          ? <Text font={10} foregroundStyle="white"
              padding={{ horizontal: 5, vertical: 2 }}
              background="rgba(0,0,0,0.55)" clipShape="capsule"
              frame={{ maxWidth: "infinity", maxHeight: "infinity",
                alignment: "bottomLeading" }}
              offset={{ x: 5, y: -5 }}>{item.episode}</Text>
          : null}
      </ZStack>
      <Text font="caption" fontWeight="semibold" lineLimit={2}
        frame={{ width, minHeight: 32, alignment: "topLeading" }}
        multilineTextAlignment="leading">{item.title}</Text>
      {item.tags.length
        ? <Text font={10} foregroundStyle={ACCENT} lineLimit={1}
            frame={{ width, alignment: "leading" }}>
            {item.tags.slice(0, 3).join(" · ")}
          </Text>
        : null}
    </VStack>
  </Pressable>
}

function CardGrid({ items, onOpen }: {
  items: VideoItem[]
  onOpen: (item: VideoItem) => void
}) {
  const rows: VideoItem[][] = []
  for (let i = 0; i < items.length; i += 3) rows.push(items.slice(i, i + 3))
  return <LazyVStack alignment="leading" spacing={18}
    padding={{ horizontal: PAGE_PADDING }}>
    {rows.map((row, rowIndex) =>
      <HStack key={rowIndex} spacing={10} alignment="top">
        {row.map(item =>
          <VideoCard key={item.id} item={item} onOpen={onOpen} />)}
      </HStack>)}
  </LazyVStack>
}

function TopicCard({ item, onOpen }: {
  item: TopicItem
  onOpen: (item: TopicItem) => void
}) {
  const width = topicWidth()
  const height = Math.round(width * 0.6)
  return <Pressable action={() => onOpen(item)}>
    <VStack alignment="leading" spacing={5} frame={{ width }}>
      <RemoteImage url={item.cover} width={width} height={height} />
      <Text font="subheadline" fontWeight="semibold" lineLimit={2}
        frame={{ width, minHeight: 40, alignment: "topLeading" }}
        multilineTextAlignment="leading">{item.title}</Text>
      {item.meta
        ? <Text font="caption2" foregroundStyle={ACCENT} lineLimit={1}
            frame={{ width, alignment: "leading" }}>{item.meta}</Text>
        : null}
      {item.desc
        ? <Text font="caption2" foregroundStyle="secondaryLabel" lineLimit={2}
            frame={{ width, alignment: "leading" }}
            multilineTextAlignment="leading">{item.desc}</Text>
        : null}
    </VStack>
  </Pressable>
}

function TopicGrid({ items, onOpen }: {
  items: TopicItem[]
  onOpen: (item: TopicItem) => void
}) {
  const rows: TopicItem[][] = []
  for (let i = 0; i < items.length; i += 2) rows.push(items.slice(i, i + 2))
  return <LazyVStack alignment="leading" spacing={18}
    padding={{ horizontal: PAGE_PADDING }}>
    {rows.map((row, rowIndex) =>
      <HStack key={rowIndex} spacing={10} alignment="top">
        {row.map(item =>
          <TopicCard key={item.path} item={item} onOpen={onOpen} />)}
      </HStack>)}
  </LazyVStack>
}

function TabLabel({ title, active }: { title: string; active?: boolean }) {
  return <VStack spacing={5} alignment="center"
    padding={{ horizontal: 4, vertical: 6 }}>
    <Text font="subheadline" fontWeight={active ? "bold" : "regular"}
      foregroundStyle="white" lineLimit={1}>{title}</Text>
    <Rectangle fill="rgba(0,0,0,0)"
      frame={{ width: 24, height: 3 }} />
  </VStack>
}

const tabLabelWidth = (title: string) => title.length * 15 + 8
function tabIndicatorX(labels: string[], index: number, spacing: number,
  startX: number) {
  let x = startX
  for (let i = 0; i < index; i++) x += tabLabelWidth(labels[i]) + spacing
  return x + tabLabelWidth(labels[index]) / 2 - 12
}

function ChipsRow({ options, value, onPick, capsule }: {
  options: { value: string; label: string }[]
  value: string
  onPick: (value: string) => void
  capsule?: boolean
}) {
  const centered = !capsule && options.length <= 3
  const labels = options.map(option => option.label)
  const totalWidth = labels.reduce(
    (sum, label) => sum + tabLabelWidth(label), 0) + 26 * (labels.length - 1)
  const startX = centered
    ? (screenWidth() - totalWidth) / 2
    : PAGE_PADDING
  const activeIndex = Math.max(0,
    options.findIndex(option => option.value === value))
  return <ScrollView axes="horizontal" scrollIndicator="hidden"
    frame={{ height: capsule ? 38 : 44 }}>
    <ZStack alignment="topLeading">
      <LazyHStack spacing={capsule ? 8 : 26}
        padding={{ horizontal: PAGE_PADDING }}
        frame={centered
          ? { width: screenWidth(), alignment: "center" }
          : undefined}>
        {options.map(option =>
          <Button key={option.value} buttonStyle="plain"
            action={() => animate(() => onPick(option.value))}>
            {capsule
              ? <Pill title={option.label} active={value === option.value} />
              : <TabLabel title={option.label}
                  active={value === option.value} />}
          </Button>)}
      </LazyHStack>
      {capsule ? null
        : <Rectangle fill={ACCENT}
            frame={{ width: 24, height: 3 }}
            clipShape={{ type: "rect", cornerRadius: 2, style: "continuous" }}
            offset={{
              x: tabIndicatorX(labels, activeIndex, 26, startX),
              y: 33,
            }}
            animation={Animation ? {
              animation: Animation.spring({ duration: 0.35 }),
              value: activeIndex,
            } : undefined} />}
    </ZStack>
  </ScrollView>
}

function LoadMoreFooter({ loading, error, hasMore, onRetry, onVisible }: {
  loading: boolean
  error: string
  hasMore: boolean
  onRetry: () => void
  onVisible: () => void
}) {
  if (error) {
    return <Button buttonStyle="plain" action={onRetry}>
      <Text font="footnote" foregroundStyle="systemRed" padding={14}
        frame={{ maxWidth: "infinity", alignment: "center" }}>
        加载失败，点按重试
      </Text>
    </Button>
  }
  if (!hasMore) {
    return <Text font="footnote" foregroundStyle="secondaryLabel" padding={14}
      frame={{ maxWidth: "infinity", alignment: "center" }}>已经到底了</Text>
  }
  return <HStack spacing={8} padding={14}
    frame={{ maxWidth: "infinity", alignment: "center" }}
    onScrollVisibilityChange={{
      threshold: 0.1,
      onChanged: (visible: boolean) => { if (visible) onVisible() },
    }}>
    <ProgressView />
    <Text font="footnote" foregroundStyle="secondaryLabel">
      {loading ? "正在加载更多…" : "加载更多"}
    </Text>
  </HStack>
}

function PagedCards({ active, resetKey, header, fetchPage, onOpen, emptyText, topInset }: {
  active: boolean
  resetKey: string
  header?: unknown
  topInset?: number
  fetchPage: (page: number) => Promise<{ items: VideoItem[]; hasMore: boolean }>
  onOpen: (item: VideoItem) => void
  emptyText?: string
}) {
  const items = useObservable<VideoItem[]>([])
  const page = useObservable(0)
  const hasMore = useObservable(false)
  const loading = useObservable(false)
  const loadingMore = useObservable(false)
  const error = useObservable("")
  const moreError = useObservable("")
  const startedKey = useRef("")
  const generation = useRef(0)

  async function loadFirst() {
    const gen = ++generation.current
    loading.setValue(true)
    error.setValue("")
    moreError.setValue("")
    try {
      const result = await fetchPage(1)
      if (gen !== generation.current) return
      items.setValue(result.items)
      page.setValue(1)
      hasMore.setValue(result.hasMore)
    } catch (caught) {
      if (gen === generation.current) error.setValue(errorText(caught))
    } finally {
      if (gen === generation.current) loading.setValue(false)
    }
  }

  async function loadMore() {
    if (!hasMore.value || loading.value || loadingMore.value || moreError.value) return
    const gen = generation.current
    const nextPage = page.value + 1
    loadingMore.setValue(true)
    try {
      const result = await fetchPage(nextPage)
      if (gen !== generation.current) return
      const seen = new Set(items.value.map(item => item.id))
      items.setValue([
        ...items.value,
        ...result.items.filter(item => !seen.has(item.id)),
      ])
      page.setValue(nextPage)
      hasMore.setValue(result.hasMore && result.items.length > 0)
    } catch (caught) {
      if (gen === generation.current) moreError.setValue(errorText(caught))
    } finally {
      if (gen === generation.current) loadingMore.setValue(false)
    }
  }

  useEffect(() => {
    if (active && startedKey.current !== resetKey) {
      startedKey.current = resetKey
      void loadFirst()
    }
  }, [active, resetKey])

  return <ScrollView
    refreshable={() => {
      startedKey.current = resetKey
      return loadFirst()
    }}>
    <LazyVStack alignment="leading" spacing={14}
      padding={{ top: topInset ?? 10, bottom: 36 }}
      frame={{ maxWidth: "infinity", alignment: "leading" }}>
      {header as never}
      {loading.value && !items.value.length
        ? <StateView loading />
        : error.value && !items.value.length
          ? <StateView error={error.value} onRetry={() => void loadFirst()} />
          : !items.value.length && startedKey.current === resetKey
            ? <StateView empty={emptyText || "暂时没有内容"} />
            : <>
                <CardGrid items={items.value} onOpen={onOpen} />
                <LoadMoreFooter
                  loading={loadingMore.value}
                  error={moreError.value}
                  hasMore={hasMore.value}
                  onRetry={() => {
                    moreError.setValue("")
                    void loadMore()
                  }}
                  onVisible={() => void loadMore()}
                />
              </>}
    </LazyVStack>
  </ScrollView>
}

type ListOption = {
  value: string
  label: string
  pathForPage: (page: number) => string
  panel?: string
}

function pagePath(base: string, page: number): string {
  return page > 1 ? base + page + "/" : base
}

function OptionListPage({ active, options, onOpen, topInset }: {
  active: boolean
  options: ListOption[]
  onOpen: (item: VideoItem) => void
  topInset?: number
}) {
  const selected = useObservable(options[0]?.value || "")
  const option = options.find(item => item.value === selected.value) || options[0]
  const header = options.length > 1
    ? <ChipsRow
        options={options.map(item => ({ value: item.value, label: item.label }))}
        value={selected.value}
        onPick={value => selected.setValue(value)}
      />
    : null
  return <PagedCards
    active={active}
    topInset={topInset}
    resetKey={option.value}
    header={header}
    fetchPage={page => fetchCardPage(option.pathForPage(page), page, option.panel)}
    onOpen={onOpen}
  />
}

function GenericListPage({ title, path, panel, tagPath }: {
  title: string
  path: string
  panel?: string
  tagPath?: boolean
}) {
  const push = useObservable<Push | null>(null)
  return <VStack spacing={0}
    frame={{ maxWidth: "infinity", maxHeight: "infinity" }}
    background={PAGE_BACKGROUND}
    tabBarVisibility="hidden"
    navigationTitle={title}
    navigationBarTitleDisplayMode="inline"
    navigationDestination={destination(push)}>
    <PagedCards
      active
      resetKey={path}
      fetchPage={page => fetchCardPage(
        tagPath
          ? (page > 1 ? path + "page/" + page + "/" : path)
          : pagePath(path, page),
        page,
        panel,
      )}
      onOpen={item => push.setValue({ type: "detail", item })}
    />
  </VStack>
}

function TopicDetailPage({ title, path }: { title: string; path: string }) {
  const push = useObservable<Push | null>(null)
  const data = useObservable<{ title: string; items: VideoItem[] } | null>(null)
  const loading = useObservable(true)
  const error = useObservable("")

  async function load() {
    loading.setValue(true)
    error.setValue("")
    try {
      data.setValue(await fetchTopicDetail(path))
    } catch (caught) {
      error.setValue(errorText(caught))
    } finally {
      loading.setValue(false)
    }
  }

  useEffect(() => { void load() }, [])

  return <VStack spacing={0}
    frame={{ maxWidth: "infinity", maxHeight: "infinity" }}
    background={PAGE_BACKGROUND}
    tabBarVisibility="hidden"
    navigationTitle={data.value?.title || title}
    navigationBarTitleDisplayMode="inline"
    navigationDestination={destination(push)}>
    <ScrollView refreshable={() => load()}>
      <LazyVStack alignment="leading" spacing={14}
        padding={{ top: 12, bottom: 36 }}
        frame={{ maxWidth: "infinity", alignment: "leading" }}>
        {loading.value && !data.value
          ? <StateView loading />
          : error.value && !data.value
            ? <StateView error={error.value} onRetry={() => void load()} />
            : data.value?.items.length
              ? <CardGrid items={data.value.items}
                  onOpen={item => push.setValue({ type: "detail", item })} />
              : <StateView empty="这个专题暂时没有内容" />}
      </LazyVStack>
    </ScrollView>
  </VStack>
}

function TopicsPage({ active, onOpenTopic }: {
  active: boolean
  onOpenTopic: (item: TopicItem) => void
}) {
  const items = useObservable<TopicItem[]>([])
  const page = useObservable(0)
  const hasMore = useObservable(false)
  const loading = useObservable(false)
  const loadingMore = useObservable(false)
  const error = useObservable("")
  const moreError = useObservable("")
  const started = useRef(false)
  const generation = useRef(0)

  async function loadFirst() {
    const gen = ++generation.current
    loading.setValue(true)
    error.setValue("")
    moreError.setValue("")
    try {
      const result = await fetchTopics(1)
      if (gen !== generation.current) return
      items.setValue(result.items)
      page.setValue(1)
      hasMore.setValue(result.hasMore)
    } catch (caught) {
      if (gen === generation.current) error.setValue(errorText(caught))
    } finally {
      if (gen === generation.current) loading.setValue(false)
    }
  }

  async function loadMore() {
    if (!hasMore.value || loading.value || loadingMore.value || moreError.value) return
    const gen = generation.current
    const nextPage = page.value + 1
    loadingMore.setValue(true)
    try {
      const result = await fetchTopics(nextPage)
      if (gen !== generation.current) return
      const seen = new Set(items.value.map(item => item.path))
      items.setValue([
        ...items.value,
        ...result.items.filter(item => !seen.has(item.path)),
      ])
      page.setValue(nextPage)
      hasMore.setValue(result.hasMore && result.items.length > 0)
    } catch (caught) {
      if (gen === generation.current) moreError.setValue(errorText(caught))
    } finally {
      if (gen === generation.current) loadingMore.setValue(false)
    }
  }

  useEffect(() => {
    if (active && !started.current) {
      started.current = true
      void loadFirst()
    }
  }, [active])

  return <ScrollView refreshable={() => loadFirst()}>
    <LazyVStack alignment="leading" spacing={14}
      padding={{ top: 10, bottom: 36 }}
      frame={{ maxWidth: "infinity", alignment: "leading" }}>
      {loading.value && !items.value.length
        ? <StateView loading />
        : error.value && !items.value.length
          ? <StateView error={error.value} onRetry={() => void loadFirst()} />
          : !items.value.length && started.current
            ? <StateView empty="暂时没有专题" />
            : <>
                <TopicGrid items={items.value} onOpen={onOpenTopic} />
                <LoadMoreFooter
                  loading={loadingMore.value}
                  error={moreError.value}
                  hasMore={hasMore.value}
                  onRetry={() => {
                    moreError.setValue("")
                    void loadMore()
                  }}
                  onVisible={() => void loadMore()}
                />
              </>}
    </LazyVStack>
  </ScrollView>
}

function RankRow({ item, onOpen }: {
  item: RankItem
  onOpen: (item: VideoItem) => void
}) {
  const meta = [item.episode, item.score, item.views ? "热度 " + item.views : ""]
    .filter(Boolean).join(" · ")
  return <Pressable action={() => onOpen(item)}>
    <HStack spacing={12} alignment="center"
      padding={{ horizontal: PAGE_PADDING, vertical: 8 }}
      frame={{ maxWidth: "infinity", alignment: "leading" }}>
      <Text font="title3" fontWeight="bold"
        foregroundStyle={item.rank <= 3 ? ACCENT : "secondaryLabel"}
        frame={{ width: 34, alignment: "center" }}>{String(item.rank)}</Text>
      <RemoteImage url={item.cover} width={66} height={88} />
      <VStack alignment="leading" spacing={5}
        frame={{ maxWidth: "infinity", alignment: "leading" }}>
        <Text font="subheadline" fontWeight="semibold" lineLimit={2}
          multilineTextAlignment="leading">{item.title}</Text>
        {meta
          ? <Text font="caption2" foregroundStyle="secondaryLabel" lineLimit={1}>
              {meta}
            </Text>
          : null}
        {item.tags.length
          ? <Text font="caption2" foregroundStyle={ACCENT} lineLimit={1}>
              {item.tags.slice(0, 4).join(" · ")}
            </Text>
          : null}
      </VStack>
    </HStack>
  </Pressable>
}

function RankPage({ active, withOptions, onOpen }: {
  active: boolean
  withOptions?: boolean
  onOpen: (item: VideoItem) => void
}) {
  const options = [
    { value: "hot", label: "热播榜" },
    { value: "recommend", label: "推荐榜" },
    { value: "potential", label: "飙升榜" },
  ]
  const selected = useObservable("hot")
  const items = useObservable<RankItem[]>([])
  const loading = useObservable(false)
  const error = useObservable("")
  const startedKey = useRef("")
  const generation = useRef(0)

  async function load(kind: string) {
    const gen = ++generation.current
    loading.setValue(true)
    error.setValue("")
    try {
      const result = await fetchRanks(kind)
      if (gen === generation.current) items.setValue(result)
    } catch (caught) {
      if (gen === generation.current) error.setValue(errorText(caught))
    } finally {
      if (gen === generation.current) loading.setValue(false)
    }
  }

  useEffect(() => {
    if (active && startedKey.current !== selected.value) {
      startedKey.current = selected.value
      void load(selected.value)
    }
  }, [active, selected.value])

  return <ScrollView refreshable={() => load(selected.value)}>
    <LazyVStack alignment="leading" spacing={8}
      padding={{ top: withOptions ? 58 : 10, bottom: 36 }}
      frame={{ maxWidth: "infinity", alignment: "leading" }}>
      {withOptions
        ? <ChipsRow options={options} value={selected.value}
            onPick={value => selected.setValue(value)} />
        : null}
      {loading.value && !items.value.length
        ? <StateView loading />
        : error.value && !items.value.length
          ? <StateView error={error.value}
              onRetry={() => void load(selected.value)} />
          : !items.value.length && startedKey.current === selected.value
            ? <StateView empty="暂时没有排行" />
            : items.value.map(item =>
                <RankRow key={item.id} item={item} onOpen={onOpen} />)}
    </LazyVStack>
  </ScrollView>
}

function HomeSection({ title, items, onMore, onOpen }: {
  title: string
  items: VideoItem[]
  onMore: () => void
  onOpen: (item: VideoItem) => void
}) {
  if (!items.length) return null
  return <VStack alignment="leading" spacing={12}
    frame={{ maxWidth: "infinity", alignment: "leading" }}>
    <HStack spacing={8} padding={{ horizontal: PAGE_PADDING }}
      frame={{ maxWidth: "infinity", alignment: "leading" }}>
      <Text font="title3" fontWeight="bold">{title}</Text>
      <Spacer />
      <Button buttonStyle="plain" action={onMore}>
        <HStack spacing={2} padding={{ horizontal: 10, vertical: 5 }}
          background="tertiarySystemFill" clipShape="capsule">
          <Text font="caption" foregroundStyle="secondaryLabel">更多</Text>
          <Image systemName="chevron.right" font="caption2"
            foregroundStyle="secondaryLabel" />
        </HStack>
      </Button>
    </HStack>
    <CardGrid items={items} onOpen={onOpen} />
  </VStack>
}

function HomeSections({ active, onSelectTop, onOpen, onPush }: {
  active: boolean
  onSelectTop: (index: number) => void
  onOpen: (item: VideoItem) => void
  onPush: (push: Push) => void
}) {
  const data = useObservable<HomeData | null>(null)
  const loading = useObservable(false)
  const error = useObservable("")
  const started = useRef(false)

  async function load() {
    loading.setValue(true)
    error.setValue("")
    try {
      data.setValue(await fetchHome())
    } catch (caught) {
      error.setValue(errorText(caught))
    } finally {
      loading.setValue(false)
    }
  }

  useEffect(() => {
    if (active && !started.current) {
      started.current = true
      void load()
    }
  }, [active])

  return <ScrollView refreshable={() => load()}>
    <LazyVStack alignment="leading" spacing={24}
      padding={{ top: 12, bottom: 36 }}
      frame={{ maxWidth: "infinity", alignment: "leading" }}>
      {loading.value && !data.value
        ? <StateView loading />
        : error.value && !data.value
          ? <StateView error={error.value} onRetry={() => void load()} />
          : data.value
            ? <>
                {data.value.tags.length
                  ? <VStack alignment="leading" spacing={10}
                      frame={{ maxWidth: "infinity", alignment: "leading" }}>
                      <Text font="title3" fontWeight="bold"
                        padding={{ horizontal: PAGE_PADDING }}>热门标签</Text>
                      <ScrollView axes="horizontal" scrollIndicator="hidden"
                        frame={{ height: 38 }}>
                        <LazyHStack spacing={8}
                          padding={{ horizontal: PAGE_PADDING }}>
                          {data.value.tags.map(tag =>
                            <Button key={tag.path} buttonStyle="plain"
                              action={() => onPush({
                                type: "list",
                                title: tag.name,
                                path: tag.path,
                                tagPath: true,
                              })}>
                              <Pill title={tag.name} />
                            </Button>)}
                        </LazyHStack>
                      </ScrollView>
                    </VStack>
                  : null}
                <HomeSection title="黄果原创" items={data.value.original}
                  onMore={() => onSelectTop(1)} onOpen={onOpen} />
                <HomeSection title="精选推荐" items={data.value.recommend}
                  onMore={() => onSelectTop(2)} onOpen={onOpen} />
                <HomeSection title="最近上新" items={data.value.newest}
                  onMore={() => onSelectTop(3)} onOpen={onOpen} />
                <HomeSection title="热播短剧" items={data.value.hot}
                  onMore={() => onSelectTop(4)} onOpen={onOpen} />
                {data.value.topics.length
                  ? <VStack alignment="leading" spacing={12}
                      frame={{ maxWidth: "infinity", alignment: "leading" }}>
                      <HStack spacing={8}
                        padding={{ horizontal: PAGE_PADDING }}
                        frame={{ maxWidth: "infinity", alignment: "leading" }}>
                        <Text font="title3" fontWeight="bold">专题推荐</Text>
                        <Spacer />
                        <Button buttonStyle="plain"
                          action={() => onSelectTop(5)}>
                          <HStack spacing={2}
                            padding={{ horizontal: 10, vertical: 5 }}
                            background="tertiarySystemFill" clipShape="capsule">
                            <Text font="caption"
                              foregroundStyle="secondaryLabel">更多</Text>
                            <Image systemName="chevron.right" font="caption2"
                              foregroundStyle="secondaryLabel" />
                          </HStack>
                        </Button>
                      </HStack>
                      <TopicGrid items={data.value.topics}
                        onOpen={item => onPush({
                          type: "topic", title: item.title, path: item.path,
                        })} />
                    </VStack>
                  : null}
              </>
            : <StateView empty="暂时没有内容" />}
    </LazyVStack>
  </ScrollView>
}

const TOP_TABS = ["首页", "黄果原创", "精选推荐", "最近上新", "热播短剧", "专题推荐"]

function HomeTab({ active, onOpen, onPush }: {
  active: boolean
  onOpen: (item: VideoItem) => void
  onPush: (push: Push) => void
}) {
  const selected = useObservable(0)
  const visibleId = useObservable<string | null>("top-0")
  const barId = useObservable<string | null>("bar-0")
  const width = screenWidth()

  function select(index: number) {
    animate(() => selected.setValue(index))
    visibleId.setValue("top-" + index)
    barId.setValue("bar-" + index)
  }

  function track(id: string | number | null) {
    if (typeof id !== "string") return
    const match = /^top-(\d+)$/.exec(id)
    if (!match) return
    const index = Math.min(Math.max(Number(match[1]), 0), TOP_TABS.length - 1)
    selected.setValue(index)
    barId.setValue("bar-" + index)
  }

  const originalOptions: ListOption[] = [
    {
      value: "all", label: "全部原创",
      pathForPage: page => pagePath("/original/", page),
    },
    {
      value: "manju", label: "原创漫剧",
      pathForPage: page => pagePath("/original/manju/", page),
    },
    {
      value: "duanju", label: "原创短剧",
      pathForPage: page => pagePath("/original/duanju/", page),
    },
  ]

  return <VStack spacing={0}
    frame={{ maxWidth: "infinity", maxHeight: "infinity" }}
    background={PAGE_BACKGROUND}
    padding={{ top: 52 }}>
    <ScrollView axes="horizontal" scrollIndicator="hidden"
      frame={{ height: 52 }}
      scrollPosition={{
        value: barId.value,
        onChanged: (id: string | number | null) => {
          barId.setValue(typeof id === "string" ? id : null)
        },
        anchor: "center",
      }}>
      <ZStack alignment="topLeading">
        <LazyHStack spacing={20} scrollTargetLayout
          padding={{ horizontal: PAGE_PADDING, vertical: 4 }}>
          {TOP_TABS.map((title, index) =>
            <Button key={"bar-" + index} buttonStyle="plain"
              action={() => select(index)}>
              <TabLabel title={title} active={selected.value === index} />
            </Button>)}
        </LazyHStack>
        <Rectangle fill={ACCENT}
          frame={{ width: 24, height: 3 }}
          clipShape={{ type: "rect", cornerRadius: 2, style: "continuous" }}
          offset={{
            x: tabIndicatorX(TOP_TABS, selected.value, 20, PAGE_PADDING),
            y: 37,
          }}
          animation={Animation ? {
            animation: Animation.spring({ duration: 0.35 }),
            value: selected.value,
          } : undefined} />
      </ZStack>
    </ScrollView>
    <ScrollView axes="horizontal" scrollIndicator="hidden"
      scrollTargetBehavior="paging"
      scrollPosition={{
        value: visibleId.value,
        onChanged: (id: string | number | null) => {
          visibleId.setValue(typeof id === "string" ? id : null)
          track(id)
        },
        anchor: "leading",
      }}
      onScrollTargetVisibilityChange={{
        idType: "string",
        threshold: 0.5,
        onChanged: (ids: string[] | number[]) => {
          if (ids.length) track(ids[0])
        },
      }}
      frame={{ maxWidth: "infinity", maxHeight: "infinity" }}>
      <LazyHStack spacing={0} scrollTargetLayout
        frame={{ maxHeight: "infinity" }}>
        <VStack key="top-0" spacing={0}
          frame={{ width, maxHeight: "infinity" }}>
          <HomeSections active={active && selected.value === 0}
            onSelectTop={select} onOpen={onOpen} onPush={onPush} />
        </VStack>
        <VStack key="top-1" spacing={0}
          frame={{ width, maxHeight: "infinity" }}>
          <OptionListPage active={active && selected.value === 1}
            options={originalOptions} onOpen={onOpen} />
        </VStack>
        <VStack key="top-2" spacing={0}
          frame={{ width, maxHeight: "infinity" }}>
          <OptionListPage active={active && selected.value === 2}
            options={[{
              value: "recommend", label: "精选推荐",
              pathForPage: page => pagePath("/recommend/", page),
            }]}
            onOpen={onOpen} />
        </VStack>
        <VStack key="top-3" spacing={0}
          frame={{ width, maxHeight: "infinity" }}>
          <OptionListPage active={active && selected.value === 3}
            options={[{
              value: "newest", label: "最近上新",
              pathForPage: page => pagePath("/newest/", page),
            }]}
            onOpen={onOpen} />
        </VStack>
        <VStack key="top-4" spacing={0}
          frame={{ width, maxHeight: "infinity" }}>
          <RankPage active={active && selected.value === 4} onOpen={onOpen} />
        </VStack>
        <VStack key="top-5" spacing={0}
          frame={{ width, maxHeight: "infinity" }}>
          <TopicsPage active={active && selected.value === 5}
            onOpenTopic={item => onPush({
              type: "topic", title: item.title, path: item.path,
            })} />
        </VStack>
      </LazyHStack>
    </ScrollView>
  </VStack>
}

function ChannelTab({ active, base, onOpen }: {
  active: boolean
  base: string
  onOpen: (item: VideoItem) => void
}) {
  const options: ListOption[] = [
    {
      value: "latest", label: "最近更新", panel: "latest",
      pathForPage: page => pagePath(base + "/", page),
    },
    {
      value: "hot", label: "当前热播", panel: "hot",
      pathForPage: page => pagePath(base + "/hot/", page),
    },
    {
      value: "random", label: "精选推荐", panel: "random",
      pathForPage: page => pagePath(base + "/random/", page),
    },
  ]
  return <OptionListPage active={active} options={options} onOpen={onOpen} topInset={58} />
}

function SearchTab({ active, onOpen }: {
  active: boolean
  onOpen: (item: VideoItem) => void
}) {
  const query = useObservable("")
  const submitted = useObservable("")
  const sort = useObservable("")
  const hotTags = useObservable<string[]>([])
  useEffect(() => {
    if (!active || hotTags.value.length) return
    fetchHome().then(home =>
      hotTags.setValue(home.tags.map(tag => tag.name))).catch(() => {})
  }, [active])
  const header = <VStack alignment="leading" spacing={10}
    padding={{ horizontal: PAGE_PADDING }}
    frame={{ maxWidth: "infinity", alignment: "leading" }}>
    <HStack spacing={8} padding={{ horizontal: 14, vertical: 4 }}
      frame={{ maxWidth: "infinity" }}
      background="#1E1E26" clipShape="capsule">
      <Image systemName="magnifyingglass" font="subheadline"
        foregroundStyle="secondaryLabel" />
      <TextField
        title="搜索"
        value={query.value}
        onChanged={(value: string) => query.setValue(value)}
        prompt="搜索短剧名称"
        submitLabel="search"
        onSubmit={() => {
          hideKeyboard()
          submitted.setValue(query.value.trim())
        }}
      />
      {query.value
        ? <Button buttonStyle="plain" action={() => {
            query.setValue("")
            submitted.setValue("")
          }}>
            <Image systemName="xmark.circle.fill" font="subheadline"
              foregroundStyle="secondaryLabel" />
          </Button>
        : null}
    </HStack>
    {submitted.value
      ? <ChipsRow capsule
          options={[
            { value: "", label: "综合" },
            { value: "new", label: "最新" },
            { value: "hot", label: "最热" },
          ]}
          value={sort.value}
          onPick={value => sort.setValue(value)}
        />
      : null}
  </VStack>

  if (!submitted.value) {
    return <ScrollView>
      <LazyVStack alignment="leading" spacing={14}
        padding={{ top: 58, bottom: 36 }}
        frame={{ maxWidth: "infinity", alignment: "leading" }}>
        {header}
        {hotTags.value.length
          ? <VStack alignment="leading" spacing={12}
              padding={{ horizontal: PAGE_PADDING }}
              frame={{ maxWidth: "infinity", alignment: "leading" }}>
              <Text font="headline" foregroundStyle="white">热门搜索</Text>
              <LazyVGrid columns={[
                { size: { type: "flexible" }, spacing: 10 },
                { size: { type: "flexible" }, spacing: 10 },
                { size: { type: "flexible" }, spacing: 10 },
                { size: { type: "flexible" }, spacing: 10 },
              ]} spacing={10}>
                {hotTags.value.slice(0, 16).map(name =>
                  <Button key={name} buttonStyle="plain" action={() => {
                    query.setValue(name)
                    submitted.setValue(name)
                  }}>
                    <Text font="subheadline" foregroundStyle="#D8D8E0"
                      lineLimit={1}
                      padding={{ horizontal: 8, vertical: 9 }}
                      frame={{ maxWidth: "infinity", alignment: "center" }}
                      background="#1E1E26"
                      clipShape={{ type: "rect", cornerRadius: 9,
                        style: "continuous" }}
                      contentShape="rect">{name}</Text>
                  </Button>)}
              </LazyVGrid>
            </VStack>
          : <StateView empty="输入关键词开始搜索" />}
      </LazyVStack>
    </ScrollView>
  }

  const keyword = submitted.value
  const sortValue = sort.value
  return <PagedCards
    active={active}
    topInset={58}
    resetKey={keyword + "|" + sortValue}
    header={header}
    emptyText="未找到相关结果，换个关键词再试一次"
    fetchPage={page => fetchCardPage(
      "/search/video/" + encodeURIComponent(keyword) + "/" +
        (page > 1 ? page + "/" : "") +
        (sortValue ? "?sort=" + sortValue : ""),
      page,
    )}
    onOpen={onOpen}
  />
}

function MetaText({ label, value }: { label: string; value?: string }) {
  if (!value) return null
  return <HStack spacing={6} alignment="top"
    frame={{ maxWidth: "infinity", alignment: "leading" }}>
    <Text font="caption" foregroundStyle="secondaryLabel"
      frame={{ width: 58, alignment: "leading" }}>{label}</Text>
    <Text font="caption" frame={{ maxWidth: "infinity", alignment: "leading" }}
      multilineTextAlignment="leading">{value}</Text>
  </HStack>
}

function DetailPage({ initial }: { initial: VideoItem }) {
  const dismiss = Navigation.useDismiss()
  const push = useObservable<Push | null>(null)
  const data = useObservable<DetailData | null>(null)
  const loading = useObservable(true)
  const error = useObservable("")
  const session = usePlayerSession()
  const selectedEpisode = useObservable(
    session.videoId.startsWith(initial.id + ":")
      ? session.videoId
      : initial.id + ":1",
  )
  const lastPlayed = useObservable<string | null>(null)
  const playError = useObservable("")
  const resolving = useObservable<string | null>(null)
  const introExpanded = useObservable(false)

  session.workId = initial.id
  session.title = data.value?.title || initial.title
  session.episodes = (data.value?.episodes || [{ no: 1, locked: false }])
    .map(episode => ({
      id: initial.id + ":" + episode.no,
      no: episode.no,
      locked: episode.locked,
    }))
  session.onEpisodeChange = id => selectedEpisode.setValue(id)

  async function load() {
    loading.setValue(true)
    error.setValue("")
    try {
      data.setValue(await fetchDetail(initial.id))
    } catch (caught) {
      error.setValue(errorText(caught))
    } finally {
      loading.setValue(false)
    }
  }

  useEffect(() => { void load() }, [])

  async function play(id: string, episode: { no: number; locked: boolean }) {
    if (resolving.value) return
    if (episode.locked) {
      playError.setValue("第" + episode.no + "集已锁定")
      return
    }
    playError.setValue("")
    selectedEpisode.setValue(id)
    resolving.setValue(id)
    let ok = false
    try {
      ok = await playInFullscreen(session, id)
    } catch (caught) {
      session.error = caught instanceof Error ? caught.message : "视频加载失败"
    }
    resolving.setValue(null)
    if (ok) {
      lastPlayed.setValue(id)
    } else {
      const message = session.error || "视频加载失败，请重试"
      playError.setValue(message)
      try {
        await runtime.Dialog?.alert({
          title: "视频加载失败", message, buttonLabel: "知道了",
        })
      } catch { /* ignore */ }
    }
  }
  const detail = data.value
  const episodes = detail?.episodes || [{ no: 1, locked: false }]

  return <VStack spacing={0}
    frame={{ maxWidth: "infinity", maxHeight: "infinity" }}
    background={PAGE_BACKGROUND}
    tabBarVisibility="hidden"
    navigationTitle=""
    navigationBarTitleDisplayMode="inline"
    navigationDestination={destination(push)}
    toolbar={{
      primaryAction: <Button buttonStyle="plain"
        action={() => Script.exit()}>
        <Text font="subheadline" fontWeight="semibold"
          foregroundStyle="white"
          padding={{ horizontal: 14, vertical: 7 }}
          background="#23232B"
          clipShape={{ type: "rect", cornerRadius: 999, style: "continuous" }}>
          退出
        </Text>
      </Button>,
    }}>
    <ScrollView scrollIndicator="hidden">
      <VStack alignment="leading" spacing={20}
        padding={{ bottom: 40 }}
        frame={{ maxWidth: "infinity", alignment: "leading" }}>
          <VStack alignment="leading" spacing={16}
            padding={{ horizontal: 16, top: 14 }}
            frame={{
              maxWidth: "infinity", maxHeight: "infinity",
              alignment: "topLeading",
            }}>
            <HStack spacing={16} alignment="top"
              frame={{ maxWidth: "infinity", alignment: "topLeading" }}>
              <ZStack shadow={{ color: "rgba(0,0,0,0.65)", radius: 14, x: 0, y: 8 }}>
                <RemoteImage url={detail?.cover || initial.cover}
                  width={132} height={184} />
              </ZStack>
              <VStack alignment="leading" spacing={7}
                frame={{ maxWidth: "infinity", alignment: "topLeading" }}>
                <Text font="title2" fontWeight="bold" lineLimit={2}
                  foregroundStyle="white"
                  frame={{ maxWidth: "infinity", alignment: "leading" }}
                  multilineTextAlignment="leading">
                  {detail?.title || initial.title}
                </Text>
                {(detail?.score || initial.score)
                  ? <HStack spacing={6}>
                      <Text font="title3" fontWeight="bold"
                        foregroundStyle={GOLD}>
                        {(detail?.score || initial.score) + "分"}
                      </Text>
                      <Text font="caption" foregroundStyle={GOLD}>
                        ★★★★★
                      </Text>
                    </HStack>
                  : null}
                {(detail?.views || initial.views)
                  ? <Text font="footnote" foregroundStyle="secondaryLabel">
                      {(detail?.views || initial.views) + "人在看"}
                    </Text>
                  : null}
                {detail?.category
                  ? <Text font="footnote" foregroundStyle="#D8D8E0">
                      {detail.category}
                    </Text>
                  : null}
                <Text font="footnote" foregroundStyle="secondaryLabel">
                  {detail
                    ? "共" + detail.episodes.length + "集" +
                      (detail.status ? " · " + detail.status : "") +
                      (detail.date ? " · " + detail.date : "")
                    : initial.episode || ""}
                </Text>
                {detail?.intro
                  ? <ZStack alignment="bottomTrailing"
                      frame={{ maxWidth: "infinity", alignment: "leading" }}>
                      <Text font="footnote" foregroundStyle="secondaryLabel"
                        lineLimit={introExpanded.value ? undefined : 3}
                        frame={{ maxWidth: "infinity", alignment: "leading" }}
                        multilineTextAlignment="leading">
                        {introExpanded.value || detail.intro.length <= 60
                          ? detail.intro
                          : detail.intro.slice(0, 50) + "…"}
                      </Text>
                      {detail.intro.length > 60
                        ? <Button buttonStyle="plain" action={() =>
                            animate(() =>
                              introExpanded.setValue(!introExpanded.value))}>
                            <HStack spacing={2}
                              padding={{ leading: 6, trailing: 2, vertical: 1 }}>
                              <Text font="footnote" fontWeight="semibold"
                                foregroundStyle="white"
                                shadow={{ color: "rgba(0,0,0,0.9)", radius: 4 }}>
                                {introExpanded.value ? "收起" : "展开"}
                              </Text>
                              <Image
                                systemName={introExpanded.value
                                  ? "chevron.up" : "chevron.down"}
                                font="caption2" fontWeight="bold"
                                foregroundStyle="white" />
                            </HStack>
                          </Button>
                        : null}
                    </ZStack>
                  : null}
              </VStack>
            </HStack>
            {detail?.tags.length
              ? <ScrollView axes="horizontal" scrollIndicator="hidden"
                  frame={{ height: 38 }}>
                  <LazyHStack spacing={8}>
                    {detail.tags.map(tag =>
                      <Button key={tag.path} buttonStyle="plain"
                        action={() => push.setValue({
                          type: "list", title: tag.name, path: tag.path,
                          tagPath: true,
                        })}>
                        <Pill title={tag.name} />
                      </Button>)}
                  </LazyHStack>
                </ScrollView>
              : null}
            {(() => {
              const selected = episodes.find(
                episode => initial.id + ":" + episode.no === selectedEpisode.value,
              ) || episodes[0]
              return <Pressable
                action={() => void play(selectedEpisode.value, selected)}>
                <HStack spacing={8} alignment="center"
                  frame={{ width: screenWidth() - 32, height: 52, alignment: "center" }}
                  background={ACCENT}
                  clipShape={{ type: "rect", cornerRadius: 12, style: "continuous" }}
                  contentShape="rect"
                  opacity={resolving.value ? 0.6 : 1}>
                  <Image systemName="play.fill" font="headline"
                    foregroundStyle="white" />
                  <Text font="headline" fontWeight="bold"
                    foregroundStyle="white">
                    {resolving.value
                      ? "正在加载视频…"
                      : (lastPlayed.value === selectedEpisode.value
                        ? "继续播放第" : "播放第") + selected.no + "集"}
                  </Text>
                </HStack>
              </Pressable>
            })()}
            {playError.value
              ? <Text font="footnote" foregroundStyle="systemRed">
                  {playError.value}
                </Text>
              : null}
            {loading.value && !detail
              ? <HStack spacing={8}>
                  <ProgressView />
                  <Text font="footnote" foregroundStyle="secondaryLabel">
                    正在加载详情…
                  </Text>
                </HStack>
              : error.value && !detail
                ? <Button buttonStyle="plain" action={() => void load()}>
                    <Text font="footnote" foregroundStyle="systemRed">
                      详情加载失败，点按重试
                    </Text>
                  </Button>
                : null}
          </VStack>

        <VStack alignment="leading" spacing={12}
          padding={{ horizontal: 16 }}
          frame={{ maxWidth: "infinity", alignment: "leading" }}>
          <HStack spacing={8}
            frame={{ maxWidth: "infinity", alignment: "leading" }}>
            <Text font="headline" foregroundStyle="white">选集</Text>
            <Spacer />
            <Text font="footnote" foregroundStyle="secondaryLabel">
              {"全" + episodes.length + "集"}
            </Text>
          </HStack>
          <LazyVGrid
            columns={[
              { size: { type: "flexible" }, spacing: 10 },
              { size: { type: "flexible" }, spacing: 10 },
              { size: { type: "flexible" }, spacing: 10 },
              { size: { type: "flexible" }, spacing: 10 },
            ]}
            spacing={10}>
            {episodes.map(episode => {
              const id = initial.id + ":" + episode.no
              const activeEpisode = selectedEpisode.value === id
              return <Pressable key={id}
                action={() => void play(id, episode)}>
                <HStack spacing={4} alignment="center"
                  frame={{ width: Math.floor((screenWidth() - 32 - 30) / 4),
                    height: 48, alignment: "center" }}
                  background={activeEpisode ? ACCENT : "#1A1A21"}
                  clipShape={{ type: "rect", cornerRadius: 10, style: "continuous" }}
                  opacity={episode.locked ? 0.5 : 1}>
                  <Text font="headline" fontWeight="semibold" lineLimit={1}
                    foregroundStyle={activeEpisode ? "white" : "#E8E8EE"}>
                    {resolving.value === id ? "加载中…" : String(episode.no)}
                  </Text>
                  {episode.locked
                    ? <Image systemName="lock.fill" font="caption2"
                        foregroundStyle="secondaryLabel" />
                    : null}
                </HStack>
              </Pressable>
            })}
          </LazyVGrid>
        </VStack>

        {detail?.topics.length
          ? <VStack alignment="leading" spacing={10}
              padding={{ horizontal: 16 }}
              frame={{ maxWidth: "infinity", alignment: "leading" }}>
              <Text font="headline" foregroundStyle="white">推荐专题</Text>
              <ScrollView axes="horizontal" scrollIndicator="hidden"
                frame={{ height: 38 }}>
                <LazyHStack spacing={8}>
                  {detail.topics.map(topic =>
                    <Button key={topic.path} buttonStyle="plain"
                      action={() => push.setValue({
                        type: "topic", title: topic.name, path: topic.path,
                      })}>
                      <Pill title={topic.name} />
                    </Button>)}
                </LazyHStack>
              </ScrollView>
            </VStack>
          : null}

        {detail?.related.length
          ? <VStack alignment="leading" spacing={12}
              frame={{ maxWidth: "infinity", alignment: "leading" }}>
              <Text font="headline" padding={{ horizontal: PAGE_PADDING }}>
                猜你喜欢
              </Text>
              <CardGrid items={detail.related}
                onOpen={item => push.setValue({ type: "detail", item })} />
            </VStack>
          : null}
      </VStack>
    </ScrollView>
  </VStack>
}

const BOTTOM_TABS = [
  { title: "首页", icon: "house.fill" },
  { title: "AI短剧", icon: "play.tv.fill" },
  { title: "AI漫剧", icon: "photo.stack.fill" },
  { title: "排行榜", icon: "chart.bar.fill" },
  { title: "搜索", icon: "magnifyingglass" },
]

function TabShell({ index, active }: { index: number; active: boolean }) {
  const dismiss = Navigation.useDismiss()
  const push = useObservable<Push | null>(null)
  const onOpen = (item: VideoItem) => push.setValue({ type: "detail", item })
  const onPush = (next: Push) => push.setValue(next)

  return <NavigationStack preferredColorScheme="dark">
    <ZStack alignment="topLeading"
      frame={{ maxWidth: "infinity", maxHeight: "infinity" }}
      background={PAGE_BACKGROUND}
      navigationBarVisibility="hidden"
      navigationDestination={destination(push)}>
      {index === 0
        ? <HomeTab active={active} onOpen={onOpen} onPush={onPush} />
        : index === 1
          ? <ChannelTab active={active} base="/ai-duanju" onOpen={onOpen} />
          : index === 2
            ? <ChannelTab active={active} base="/ai-manju" onOpen={onOpen} />
            : index === 3
              ? <RankPage active={active} withOptions onOpen={onOpen} />
              : <SearchTab active={active} onOpen={onOpen} />}
      <VStack spacing={0}
        frame={{ maxWidth: "infinity", alignment: "topLeading" }}>
      <HStack spacing={8}
        padding={{ leading: 16, trailing: 16, top: 4, bottom: 8 }}
        frame={{ maxWidth: "infinity", alignment: "leading" }}
        background={{
          gradient: [
            { color: "rgba(0,0,0,0.92)", location: 0 },
            { color: "rgba(0,0,0,0.65)", location: 1 },
          ],
          startPoint: { x: 0.5, y: 0 },
          endPoint: { x: 0.5, y: 1 },
        }}>
        <Image
          imageUrl="https://huangguoai.com/static/web/images/logo-huangguo.png?v=20261226001"
          resizable frame={{ width: 92, height: 34 }} />
        <Spacer />
        <Button buttonStyle="plain"
          action={() => dismiss()}
          accessibilityLabel="退出">
          <Text font="subheadline" fontWeight="semibold"
            foregroundStyle="white"
            padding={{ horizontal: 16, vertical: 7 }}
            background="#23232B" clipShape="capsule"
            contentShape="capsule">退出</Text>
        </Button>
      </HStack>
      <Rectangle frame={{ maxWidth: "infinity", height: 30 }}
        fill={{
          gradient: [
            { color: "rgba(0,0,0,0.55)", location: 0 },
            { color: "rgba(0,0,0,0)", location: 1 },
          ],
          startPoint: { x: 0.5, y: 0 },
          endPoint: { x: 0.5, y: 1 },
        }} />
      </VStack>
    </ZStack>
  </NavigationStack>
}

function RootView() {
  const selection = useObservable<number>(0)
  return <ZStack frame={{ maxWidth: "infinity", maxHeight: "infinity" }}
    preferredColorScheme="dark">
    <DecryptorHost />
    <DecryptorHost />
    <TabView selection={selection} tint={ACCENT}>
      {BOTTOM_TABS.map((tab, index) =>
        <NativeTab key={tab.title} title={tab.title}
          systemImage={tab.icon} value={index}
          role={index === 4 ? "search" : undefined}>
          <TabShell index={index} active={selection.value === index} />
        </NativeTab>)}
    </TabView>
  </ZStack>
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
        title: "黄果短剧",
        message: "脚本界面启动失败，请更新 Scripting 后重试。",
        buttonLabel: "好",
      })
    } catch { /* ignore */ }
  } finally {
    Script.exit()
  }
}

void main()
