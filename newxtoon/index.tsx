// index.tsx — 薄入口：只负责呈现 App 并在关闭后退出。
// 业务按职责拆分：domain/ 类型约定，services/ 数据与本地库，ui/ 展示，app/ 组装。

import { Navigation, Script } from "scripting"
import { App } from "./app/App"

async function main() {
  await Navigation.present({
    element: <App />,
  })
  Script.exit()
}

main()
