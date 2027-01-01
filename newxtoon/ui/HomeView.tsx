// ui/HomeView.tsx — UI 层：主页。分类文字页签（下划线指示）+ 筛选 chips + 三列封面网格无限滚动。

import {
  Button,
  HStack,
  Picker,
  ProgressView,
  RoundedRectangle,
  ScrollView,
  Text,
  VStack,
} from "scripting"
import { DEFAULT_PARAMS, useComicFeed } from "../app/use-comic-feed"
import { rootToolbar } from "./chrome"
import { ComicGrid } from "./ComicGrid"

const CATEGORIES = [
  { value: "", label: "普通" },
  { value: "BL·GL", label: "BL·GL" },
  { value: "성인", label: "成人" },
]

export function HomeView() {
  const feed = useComicFeed(DEFAULT_PARAMS)
  const { params } = feed

  return (
    <VStack
      spacing={0}
      navigationBarTitleDisplayMode="inline"
      toolbar={rootToolbar("New XTOON")}
    >
      <ScrollView
        axes="horizontal"
        scrollIndicator="hidden"
        fixedSize={{ horizontal: false, vertical: true }}
      >
        <HStack spacing={28} padding={{ horizontal: 16 }}>
          {CATEGORIES.map((category) => {
            const selected = params.category === category.value
            return (
              <Button
                key={category.label}
                buttonStyle="plain"
                accessibilityAddTraits={selected ? "isSelected" : undefined}
                action={() => feed.reload({ ...params, category: category.value })}
              >
                <VStack
                  frame={{ minHeight: 44 }}
                  overlay={
                    selected
                      ? {
                          alignment: "bottom",
                          content: (
                            <RoundedRectangle
                              cornerRadius={1.5}
                              fill="label"
                              frame={{ height: 2 }}
                            />
                          ),
                        }
                      : undefined
                  }
                >
                  <Text
                    font="body"
                    fontWeight={selected ? "semibold" : "regular"}
                    foregroundStyle={selected ? "label" : "secondaryLabel"}
                    lineLimit={1}
                    fixedSize={{ horizontal: true, vertical: false }}
                    padding={{ bottom: 6 }}
                  >
                    {category.label}
                  </Text>
                </VStack>
              </Button>
            )
          })}
        </HStack>
      </ScrollView>

      <ScrollView>
        <VStack alignment="leading" spacing={14} padding={{ horizontal: 16, top: 8, bottom: 24 }}>
          <HStack spacing={16}>
            <Picker
              title="排序"
              pickerStyle="menu"
              value={params.sort}
              onChanged={(sort: string) => feed.reload({ ...params, sort })}
            >
              <Text tag="">最新</Text>
              <Text tag="popular">热门</Text>
            </Picker>
            <Picker
              title="星期"
              pickerStyle="menu"
              value={params.weekday}
              onChanged={(weekday: string) => feed.reload({ ...params, weekday })}
            >
              <Text tag="">全部星期</Text>
              <Text tag="월">周一</Text>
              <Text tag="화">周二</Text>
              <Text tag="수">周三</Text>
              <Text tag="목">周四</Text>
              <Text tag="금">周五</Text>
              <Text tag="토">周六</Text>
              <Text tag="일">周日</Text>
              <Text tag="완결">完结</Text>
            </Picker>
            <Picker
              title="状态"
              pickerStyle="menu"
              value={params.status}
              onChanged={(status: string) => feed.reload({ ...params, status })}
            >
              <Text tag="">全部状态</Text>
              <Text tag="연재중">连载中</Text>
              <Text tag="완결">完结</Text>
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
    </VStack>
  )
}
