// services/client.ts — 数据层（请求）：只管把页面拿回来并交给 parser，不碰 UI 状态。

import type { Chapter, Comic, DetailInfo, FilterOptions, ListParams } from "../domain/types"
import { parseChapterPage, parseChapters, parseComicList, parseDetailInfo, parseFilterOptions, parseRanking, parseTotalCount, sortChaptersAscending } from "./parser"

export const BASE = "https://newxtoon5.com"

export async function fetchText(url: string): Promise<string> {
  const response = await fetch(url, {
    headers: {
      "User-Agent":
        "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1",
      "Accept-Language": "ko-KR,ko;q=0.9",
      Referer: BASE + "/",
    },
  })
  if (response.status >= 400) {
    throw new Error(`HTTP ${response.status}：${url}`)
  }
  return await response.text()
}

export function buildListUrl(page: number, params: ListParams): string {
  if (params.query.trim()) {
    const q = encodeURIComponent(params.query.trim())
    return page <= 1 ? `${BASE}/search?q=${q}` : `${BASE}/search?q=${q}&page=${page}`
  }
  const parts: string[] = []
  if (params.category) parts.push(`category=${encodeURIComponent(params.category)}`)
  if (params.sort) parts.push(`sort=${encodeURIComponent(params.sort)}`)
  if (params.weekday) parts.push(`weekday=${encodeURIComponent(params.weekday)}`)
  if (params.status) parts.push(`status=${encodeURIComponent(params.status)}`)
  if (params.genre) parts.push(`genre=${encodeURIComponent(params.genre)}`)
  if (params.platform) parts.push(`platform=${encodeURIComponent(params.platform)}`)
  if (page > 1) parts.push(`page=${page}`)
  return parts.length ? `${BASE}/comics?${parts.join("&")}` : `${BASE}/comics`
}

export async function loadComicList(
  page: number,
  params: ListParams
): Promise<{ comics: Comic[]; total: number; filters: FilterOptions; htmlLength: number }> {
  const html = await fetchText(buildListUrl(page, params))
  return {
    comics: parseComicList(html),
    total: parseTotalCount(html),
    filters: parseFilterOptions(html),
    htmlLength: html.length,
  }
}

// 首页人气新作榜 Top 10
export async function loadRanking(): Promise<Comic[]> {
  const html = await fetchText(BASE + "/")
  return parseRanking(html)
}

// 详情页：章节入口 href="/comics/{comicId}/chapters/{chapterId}"
// 注意：初始 HTML 里只有第一话 + 最近 20 话（倒序），完整目录要靠
// loadFullChaptersViaWebView 补全；这里先解析出能立刻显示的部分。

export async function loadDetail(
  comic: Comic
): Promise<{ chapters: Chapter[]; info: DetailInfo; htmlLength: number }> {
  const html = await fetchText(`${BASE}/comics/${comic.id}`)
  return {
    chapters: parseChapters(html, comic.id),
    info: parseDetailInfo(html),
    htmlLength: html.length,
  }
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms))
}

// 完整目录：站内目录是客户端分页加载的（每批 20 条，点「더 보기」追加），
// 初始 HTML 拿不全。这里用隐藏 WebView 打开详情页，模拟点击把目录展开到底，
// 再从渲染后的 DOM 里提取全部章节链接。不依赖它背后的接口长什么样。
export async function loadFullChaptersViaWebView(
  comicId: string,
  onProgress: (count: number) => void
): Promise<Chapter[]> {
  const controller = new WebViewController()
  const linkSelector = `a[href*="/comics/${comicId}/chapters/"]`
  try {
    const loaded = await controller.loadURL(`${BASE}/comics/${comicId}`)
    if (!loaded) throw new Error("WebView 加载详情页失败")

    const countLinks = async (): Promise<number> => {
      const count = await controller.evaluateJavaScript<number>(
        `document.querySelectorAll('${linkSelector}').length`
      )
      return count ?? 0
    }

    // 等目录出现；移动端布局下目录藏在「회차 목록」按钮后面，需要先点开（只点一次，免得把弹层关掉）
    for (let i = 0; i < 10 && (await countLinks()) < 2; i++) {
      await sleep(500)
    }
    if ((await countLinks()) < 2) {
      await controller.evaluateJavaScript<boolean>(
        `(() => {
          const btn = [...document.querySelectorAll('button')]
            .find((b) => b.textContent.includes('회차 목록'))
          if (btn) { btn.click(); return true }
          return false
        })()`
      )
      for (let i = 0; i < 20 && (await countLinks()) < 2; i++) {
        await sleep(500)
      }
    }

    // 反复点「더 보기」直到按钮消失或条数不再增长
    let lastCount = await countLinks()
    onProgress(lastCount)
    for (let round = 0; round < 100; round++) {
      const clicked = await controller.evaluateJavaScript<boolean>(
        `(() => {
          const btn = [...document.querySelectorAll('button')]
            .find((b) => b.textContent.trim().includes('더 보기') && !b.disabled)
          if (btn) { btn.click(); return true }
          return false
        })()`
      )
      if (!clicked) break
      let grew = false
      for (let i = 0; i < 20; i++) {
        await sleep(400)
        const count = await countLinks()
        if (count > lastCount) {
          lastCount = count
          onProgress(count)
          grew = true
          break
        }
      }
      if (!grew) break
    }

    const json = await controller.evaluateJavaScript<string>(
      `JSON.stringify([...document.querySelectorAll('${linkSelector}')].map((a) => ({
        href: a.getAttribute('href'),
        text: a.textContent.replace(/\\s+/g, ' ').trim(),
      })))`
    )
    const rows: { href: string; text: string }[] = json ? JSON.parse(json) : []
    const chapters: Chapter[] = []
    const seen = new Set<string>()
    for (const row of rows) {
      const chapterId = row.href.match(/\/chapters\/(\d+)/)?.[1]
      if (!chapterId || seen.has(chapterId)) continue
      // 跳过「첫 화 보기 / 이전화 / 다음화」这类导航链接，只留目录条目
      if (/첫 화|이전화|다음화/.test(row.text)) continue
      seen.add(chapterId)
      chapters.push({ comicId, chapterId, title: row.text || `章节 ${chapterId}` })
    }
    return sortChaptersAscending(chapters)
  } finally {
    controller.dispose()
  }
}

export async function loadChapter(chapter: Chapter): Promise<ChapterPage> {
  const html = await fetchText(
    `${BASE}/comics/${chapter.comicId}/chapters/${chapter.chapterId}`
  )
  return parseChapterPage(html, chapter.comicId)
}

// 预加载图片：提前把后续几页拉进系统缓存，滚动时少等。失败静默忽略。
export async function preloadImages(urls: string[]): Promise<void> {
  const queue = [...urls]
  async function worker() {
    while (queue.length > 0) {
      const url = queue.shift()!
      try {
        const response = await fetch(url, {
          headers: { Referer: BASE + "/" },
        })
        await response.data()
      } catch {
        // 预加载失败不影响阅读
      }
    }
  }
  await Promise.all([worker(), worker(), worker()])
}
