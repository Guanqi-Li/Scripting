// domain/types.ts — 纯类型约定，各层只通过这些类型对话，不互相 import 实现。

export type Comic = {
  id: string
  title: string
  cover: string
  latest: string
}

export type Chapter = {
  comicId: string
  chapterId: string
  title: string
}

export type ChapterPage = {
  title: string
  images: string[]
  prev: Chapter | null
  next: Chapter | null
  htmlLength: number
}

export type ListParams = {
  category: string // ""=일반, "BL·GL", "성인"
  sort: string // ""=최신순, "popular"=인기순
  query: string // 非空时走搜索
}

export type DetailInfo = {
  description: string
  cover: string
}

export type HistoryEntry = {
  comic: Comic
  chapter: Chapter
  at: number
}
