// ui/ComicGrid.tsx — UI 层：三列封面网格，首页/搜索/书架共用。
// 对齐靠三件事：封面固定 2:3 比例、标题最多两行、文字区固定高度。

import {
  HStack,
  Image,
  LazyVGrid,
  NavigationLink,
  RoundedRectangle,
  Spacer,
  Text,
  VStack,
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

export function ComicCard({ comic }: { comic: Comic }) {
  return (
    <VStack alignment="leading" spacing={Theme.cardSpacing} contentShape="rect">
      <ComicCover url={comic.cover} />
      <HStack alignment="top" spacing={0} frame={{ height: Theme.cardTextHeight }}>
        <VStack alignment="leading" spacing={3}>
          <Text font="subheadline" fontWeight="semibold" lineLimit={2}>
            {comic.title}
          </Text>
          {comic.latest ? (
            <Text font="caption" foregroundStyle={Theme.secondaryText} lineLimit={1}>
              {translateFixed(comic.latest)}
            </Text>
          ) : null}
        </VStack>
        <Spacer />
      </HStack>
    </VStack>
  )
}

export function ComicGrid({
  comics,
  onReachEnd,
}: {
  comics: Comic[]
  onReachEnd?: () => void
}) {
  return (
    <LazyVGrid columns={columns} spacing={Theme.gridSpacing} scrollTargetLayout>
      {comics.map((comic, index) => (
        <NavigationLink
          key={comic.id}
          destination={<DetailView comic={comic} />}
          onAppear={() => {
            if (onReachEnd && index >= comics.length - 6) onReachEnd()
          }}
        >
          <ComicCard comic={comic} />
        </NavigationLink>
      ))}
    </LazyVGrid>
  )
}
