// services/parser.ts — 数据层（解析）：HTML -> domain 类型。纯函数，不发请求、不碰 UI。

import type { Chapter, ChapterPage, Comic, DetailInfo } from "../domain/types"

export function decodeEntities(text: string): string {
  return text
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'")
    .replace(/&#(\d+);/g, (_, code) => String.fromCharCode(Number(code)))
    .replace(/\\u0026/g, "&")
    .replace(/\\\//g, "/")
}

export function stripTags(html: string): string {
  return decodeEntities(html.replace(/<[^>]*>/g, " "))
    .replace(/\s+/g, " ")
    .trim()
}

export function attr(tag: string, name: string): string {
  const match = tag.match(new RegExp(`${name}="([^"]*)"`))
  return match ? decodeEntities(match[1]) : ""
}

// 列表页：卡片是 <a href="/comics/{id}">，内含封面 img(alt="{标题} 표지")、h3 标题、p 最新话

// 列表页：卡片是 <a href="/comics/{id}">，内含封面 img(alt="{标题} 표지")、h3 标题、p 最新话
export function parseComicList(html: string): Comic[] {
  const comics: Comic[] = []
  const seen = new Set<string>()
  const anchorRe = /<a\b[^>]*href="(?:https:\/\/newxtoon5\.com)?\/comics\/(\d+)"[^>]*>([\s\S]*?)<\/a>/g
  let match: RegExpExecArray | null
  while ((match = anchorRe.exec(html)) !== null) {
    const id = match[1]
    const block = match[2]
    if (seen.has(id)) continue
    const imgTag = block.match(/<img\b[^>]*>/)?.[0] ?? ""
    const cover = attr(imgTag, "src") || attr(imgTag, "data-src")
    const altTitle = attr(imgTag, "alt").replace(/\s*표지$/, "").trim()
    const h3 = block.match(/<h3\b[^>]*>([\s\S]*?)<\/h3>/)?.[1] ?? ""
    const title = stripTags(h3) || altTitle
    if (!title) continue
    const p = block.match(/<p\b[^>]*>([\s\S]*?)<\/p>/)?.[1] ?? ""
    seen.add(id)
    comics.push({ id, title, cover, latest: stripTags(p) })
  }
  return comics
}

export function episodeNumber(title: string): number {
  if (title.includes("첫 화")) return 1
  const match = title.match(/(\d+(?:\.\d+)?)\s*화/)
  return match ? Number(match[1]) : Number.MAX_SAFE_INTEGER
}

export function sortChaptersAscending(chapters: Chapter[]): Chapter[] {
  return [...chapters].sort((a, b) => {
    const byEpisode = episodeNumber(a.title) - episodeNumber(b.title)
    return byEpisode !== 0 ? byEpisode : Number(a.chapterId) - Number(b.chapterId)
  })
}

export function parseChapters(html: string, comicId: string): Chapter[] {
  const chapters: Chapter[] = []
  const seen = new Set<string>()
  const anchorRe = new RegExp(
    `<a\\b[^>]*href="(?:https://newxtoon5\\.com)?/comics/${comicId}/chapters/(\\d+)"[^>]*>([\\s\\S]*?)</a>`,
    "g"
  )
  let match: RegExpExecArray | null
  while ((match = anchorRe.exec(html)) !== null) {
    const chapterId = match[1]
    if (seen.has(chapterId)) continue
    seen.add(chapterId)
    const block = match[2]
    const imgTag = block.match(/<img\b[^>]*>/)?.[0] ?? ""
    const thumbTitle = attr(imgTag, "alt").replace(/\s*썸네일$/, "").trim()
    const text = stripTags(block)
    const rawTitle = thumbTitle || text
    if (!rawTitle) continue
    chapters.push({
      comicId,
      chapterId,
      title: rawTitle.includes("첫 화") ? "1화" : rawTitle,
    })
  }
  return sortChaptersAscending(chapters)
}

export function parseDetailInfo(html: string): DetailInfo {
  const meta = (property: string): string => {
    const tag =
      html.match(new RegExp(`<meta[^>]+property="${property}"[^>]*>`))?.[0] ??
      html.match(new RegExp(`<meta[^>]+content="[^"]*"[^>]+property="${property}"[^>]*>`))?.[0] ??
      ""
    return attr(tag, "content")
  }
  return { description: meta("og:description"), cover: meta("og:image") }
}

// 章节页：正文图在 quicksharefiles.top 的 /chapters/ 或 /toon/ 路径下，
// alt 形如 "{标题} {n}화 {页序}페이지"，可据页序排序、过滤广告图。
export function parseChapterPage(html: string, comicId: string): ChapterPage {
  const title = stripTags(html.match(/<h1\b[^>]*>([\s\S]*?)<\/h1>/)?.[1] ?? "")

  const pages: { order: number; url: string }[] = []
  const imgRe = /<img\b[^>]*>/g
  let imgMatch: RegExpExecArray | null
  let index = 0
  while ((imgMatch = imgRe.exec(html)) !== null) {
    const tag = imgMatch[0]
    const src = attr(tag, "src") || attr(tag, "data-src")
    if (!/quicksharefiles\.top\/(chapters|toon)\//.test(src)) continue
    const alt = attr(tag, "alt")
    const orderMatch = alt.match(/(\d+)\s*페이지/)
    pages.push({ order: orderMatch ? Number(orderMatch[1]) : index + 1, url: src })
    index += 1
  }
  pages.sort((a, b) => a.order - b.order)
  let images = [...new Set(pages.map((page) => page.url))]
  if (images.length === 0) {
    // 兜底：图片 URL 只出现在内嵌数据里时，直接扫全文
    const urlRe =
      /https?:\\?\/\\?\/user\d+\.quicksharefiles\.top\\?\/(?:chapters|toon)\\?\/[^\s"']+?\.(?:webp|jpg|jpeg|png)/g
    const found = html.match(urlRe) ?? []
    images = [...new Set(found.map((url) => decodeEntities(url)))]
  }

  let prev: Chapter | null = null
  let next: Chapter | null = null
  const anchorRe = new RegExp(
    `<a\\b[^>]*href="(?:https://newxtoon5\\.com)?/comics/${comicId}/chapters/(\\d+)"[^>]*>([\\s\\S]*?)</a>`,
    "g"
  )
  let match: RegExpExecArray | null
  while ((match = anchorRe.exec(html)) !== null) {
    const text = stripTags(match[2])
    const chapter: Chapter = { comicId, chapterId: match[1], title: text }
    if (text.includes("이전화") && !prev) prev = chapter
    if (text.includes("다음화") && !next) next = chapter
  }

  return { title, images, prev, next, htmlLength: html.length }
}
