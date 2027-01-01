// ui/ShelfView.tsx — UI 层：书架 tab（继续阅读 + 我的收藏）。

import {
  Button,
  HStack,
  List,
  NavigationLink,
  Section,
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

export function ShelfView() {
  const [favorites, setFavorites] = useState<Comic[]>(() => Library.favorites())
  const [history, setHistory] = useState<HistoryEntry[]>(() => Library.history())

  function refresh() {
    setFavorites(Library.favorites())
    setHistory(Library.history())
  }

  return (
    <RootShell title="书架">
    <List>
      <Section>
        <Text font="caption" foregroundStyle="clear" frame={{ height: ROOT_TOP_INSET - 44 }}>
          {" "}
        </Text>
      </Section>
      <Section title="继续阅读">
        {history.length === 0 ? (
          <Text font="caption" foregroundStyle="secondaryLabel">
            还没有阅读记录，去主页挑一部吧
          </Text>
        ) : null}
        {history.map((entry) => (
          <NavigationLink
            key={entry.comic.id}
            destination={
              <ReaderView
                comic={entry.comic}
                initialChapter={entry.chapter}
                initialPage={entry.page ?? 0}
              />
            }
          >
            <VStack alignment="leading" spacing={4}>
              <Text font="headline">{entry.comic.title}</Text>
              <Text font="caption" foregroundStyle="secondaryLabel">
                {`上次读到 ${translateFixed(entry.chapter.title)} · 第 ${(entry.page ?? 0) + 1} 页`}
              </Text>
            </VStack>
          </NavigationLink>
        ))}
        {history.length > 0 ? (
          <Button
            title="清除阅读历史"
            action={() => {
              Library.clearHistory()
              refresh()
            }}
          />
        ) : null}
      </Section>

      <Section title="我的收藏">
        {favorites.length === 0 ? (
          <Text font="caption" foregroundStyle="secondaryLabel">
            还没有收藏，在详情页点 ☆ 收藏
          </Text>
        ) : null}
        {favorites.map((comic) => (
          <HStack key={comic.id} spacing={12}>
            <NavigationLink destination={<DetailView comic={comic} />}>
              <ComicRow comic={comic} />
            </NavigationLink>
            <Button
              title="取消收藏"
              action={() => {
                Library.removeFavorite(comic.id)
                refresh()
              }}
            />
          </HStack>
        ))}
      </Section>

      <Section>
        <Button title="刷新书架" action={refresh} />
      </Section>
    </List>
    </RootShell>
  )
}
