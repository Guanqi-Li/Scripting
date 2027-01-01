// ui/SearchView.tsx — UI 层：搜索 tab。未搜索时展示热门推荐，搜索后展示结果网格。

import {
  Button,
  HStack,
  ProgressView,
  ScrollView,
  Text,
  TextField,
  VStack,
  useState,
} from "scripting"
import { DEFAULT_PARAMS, useComicFeed } from "../app/use-comic-feed"
import { rootToolbar } from "./chrome"
import { ComicGrid } from "./ComicGrid"

export function SearchView() {
  const feed = useComicFeed({ ...DEFAULT_PARAMS, sort: "popular" })
  const [keyword, setKeyword] = useState("")
  const searching = feed.params.query.trim().length > 0

  function search() {
    feed.reload({ ...DEFAULT_PARAMS, query: keyword })
  }

  return (
    <ScrollView navigationBarTitleDisplayMode="inline" toolbar={rootToolbar("搜索")}>
      <VStack alignment="leading" spacing={14} padding={{ horizontal: 16, top: 12, bottom: 24 }}>
        <TextField
          title="搜索作品（韩文标题）"
          value={keyword}
          onChanged={setKeyword}
          onSubmit={search}
        />
        <HStack spacing={24}>
          <Button title="搜索" action={search} />
          {searching ? (
            <Button
              title="清除"
              action={() => {
                setKeyword("")
                feed.reload({ ...DEFAULT_PARAMS, sort: "popular" })
              }}
            />
          ) : null}
        </HStack>

        <Text font="headline">
          {searching ? `「${feed.params.query}」的结果` : "热门作品"}
        </Text>
        <ComicGrid comics={feed.comics} onReachEnd={feed.loadMore} />

        {feed.loading ? (
          <HStack spacing={12}>
            <ProgressView progressViewStyle="circular" />
            <Text>加载中…</Text>
          </HStack>
        ) : null}
        {feed.error ? (
          <VStack alignment="leading" spacing={8}>
            <Text>{feed.error}</Text>
            <Button title="重试" action={feed.retry} />
          </VStack>
        ) : null}
      </VStack>
    </ScrollView>
  )
}
