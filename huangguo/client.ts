export const SITE = "https://huangguoai.com"
export const UA =
  "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 " +
  "(KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1"

const HEADERS = {
  "User-Agent": UA,
  Accept: "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
  "Accept-Language": "zh-CN,zh;q=0.9",
  Referer: SITE + "/",
}

export type VideoItem = {
  id: string
  title: string
  cover: string
  episode: string
  score: string
  views: string
  tags: string[]
}

export type TopicItem = {
  path: string
  title: string
  cover: string
  meta: string
  desc: string
}

export type TagItem = { name: string; path: string }

export type HomeData = {
  tags: TagItem[]
  original: VideoItem[]
  recommend: VideoItem[]
  newest: VideoItem[]
  hot: VideoItem[]
  topics: TopicItem[]
}

export type EpisodeItem = { no: number; locked: boolean }

export type DetailData = {
  id: string
  title: string
  cover: string
  score: string
  views: string
  date: string
  status: string
  duration: string
  category: string
  author: string
  tags: TagItem[]
  topics: TagItem[]
  intro: string
  episodes: EpisodeItem[]
  related: VideoItem[]
}

export type PlaybackData = {
  url: string
  headers: Record<string, string>
  playableRanges: [number, number][]
}

function fixUrl(url: string): string {
  const value = String(url || "").replace(/&amp;/g, "&").trim()
  if (!value) return ""
  if (value.startsWith("//")) return "https:" + value
  if (value.startsWith("/")) return SITE + value
  return value
}

function coverUrl(url: string): string {
  // 封面直链去掉会过期的签名参数后仍是同一份加密图片，可稳定缓存。
  return fixUrl(url).replace(/\?.*$/, "")
}

function decodeEntities(text: string): string {
  return String(text || "")
    .replace(/&nbsp;/gi, " ")
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">")
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;/gi, "'")
    .replace(/&amp;/gi, "&")
    .replace(/&#(\d+);/g, (_m, code) => String.fromCharCode(parseInt(code, 10)))
    .replace(/&#x([0-9a-f]+);/gi, (_m, code) =>
      String.fromCharCode(parseInt(code, 16)))
}

export function stripTags(html: string): string {
  return decodeEntities(
    String(html || "")
      .replace(/<(script|style)\b[^>]*>[\s\S]*?<\/\1>/gi, " ")
      .replace(/<br\s*\/?>/gi, " ")
      .replace(/<\/(p|div|li|h[1-6]|tr|td|span|a)\s*>/gi, " ")
      .replace(/<[^>]*>/g, ""),
  ).replace(/\s+/g, " ").trim()
}

function attr(tag: string, name: string): string {
  const match = tag.match(new RegExp(name + '="([^"]*)"', "i"))
  return match ? decodeEntities(match[1]) : ""
}

/** 按 class 取元素纯文本，正确处理同标签嵌套。 */
function textByClass(html: string, className: string): string {
  const open = new RegExp(
    '<(\\w+)[^>]*class="[^"]*\\b' + className + '\\b[^"]*"[^>]*>', "i")
  const match = html.match(open)
  if (!match || match.index == null) return ""
  const tagName = match[1].toLowerCase()
  const start = match.index + match[0].length
  const tagRe = new RegExp("<(/?)" + tagName + "\\b[^>]*>", "ig")
  tagRe.lastIndex = start
  let depth = 1
  let hit: RegExpExecArray | null
  while ((hit = tagRe.exec(html)) !== null) {
    if (hit[1] === "/") {
      depth--
      if (depth === 0) return stripTags(html.slice(start, hit.index))
    } else if (!/\/>$/.test(hit[0])) {
      depth++
    }
  }
  return stripTags(html.slice(start))
}

async function fetchHtml(pathOrUrl: string): Promise<string> {
  const url = pathOrUrl.startsWith("http") ? pathOrUrl : SITE + pathOrUrl
  const response = await fetch(url, { headers: HEADERS })
  if (!response.ok) throw new Error("加载失败，请稍后重试")
  return await response.text()
}

function cardBlocks(segment: string): { opening: string; block: string }[] {
  const re = /<div\s+class="([^"]*\bhg-drama-card\b[^"]*)"[^>]*>/g
  const starts: { index: number; end: number; opening: string }[] = []
  let match: RegExpExecArray | null
  while ((match = re.exec(segment)) !== null) {
    starts.push({ index: match.index, end: match.index + match[0].length, opening: match[0] })
  }
  return starts.map((start, index) => ({
    opening: start.opening,
    block: segment.slice(start.end,
      index + 1 < starts.length ? starts[index + 1].index : segment.length),
  }))
}

