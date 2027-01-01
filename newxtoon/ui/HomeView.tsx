// ui/HomeView.tsx — UI 层：首页（搜索/分类/排序/收藏/续读/列表），只管展示与触发加载。

import { Button, HStack, List, NavigationLink, Picker, ProgressView, Section, Text, TextField, VStack, useEffect, useState } from "scripting"
import type { Comic, HistoryEntry, ListParams } from "../domain/types"
import { loadComicList } from "../services/client"
import { Library } from "../services/library"
import { ComicRow } from "./ComicRow"
import { DetailView } from "./DetailView"
import { ReaderView } from "./ReaderView"

export function HomeView() {
  const [comics, setComics] = useState<Comic[]>([])
  const [page, setPage] = useState(1)
  const [params, setParams] = useState<ListParams>({ category: "", sort: "", query: "" })
  const [keyword, setKeyword] = useState("")
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState("")
  const [favorites, setFavorites] = useState<Comic[]>(() => Library.favorites())
  const [history, setHistory] = useState<HistoryEntry[]>(() => Library.history())

  async function load(nextPage: number, nextParams: ListParams) {
    if (loading) return
    setLoading(true)
    setError("")
    setFavorites(Library.favorites())
    setHistory(Library.history())
    try {
      const result = await loadComicList(nextPage, nextParams)
      if (result.comics.length === 0 && nextPage === 1) {
        setError(nextParams.query ? "没搜到作品，换个关键词试试。" : "这一页没解析到作品。")
      }
      setComics((prev) => {
        if (nextPage === 1) return result.comics
        const ids = new Set(prev.map((comic) => comic.id))
        return [...prev, ...result.comics.filter((comic) => !ids.has(comic.id))]
      })
      setPage(nextPage)
      setParams(nextParams)
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e))
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    load(1, params)
  }, [])

  const searching = params.query.trim().length > 0

  return (
      <List navigationTitle="New XTOON">
        <Section>
          <TextField
            title="搜索作品（韩文标题）"
            value={keyword}
            onChanged={setKeyword}
            onSubmit={() => load(1, { ...params, query: keyword })}
          />
          <HStack spacing={24}>
            <Button
              title="搜索"
              action={() => load(1, { ...params, query: keyword })}
            />
            {searching ? (
              <Button
                title="退出搜索"
                action={() => {
                  setKeyword("")
                  load(1, { ...params, query: "" })
                }}
              />
            ) : null}
          </HStack>
          {!searching ? (
            <Picker
              title="分类"
              pickerStyle="segmented"
              value={params.category}
              onChanged={(category: string) => load(1, { ...params, category })}
            >
              <Text tag="">일반</Text>
              <Text tag="BL·GL">BL·GL</Text>
              <Text tag="성인">성인</Text>
            </Picker>
          ) : null}
          {!searching ? (
            <Picker
              title="排序"
              pickerStyle="segmented"
              value={params.sort}
              onChanged={(sort: string) => load(1, { ...params, sort })}
            >
              <Text tag="">최신순</Text>
              <Text tag="popular">인기순</Text>
            </Picker>
          ) : null}
        </Section>

        {!searching && history.length > 0 ? (
          <Section title="继续阅读">
            {history.slice(0, 5).map((entry) => (
              <NavigationLink
                key={entry.comic.id}
                destination={
                  <ReaderView comic={entry.comic} initialChapter={entry.chapter} />
                }
              >
                <VStack alignment="leading" spacing={4}>
                  <Text font="headline">{entry.comic.title}</Text>
                  <Text font="caption">{`上次读到 ${entry.chapter.title}`}</Text>
                </VStack>
              </NavigationLink>
            ))}
          </Section>
        ) : null}

        {!searching && favorites.length > 0 ? (
          <Section title="我的收藏">
            {favorites.map((comic) => (
              <NavigationLink
                key={comic.id}
                destination={<DetailView comic={comic} />}
              >
                <ComicRow comic={comic} />
              </NavigationLink>
            ))}
          </Section>
        ) : null}

        <Section title={searching ? `搜索「${params.query}」` : "作品列表"}>
          {comics.map((comic) => (
            <NavigationLink
              key={comic.id}
              destination={<DetailView comic={comic} />}
            >
              <ComicRow comic={comic} />
            </NavigationLink>
          ))}
          {loading ? (
            <HStack spacing={12}>
              <ProgressView progressViewStyle="circular" />
              <Text>加载中…</Text>
            </HStack>
          ) : null}
          {error ? (
            <VStack alignment="leading" spacing={8}>
              <Text>{error}</Text>
              <Button title="重试" action={() => load(page, params)} />
            </VStack>
          ) : null}
        </Section>

        <Section>
          {!loading && comics.length > 0 ? (
            <Button title="加载下一页" action={() => load(page + 1, params)} />
          ) : null}
          <Button title="刷新" action={() => load(1, params)} />
        </Section>
      </List>
  )
}
