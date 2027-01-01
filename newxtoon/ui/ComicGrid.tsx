// ui/ComicGrid.tsx — UI 层：三列封面网格，漫画页/搜索共用。
// 卡片是 plain Button（NavigationLink 会把内容居中）；点击后由网格推详情页。
// 封面固定 2:3；标题只占一行，太长就跑马灯左右滚动；最新话一行。每张卡等高。

import {
  Animation,
  Button,
  HStack,
  Image,
  LazyVGrid,
  RoundedRectangle,
  Text,
  VStack,
  useEffect,
  useState,
  withAnimation,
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

// 一行标题：估算宽度超过卡片宽就跑马灯（来回滚动，带停顿），否则静止左对齐。
function MarqueeTitle({ title }: { title: string }) {
  const [offsetX, setOffsetX] = useState(0)
  // subheadline 韩文约 14pt/字，卡片宽约 112pt
  const estimatedWidth = [...title].reduce(
    (sum, ch) => sum + (ch.charCodeAt(0) > 127 ? 14 : 8),
    0
  )
  const overflow = estimatedWidth - 112

  useEffect(() => {
    if (overflow <= 0) return
    const duration = Math.max(2, overflow / 28)
    withAnimation(
      Animation.linear(duration).delay(1.2).repeatForever(true),
      () => setOffsetX(-overflow)
    )
  }, [title])

  return (
    <HStack
      spacing={0}
      frame={{ maxWidth: "infinity", height: 20, alignment: "leading" }}
      clipShape={{ type: "rect", cornerRadius: 0 }}
    >
      <Text
        font="subheadline"
        fontWeight="semibold"
        lineLimit={1}
        fixedSize={{ horizontal: true, vertical: false }}
        offset={{ x: offsetX, y: 0 }}
      >
        {title}
      </Text>
    </HStack>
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
        <MarqueeTitle title={comic.title} />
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
