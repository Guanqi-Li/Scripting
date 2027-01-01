// ui/HomeView.tsx — UI 层：主页（分类/排序/星期/状态筛选 + 三列封面网格 + 无限滚动）。

import {
  Button,
  HStack,
  Picker,
  ProgressView,
  ScrollView,
  Text,
  VStack,
} from "scripting"
import { DEFAULT_PARAMS, useComicFeed } from "../app/use-comic-feed"
import { ComicGrid } from "./ComicGrid"

export function HomeView() {
  const feed = useComicFeed(DEFAULT_PARAMS)
  const { params } = feed

  return (
    <ScrollView navigationTitle="New XTOON">
      <VStack alignment="leading" spacing={14} padding>
        <Picker
          title="分类"
          pickerStyle="segmented"
          value={params.category}
          onChanged={(category: string) => feed.reload({ ...params, category })}
        >
          <Text tag="">일반</Text>
          <Text tag="BL·GL">BL·GL</Text>
          <Text tag="성인">성인</Text>
        </Picker>

        <HStack spacing={16}>
          <Picker
            title="排序"
            pickerStyle="menu"
            value={params.sort}
            onChanged={(sort: string) => feed.reload({ ...params, sort })}
          >
            <Text tag="">최신순</Text>
            <Text tag="popular">인기순</Text>
          </Picker>
          <Picker
            title="요일"
            pickerStyle="menu"
            value={params.weekday}
            onChanged={(weekday: string) => feed.reload({ ...params, weekday })}
          >
            <Text tag="">전체 요일</Text>
            <Text tag="월">월요일</Text>
            <Text tag="화">화요일</Text>
            <Text tag="수">수요일</Text>
            <Text tag="목">목요일</Text>
            <Text tag="금">금요일</Text>
            <Text tag="토">토요일</Text>
            <Text tag="일">일요일</Text>
            <Text tag="완결">완결</Text>
          </Picker>
          <Picker
            title="상태"
            pickerStyle="menu"
            value={params.status}
            onChanged={(status: string) => feed.reload({ ...params, status })}
          >
            <Text tag="">전체 상태</Text>
            <Text tag="연재중">연재중</Text>
            <Text tag="완결">완결</Text>
          </Picker>
        </HStack>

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
        {!feed.loading && !feed.hasMore && feed.comics.length > 0 ? (
          <Text font="caption" foregroundStyle="secondaryLabel">
            已经到底了
          </Text>
        ) : null}
      </VStack>
    </ScrollView>
  )
}