function parseCard(opening: string, block: string): VideoItem | null {
  const id = attr(opening, "data-track-item-id") ||
    (block.match(/href="[^"]*\/video\/(\d+)\/[^"]*"/) || [])[1] || ""
  if (!id) return null
  const title = attr(opening, "data-track-item-name") ||
    textByClass(block, "hg-drama-card__title")
  if (!title) return null
  const image = block.match(/data-src="([^"]+)"/) || block.match(/<img[^>]+src="([^"]+)"/)
  const tags: string[] = []
  const tagRe = /<(?:span|a)\b[^>]*class="[^"]*\bhg-tag\b[^"]*"[^>]*>([\s\S]*?)<\/(?:span|a)>/g
  let tagMatch: RegExpExecArray | null
  while ((tagMatch = tagRe.exec(block)) !== null) {
    const tag = stripTags(tagMatch[1])
    if (tag && !tags.includes(tag)) tags.push(tag)
  }
  return {
    id,
    title,
    cover: coverUrl(image ? image[1] : ""),
    episode: textByClass(block, "hg-drama-card__episode"),
    score: textByClass(block, "hg-drama-card__score"),
    views: textByClass(block, "hg-drama-card__views"),
    tags,
  }
}

export function parseCards(segment: string, excludeDesktopOnly = false): VideoItem[] {
  const items: VideoItem[] = []
  const seen = new Set<string>()
  for (const { opening, block } of cardBlocks(segment)) {
    if (excludeDesktopOnly && opening.includes("hg-home-featured-desktop-only")) continue
    const item = parseCard(opening, block)
    if (!item || seen.has(item.id)) continue
    seen.add(item.id)
    items.push(item)
  }
  return items
}

function firstGridSegment(html: string, panel?: string): string {
  const grids = [...html.matchAll(/<div\s+class="[^"]*\bhg-card-grid\b[^"]*"[^>]*>/g)]
  if (!grids.length) return html
  let gridIndex = 0
  if (panel) {
    const found = grids.findIndex(grid =>
      grid[0].includes('data-channel-panel="' + panel + '"'))
    if (found >= 0) gridIndex = found
  }
  const start = grids[gridIndex].index || 0
  const end = gridIndex + 1 < grids.length
    ? grids[gridIndex + 1].index || html.length
    : html.length
  return html.slice(start, end)
}

function hasNextPage(html: string, page: number): boolean {
  const next = page + 1
  return new RegExp('href="[^"]*(?:/page/' + next + '/|/' + next + '/)(?:\\?[^"]*)?"')
    .test(html)
}

export async function fetchCardPage(
  path: string, page: number, panel?: string,
): Promise<{ items: VideoItem[]; hasMore: boolean }> {
  const html = await fetchHtml(path)
  return {
    items: parseCards(firstGridSegment(html, panel)),
    hasMore: hasNextPage(html, page),
  }
}

function sectionSegment(html: string, title: string, nextTitle?: string): string {
  const heading = new RegExp("<h2[^>]*>\\s*" + title + "\\s*</h2>")
  const match = html.match(heading)
  if (!match || match.index == null) return ""
  const titleIndex = match.index
  let end = html.length
  if (nextTitle) {
    const next = html.slice(titleIndex + match[0].length)
      .match(new RegExp("<h2[^>]*>\\s*" + nextTitle + "\\s*</h2>"))
    if (next?.index != null) end = titleIndex + match[0].length + next.index
  }
  return html.slice(titleIndex, end)
}

function parseTopics(segment: string): TopicItem[] {
  const topics: TopicItem[] = []
  const re = /<a\b([^>]*class="[^"]*\bhg-topic-card\b[^"]*"[^>]*)>([\s\S]*?)(?=<a\b[^>]*class="[^"]*\bhg-topic-card\b|<\/section>|$)/g
  let match: RegExpExecArray | null
  while ((match = re.exec(segment)) !== null) {
    const path = attr(match[1], "href")
    const block = match[2]
    const title = textByClass(block, "hg-topic-card__title")
    if (!path || !title) continue
    const image = block.match(/data-src="([^"]+)"/) || block.match(/<img[^>]+src="([^"]+)"/)
    topics.push({
      path,
      title,
      cover: coverUrl(image ? image[1] : ""),
      meta: textByClass(block, "hg-topic-card__meta"),
      desc: textByClass(block, "hg-topic-card__desc"),
    })
  }
  return topics
}

