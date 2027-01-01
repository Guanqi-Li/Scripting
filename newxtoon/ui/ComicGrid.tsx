// ui/ComicGrid.tsx — UI 层：三列封面网格，首页/搜索共用。
// 卡片对齐的约定（参考仓库其它脚本的网格做法后按本站数据定）：
// - 卡片是 plain Button，不是 NavigationLink（后者会把内容居中，标题就乱了）；
//   点击后由网格自己的 navigationDestination 推详情页。
// - 封面固定 2:3；标题固定占两行（reservesSpace）、最新话固定占一行，
//   每张卡高度完全一致，标题一律左对齐、贴着封面下方同一位置开始。

import {
  Button,
  Image,
  LazyVGrid,
  RoundedRectangle,
  Text,
  VStack,
  useState,
  type GridItem,
} from "scripting"
import { translateFixed } from "../domain/format"
import type { Comic } from "../domain/types"
import { DetailView } from "./DetailView"
import { Theme } from "./theme"

const columns: GridItem[] = Array.from({ length: 3 }, () => ({
  size: { type: "flexible", min: 0 },
  spacing: 10,
  alignment: "topLeading",
}))

export function ComicCover({ url }: { url: string }) {
  return (
    <RoundedRectangle
      cornerRadius={Theme.coverCornerRadius}
      fill={Theme.placeholderFill}
      aspectRatio={{ value: Theme.coverAspectRatio, contentMode: "fit" }}
      overlay={
        url ? (
          <Image imageUrl={url} resizable scaleToFill />
        ) : (
          <Image systemName="book.closed" foregroundStyle="tertiaryLabel" />
        )
      }
      clipShape={{ type: "rect", cornerRadius: Theme.coverCornerRadius }}
      accessibilityHidden
    />
  )
}

export function ComicCard({
  comic,
  onOpen,
}: {
  comic: Comic
  onOpen: (comic: Comic) => void
}) {
  return (
    <Button buttonStyle="plain" action={() => onOpen(comic)}>
      <VStack alignment="leading" spacing={4} contentShape="rect">
        <ComicCover url={comic.cover} />
        <Text
          font="subheadline"
          fontWeight="semibold"
          lineLimit={{ min: 2, max: 2, reservesSpace: true }}
          multilineTextAlignment="leading"
          frame={{ maxWidth: "infinity", alignment: "leading" }}
        >
          {comic.title}
        </Text>
        <Text
          font="caption"
          foregroundStyle={Theme.secondaryText}
          lineLimit={1}
          multilineTextAlignment="leading"
          frame={{ maxWidth: "infinity", alignment: "leading" }}
        >
          {comic.latest ? translateFixed(comic.latest) : " "}
        </Text>
      </VStack>
    </Button>
  )
}

export function ComicGrid({
  comics,
  onReachEnd,
}: {
  comics: Comic[]
  onReachEnd?: () => void
}) {
  const [selected, setSelected] = useState<Comic | null>(null)
  return (
    <LazyVGrid
      columns={columns}
      spacing={Theme.gridSpacing}
      scrollTargetLayout
      navigationDestination={{
        isPresented: selected !== null,
        onChanged: (presented: boolean) => {
          if (!presented) setSelected(null)
        },
        content: selected ? <DetailView comic={selected} /> : <VStack />,
      }}
    >
      {comics.map((comic, index) => (
        <VStack
          key={comic.id}
          spacing={0}
          onAppear={() => {
            if (onReachEnd && index >= comics.length - 6) onReachEnd()
          }}
        >
          <ComicCard comic={comic} onOpen={setSelected} />
        </VStack>
      ))}
    </LazyVGrid>
  )
}
