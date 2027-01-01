// app/App.tsx — 组装层：三 tab（主页 / 书架 / 搜索），每 tab 独立导航栈。

import { NavigationStack, Tab, TabView, useObservable } from "scripting"
import { HomeView } from "../ui/HomeView"
import { SearchView } from "../ui/SearchView"
import { ShelfView } from "../ui/ShelfView"

export function App() {
  const selection = useObservable<number>(0)

  return (
    <TabView selection={selection} tint="systemBlue">
      <Tab title="主页" systemImage="house.fill" value={0}>
        <NavigationStack>
          <HomeView />
        </NavigationStack>
      </Tab>
      <Tab title="书架" systemImage="books.vertical.fill" value={1}>
        <NavigationStack>
          <ShelfView />
        </NavigationStack>
      </Tab>
      <Tab title="搜索" systemImage="magnifyingglass" value={2} role="search">
        <NavigationStack>
          <SearchView />
        </NavigationStack>
      </Tab>
    </TabView>
  )
}
