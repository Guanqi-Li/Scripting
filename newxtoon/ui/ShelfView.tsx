// ui/ShelfView.tsx — UI 层：书架 tab（继续阅读 + 我的收藏）。
// 用 ScrollView 自绘，不用 List（List 的顶部留白和顶栏叠加会空一大截）。

import {
  Button,
  HStack,
  NavigationLink,
  ScrollView,
  Spacer,
  Text,
  VStack,
  useState,
} from "scripting"
import { translateFixed } from "../domain/format"
import type { Comic, HistoryEntry } from "../domain/types"
import { Library } from "../services/library"
import { ROOT_TOP_INSET, RootShell } from "./chrome"
import { ComicRow } from "./ComicRow"
import { DetailView } from "./DetailView"
import { ReaderView } from "./ReaderView"

function SectionTitle({ title }: { title: string }) {
  return (
    <Text font="headline" foregroundStyle="secondaryLabel">
      {title}
    </Text>
  )
}

function EmptyCard({ text }: { text: string }) {
  return (
    <Text
      font="caption"
      foregroundStyle="secondaryLabel"
      padding={{ horizontal: 16, vertical: 14 }}
      frame={{ maxWidth: "infinity", alignment: "leading" }}
      background={{
        style: "secondarySystemBackground",
        shape: { type: "rect", cornerRadius: 14, style: "continuous" },
      }}
    >
      {text}
    </Text>
  )
}

export function ShelfView() {
  const [favorites, setFavorites] = useState<Comic[]>(() => Library.favorites())
  const [history, setHistory] = useState<HistoryEntry[]>(() => Library.history())
  const [reading, setReading] = useState<HistoryEntry | null>(null)

  function refresh() {
    setFavorites(Library.favorites())
    setHistory(Library.history())
  }

  return (
    <RootShell title="书架">
      <ScrollView
        navigationDestination={{
          isPresented: reading !== null,
          onChanged: (presented: boolean) => {
            if (!presented) setReading(null)
          },
          content: reading ? (
            <ReaderView
              key={reading.chapter.chapterId}
              comic={reading.comic}
              initialChapter={reading.chapter}
              initialPage={reading.page ?? 0}
              onClose={() => setReading(null)}
            />
          ) : (
            <VStack />
          ),
        }}
      >
        <VStack
          alignment="leading"
          spacing={14}
          padding={{ horizontal: 16, top: ROOT_TOP_INSET, bottom: 78 }}
        >
          <SectionTitle title="继续阅读" />
          {history.length === 0 ? (
            <EmptyCard text="还没有阅读记录，去主页挑一部吧" />
          ) : (
            history.map((entry) => (
              <Button
                key={entry.comic.id}
                buttonStyle="plain"
                action={() => setReading(entry)}
              >
                <HStack
                  spacing={12}
                  padding={12}
                  frame={{ maxWidth: "infinity", alignment: "leading" }}
                  background={{
                    style: "secondarySystemBackground",
                    shape: { type: "rect", cornerRadius: 16, style: "continuous" },
                  }}
                >
                  <ComicRow comic={entry.comic} />
                  <Spacer />
                  <VStack alignment="trailing" spacing={4}>
                    <Text font="caption" foregroundStyle="secondaryLabel">
                      {`上次读到 ${translateFixed(entry.chapter.title)}`}
                    </Text>
                    <Text font="caption" foregroundStyle="tertiaryLabel">
                      {`第 ${(entry.page ?? 0) + 1} 页`}
                    </Text>
                  </VStack>
                </HStack>
              </Button>
            ))
          )}
          {history.length > 0 ? (
            <Button
              buttonStyle="bordered"
              title="清除阅读历史"
              action={() => {
                Library.clearHistory()
                refresh()
              }}
            />
          ) : null}

          <SectionTitle title="我的收藏" />
          {favorites.length === 0 ? (
            <EmptyCard text="还没有收藏，在详情页点 ☆ 收藏" />
          ) : (
            favorites.map((comic) => (
              <HStack
                key={comic.id}
                spacing={12}
                padding={12}
                frame={{ maxWidth: "infinity", alignment: "leading" }}
                background={{
                  style: "secondarySystemBackground",
                  shape: { type: "rect", cornerRadius: 16, style: "continuous" },
                }}
              >
                <NavigationLink destination={<DetailView comic={comic} />}>
                  <ComicRow comic={comic} />
                </NavigationLink>
                <Spacer />
                <Button
                  buttonStyle="bordered"
                  title="取消收藏"
                  action={() => {
                    Library.removeFavorite(comic.id)
                    refresh()
                  }}
                />
              </HStack>
            ))
          )}

          <Button buttonStyle="bordered" title="刷新书架" action={refresh} />
        </VStack>
      </ScrollView>
    </RootShell>
  )
}