export async function fetchHome(): Promise<HomeData> {
  const html = await fetchHtml("/")
  const tags: TagItem[] = []
  const tagSegment = sectionSegment(html, "热门标签", "黄果原创")
  const tagRe = /<a\b([^>]*class="[^"]*\bhg-tagrow__item\b[^"]*"[^>]*)>([\s\S]*?)<\/a>/g
  let match: RegExpExecArray | null
  while ((match = tagRe.exec(tagSegment)) !== null) {
    const name = stripTags(match[2])
    const path = attr(match[1], "href")
    if (name && path && !tags.some(tag => tag.path === path)) tags.push({ name, path })
  }
  return {
    tags,
    original: parseCards(sectionSegment(html, "黄果原创", "精选推荐"), true),
    recommend: parseCards(sectionSegment(html, "精选推荐", "最近上新"), true),
    newest: parseCards(sectionSegment(html, "最近上新", "热播短剧"), true),
    hot: parseCards(sectionSegment(html, "热播短剧", "专题推荐"), true),
    topics: parseTopics(sectionSegment(html, "专题推荐")),
  }
}

export async function fetchTopics(page: number): Promise<{
  items: TopicItem[]; hasMore: boolean
}> {
  const path = page > 1 ? "/topics/page/" + page + "/" : "/topics/"
  const html = await fetchHtml(path)
  return { items: parseTopics(html), hasMore: hasNextPage(html, page) }
}

export async function fetchTopicDetail(path: string): Promise<{
  title: string; items: VideoItem[]
}> {
  const html = await fetchHtml(path)
  const heading = html.match(/<h1[^>]*>([\s\S]*?)<\/h1>/i)
  return {
    title: heading ? stripTags(heading[1]) : "专题",
    items: parseCards(firstGridSegment(html)),
  }
}

export type RankItem = VideoItem & { rank: number }

export async function fetchRanks(kind: string): Promise<RankItem[]> {
  const html = await fetchHtml("/ranks/" + kind + "/")
  const starts = [...html.matchAll(/<div\s+class="([^"]*\bhg-rank-item\b[^"]*)"[^>]*>/g)]
  const items: RankItem[] = []
  const seen = new Set<string>()
  starts.forEach((start, index) => {
    const segment = html.slice(start.index,
      index + 1 < starts.length ? starts[index + 1].index : html.length)
    const id = (segment.match(/href="[^"]*\/video\/(\d+)\/[^"]*"/) || [])[1] || ""
    const title = textByClass(segment, "hg-rank-item__title")
    if (!id || !title || seen.has(id)) return
    seen.add(id)
    const image = segment.match(/data-src="([^"]+)"/) ||
      segment.match(/<img[^>]+src="([^"]+)"/)
    const rankText = textByClass(segment, "hg-rank-num")
    const score = textByClass(segment, "hg-rank-item__score")
    const tagsText = textByClass(segment, "hg-rank-item__tags")
      .replace(score, "").trim()
    items.push({
      rank: parseInt(rankText, 10) || items.length + 1,
      id,
      title,
      cover: coverUrl(image ? image[1] : ""),
      episode: textByClass(segment, "hg-rank-item__ep"),
      score,
      views: textByClass(segment, "hg-rank-item__heat-value"),
      tags: tagsText ? tagsText.split(/\s+/).filter(Boolean) : [],
    })
  })
  return items
}

function parseFacts(html: string): Record<string, string> {
  const facts: Record<string, string> = {}
  const re = /<div\s+class="hg-web-play__fact">[\s\S]*?<b>([\s\S]*?)<\/b>\s*<span>([\s\S]*?)<\/span>/g
  let match: RegExpExecArray | null
  while ((match = re.exec(html)) !== null) {
    const label = stripTags(match[1])
    let value = stripTags(match[2])
    value = value.replace(/\+关注/g, "").trim()
    if (label && value) facts[label] = value
  }
  return facts
}

function parseDetailTags(html: string): TagItem[] {
  const start = html.indexOf('class="hg-web-play__facts-foot"')
  const end = start >= 0 ? html.indexOf('class="hg-web-play__scorebox"', start) : -1
  const segment = start >= 0 ? html.slice(start, end > start ? end : start + 3000) : ""
  const tags: TagItem[] = []
  const re = /<a\b([^>]*class="[^"]*\bhg-tag\b[^"]*"[^>]*)>([\s\S]*?)<\/a>/g
  let match: RegExpExecArray | null
  while ((match = re.exec(segment)) !== null) {
    const path = attr(match[1], "href")
    const name = stripTags(match[2])
    if (name && path.startsWith("/tag/") && !tags.some(tag => tag.path === path)) {
      tags.push({ name, path })
    }
  }
  return tags.slice(0, 12)
}

