// app/App.tsx — 组装层：只负责把导航容器和首页接起来。

import { NavigationStack } from "scripting"
import { HomeView } from "../ui/HomeView"

export function App() {
  return (
    <NavigationStack>
      <HomeView />
    </NavigationStack>
  )
}
