# New XTOON

New XTOON（newxtoon5.com）漫画阅读脚本。

## 功能

- 主页：三列封面网格、无限滚动；分类（일반 / BL·GL / 성인）、排序（최신순 / 인기순）、星期、连载状态筛选
- 书架：继续阅读（恢复到上次章节和页码）、我的收藏、清除历史
- 搜索：韩文标题搜索，未搜索时展示인기순推荐
- 详情：大封面、简介、收藏、开始/继续/最新话、完整目录正序/倒序切换、已读标记；目录补全后缓存，下次秒开
- 阅读器：连续长图零间距、轻点切换控制栏、读到章末自动接下一章、后续图片预加载、按页记录进度

## 结构

按职责拆分，层间只通过 `domain/types.ts` 的类型对话：

| 目录 | 职责 |
| --- | --- |
| `index.tsx` | 薄入口，只呈现 App |
| `app/` | 组装与调度：三 tab 组装、use-comic-feed 列表调度 |
| `ui/` | 展示：HomeView / ShelfView / SearchView / DetailView / ReaderView / ComicGrid / ComicRow |
| `services/` | 数据：parser（纯解析）/ client（请求与目录补全）/ library（收藏·历史·已读·缓存） |
| `domain/` | 类型约定 |
| `tests/` | 架构测试（`npm test`） |

## 说明

- 标题与简介保持韩文原样，未做翻译。
- 完整目录：站内目录是客户端分页加载的，初始 HTML 只有最近 20 话；脚本用隐藏 WebView 展开「더 보기」到底后提取全部章节，不依赖站内接口。
