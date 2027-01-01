// ui/ComicGrid.tsx — UI 层：三列封面网格，首页/搜索/书架共用。

import {
  Image,
  LazyVGrid,
  NavigationLink,
  ProgressView,
  Text,
  VStack,
} from "scripting"
import type { Comic } from "../domain/types"
import { DetailView } from "./DetailView"

export function ComicCard({ comic }: { comic: Comic }) {
  return (
    <VStack alignment="leading" spacing={6}>
      {comic.cover ? (
        <Image
          imageUrl={comic.cover}
          resizable
          scaleToFit
          frame={{ height: 158 }}
          placeholder={
            <VStack frame={{ height: 158 }}>
              <ProgressView progressViewStyle="circular" />
            </VStack>
          }
        />
      ) : (
        <VStack frame={{ height: 158 }}>
          <Text font="caption">无封面</Text>
        </VStack>
      )}
      <Text font="caption">{comic.title}</Text>
      {comic.latest ? (
        <Text font="caption" foregroundStyle="secondaryLabel">
          {comic.latest}
        </Text>
      ) : null}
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
    <LazyVGrid
      spacing={14}
      columns={[
        { size: { type: "flexible", min: 90, max: "infinity" } },
        { size: { type: "flexible", min: 90, max: "infinity" } },
        { size: { type: "flexible", min: 90, max: "infinity" } },
      ]}
    >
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
