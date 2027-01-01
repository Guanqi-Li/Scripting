// ui/chrome.tsx — UI 层：根页面外壳。隐藏系统导航栏，顶部是一条顶栏：
// 只做透明度渐变（不加模糊），渐变在栏内部收尾、最底下一两个像素全透明；
// 大标题靠左纯文字，× 退出靠右玻璃圆钮。内容从栏下面滑过。

import {
  Button,
  HStack,
  Image,
  Rectangle,
  Script,
  Spacer,
  Text,
  VStack,
  ZStack,
  useColorScheme,
} from "scripting"

export const ROOT_TOP_INSET = 112
const BAR_HEIGHT = 136

export function RootShell({
  title,
  children,
}: {
  title: string
  children: JSX.Element
}) {
  const dark = useColorScheme() === "dark"
  const base = dark ? "0,0,0" : "255,255,255"
  // 透明度从上到下平均铺开：21 个等距停靠点、alpha 线性 1 -> 0，
  // 不在某一段陡降，避免出现分界线。
  const gradient = Array.from({ length: 21 }, (_, i) => ({
    color: `rgba(${base},${(1 - i / 20).toFixed(3)})`,
    location: i / 20,
  }))
  return (
    <ZStack
      alignment="topLeading"
      frame={{ maxWidth: "infinity", maxHeight: "infinity" }}
      ignoresSafeArea={{ regions: "container", edges: "top" }}
      background="systemBackground"
      navigationBarVisibility="hidden"
    >
      {children}
      <ZStack
        alignment="topLeading"
        frame={{ maxWidth: "infinity", height: BAR_HEIGHT }}
        ignoresSafeArea={{ regions: "container", edges: "top" }}
      >
        <Rectangle
          frame={{ maxWidth: "infinity", height: BAR_HEIGHT }}
          fill={{
            gradient,
            startPoint: { x: 0.5, y: 0 },
            endPoint: { x: 0.5, y: 1 },
          }}
          allowsHitTesting={false}
        />
        <VStack spacing={0} frame={{ maxWidth: "infinity", height: BAR_HEIGHT }}>
          <Spacer />
          <HStack
            spacing={16}
            padding={{ horizontal: 16, bottom: 42 }}
            frame={{ maxWidth: "infinity" }}
          >
            <Text font={28} fontWeight="bold">
              {title}
            </Text>
            <Spacer />
            <Button
              accessibilityLabel="退出"
              buttonStyle="plain"
              action={() => Script.exit()}
            >
              <Image
                systemName="xmark"
                font="subheadline"
                frame={{ width: 38, height: 38 }}
                glassEffect
              />
            </Button>
          </HStack>
        </VStack>
      </ZStack>
    </ZStack>
  )
}