function parseDetailTopics(html: string): TagItem[] {
  const topics: TagItem[] = []
  const re = /<a\b([^>]*class="[^"]*\bhg-web-detail__topic\b[^"]*"[^>]*)>([\s\S]*?)<\/a>/g
  let match: RegExpExecArray | null
  while ((match = re.exec(html)) !== null) {
    const path = attr(match[1], "href")
    const name = stripTags(match[2])
    if (name && path && !topics.some(topic => topic.path === path)) {
      topics.push({ name, path })
    }
  }
  return topics
}

export async function fetchDetail(id: string): Promise<DetailData> {
  const html = await fetchHtml("/video/" + id + "/")
  const facts = parseFacts(html)
  const titleMatch = html.match(/<h1[^>]*class="[^"]*hg-web-play__title[^"]*"[^>]*>([\s\S]*?)<\/h1>/i)
  const posterMatch = html.match(
    /hg-web-play__poster[\s\S]*?data-src="([^"]+)"/i)
  const scoreMatch = html.match(/data-rate-score[^>]*>([\s\S]*?)</i)
  const synopsisMatch = html.match(
    /hg-web-play__synopsis-text[^>]*>[\s\S]*?<p>([\s\S]*?)<\/p>/i)

  const episodes: EpisodeItem[] = []
  const epRe = /<a\b([^>]*class="[^"]*\bhg-web-play__ep\b[^"]*"[^>]*)>([\s\S]*?)<\/a>/g
  let epMatch: RegExpExecArray | null
  while ((epMatch = epRe.exec(html)) !== null) {
    const no = parseInt(attr(epMatch[1], "data-ep-id") || stripTags(epMatch[2]), 10)
    if (!no || episodes.some(ep => ep.no === no)) continue
    episodes.push({ no, locked: /\bis-locked\b/.test(epMatch[1]) })
  }
  episodes.sort((a, b) => a.no - b.no)
  if (!episodes.length) episodes.push({ no: 1, locked: false })

  const relatedIndex = html.indexOf('id="related-grid"')
  const related = relatedIndex >= 0
    ? parseCards(html.slice(relatedIndex)).filter(item => item.id !== id).slice(0, 12)
    : []

  return {
    id,
    title: titleMatch ? stripTags(titleMatch[1]) : "",
    cover: coverUrl(posterMatch ? posterMatch[1] : ""),
    score: scoreMatch ? stripTags(scoreMatch[1]) : "",
    views: facts["播放次数"] || "",
    date: facts["上线日期"] || "",
    status: facts["更新状态"] || "",
    duration: facts["单集片长"] || "",
    category: facts["题材类型"] || "",
    author: facts["出品"] || "",
    tags: parseDetailTags(html),
    topics: parseDetailTopics(html),
    intro: synopsisMatch ? stripTags(synopsisMatch[1]) : "",
    episodes,
    related,
  }
}

function unescapeUrl(url: string): string {
  return String(url || "")
    .replace(/\\u0026/gi, "&")
    .replace(/\\u002f/gi, "/")
    .replace(/\\\//g, "/")
    .replace(/&amp;/g, "&")
}

export async function fetchPlayback(id: string, episode: number): Promise<PlaybackData> {
  const response = await fetch(
    SITE + "/api/videos/" + id + "/episodes/" + episode + "/playback",
    {
      method: "POST",
      headers: {
        "User-Agent": UA,
        Accept: "application/json, text/plain, */*",
        "Content-Type": "application/json",
        Referer: SITE + "/video/" + id + "/",
      },
      body: "{}",
    },
  )
  const text = await response.text()
  let json: any = null
  try { json = JSON.parse(text) } catch { /* handled below */ }
  if (!json || json.status !== 1) {
    throw new Error((json && json.msg) ||
      "视频加载失败，请稍后重试")
  }
  const data = json.data || {}
  const streams = data.streams || {}
  const candidates = [streams.main, streams.preview, streams.hevc]
    .map(value => unescapeUrl(String(value || "")).trim())
    .filter(value => /^https?:\/\//i.test(value))
  if (!candidates.length) throw new Error("视频加载失败，请稍后重试")

  const headers: Record<string, string> = {
    "User-Agent": UA,
    Referer: SITE + "/",
  }
  const cdn = data.cdn || {}
  if (cdn.m3u8Enabled && cdn.authKey && cdn.authValue) {
    headers[String(cdn.authKey)] = String(cdn.authValue)
    if (cdn.app) headers["x-cdn-app"] = String(cdn.app)
  }
  const ranges: [number, number][] = []
  const rawRanges = data.episodes_meta?.playable_ranges
  if (Array.isArray(rawRanges)) {
    for (const range of rawRanges) {
      if (Array.isArray(range) && range.length >= 2) {
        ranges.push([Number(range[0]), Number(range[1])])
      }
    }
  }
  return { url: candidates[0], headers, playableRanges: ranges }
}
