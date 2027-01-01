// ui/ComicRow.tsx — UI 层：只负责展示一行作品。

import { HStack, Image, ProgressView, Text, VStack } from "scripting"
import { translateFixed } from "../domain/format"
import type { Comic } from "../domain/types"

export function ComicRow({ comic }: { comic: Comic }) {
  return (
    <HStack spacing={12}>
      {comic.cover ? (
        <Image
          imageUrl={comic.cover}
          resizable
          scaleToFill
          frame={{ width: 52, height: 70 }}
          clipShape={{ type: "rect", cornerRadius: 6 }}
          placeholder={<ProgressView progressViewStyle="circular" />}
        />
      ) : null}
      <VStack alignment="leading" spacing={4}>
        <Text font="headline" foregroundStyle="label">{comic.title}</Text>
        {comic.latest ? <Text font="caption" foregroundStyle="secondaryLabel">{translateFixed(comic.latest)}</Text> : null}
      </VStack>
    </HStack>
  )
}
