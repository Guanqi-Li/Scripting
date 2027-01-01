// UI only: per-tab navigation shell with the top logo bar.
// Page content and push state arrive as props/elements.

import {
  Button, GeometryReader, HStack, Image, NavigationStack, Rectangle,
  Spacer, Text, VStack, ZStack,
} from "scripting"
import { PAGE_BACKGROUND } from "../../design"

export type TabShellViewProps = {
  content: unknown
  pushPresented: boolean
  pushContent: unknown
  onPushPresentedChange: (presented: boolean) => void
  onExit: () => void
}

export function TabShellView(props: TabShellViewProps) {
  // 顶栏画到屏幕最顶（所有 tab 一致）：ZStack 忽略顶部安全区，
  // logo 行按真实状态栏高度下避，内容整体下移同样的高度，
  // 位置和之前一致，只是背景/渐变延伸到顶。
  return <NavigationStack preferredColorScheme="dark">
    <GeometryReader>{(proxy: any) => {
      const topInset = typeof proxy?.safeAreaInsets?.top === "number"
        ? proxy.safeAreaInsets.top : 54
      return <ZStack alignment="topLeading"
      frame={{ maxWidth: "infinity", maxHeight: "infinity" }}
      ignoresSafeArea={{ regions: "container", edges: "top" }}
      background={PAGE_BACKGROUND}
      navigationBarVisibility="hidden"
      navigationDestination={{
        isPresented: props.pushPresented,
        onChanged: props.onPushPresentedChange,
        content: props.pushContent,
      }}>
      <VStack spacing={0} padding={{ top: topInset }}
          frame={{ maxWidth: "infinity", maxHeight: "infinity" }}>
        {props.content as never}
      </VStack>
      {/* 顶栏羽化：一整条渐变从近不透明平滑淡到 100% 透明，
          中间没有断点、最底下完全透明，不会有切割线。 */}
      <ZStack alignment="top"
          frame={{ maxWidth: "infinity", alignment: "top" }}>
        <Rectangle frame={{ maxWidth: "infinity", height: topInset + 124 }}
          fill={{
            gradient: [
              { color: "rgba(0,0,0,0.94)", location: 0 },
              { color: "rgba(0,0,0,0.90)", location: 0.32 },
              { color: "rgba(0,0,0,0.78)", location: 0.5 },
              { color: "rgba(0,0,0,0.58)", location: 0.66 },
              { color: "rgba(0,0,0,0.36)", location: 0.8 },
              { color: "rgba(0,0,0,0.16)", location: 0.9 },
              { color: "rgba(0,0,0,0.04)", location: 0.97 },
              { color: "rgba(0,0,0,0)", location: 1 },
            ],
            startPoint: { x: 0.5, y: 0 },
            endPoint: { x: 0.5, y: 1 },
          }} />
        <HStack spacing={8}
          padding={{ leading: 16, trailing: 16, top: topInset + 4, bottom: 8 }}
          frame={{ maxWidth: "infinity", alignment: "leading" }}>
          <Image
            imageUrl="https://huangguoai.com/static/web/images/logo-huangguo.png?v=20261226001"
            resizable frame={{ width: 92, height: 34 }} />
          <Spacer />
          <Button buttonStyle="plain"
            action={props.onExit}
            accessibilityLabel="退出">
            <Text font="subheadline" fontWeight="semibold"
              foregroundStyle="white"
              padding={{ horizontal: 16, vertical: 7 }}
              background="#23232B" clipShape="capsule"
              contentShape="capsule">退出</Text>
          </Button>
        </HStack>
      </ZStack>
    </ZStack>
    }}</GeometryReader>
  </NavigationStack>
}
