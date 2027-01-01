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
const BAR_HEIGHT = 104

export function RootShell({
  title,
  children,
}: {
  title: string
  children: JSX.Element
}) {
  const dark = useColorScheme() === "dark"
  const base = dark ? "0,0,0" : "255,255,255"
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
            gradient: [
              { color: `rgba(${base},0.98)`, location: 0 },
              { color: `rgba(${base},0.96)`, location: 0.45 },
              { color: `rgba(${base},0.90)`, location: 0.68 },
              { color: `rgba(${base},0.76)`, location: 0.82 },
              { color: `rgba(${base},0.52)`, location: 0.92 },
              { color: `rgba(${base},0.24)`, location: 0.98 },
              { color: `rgba(${base},0)`, location: 1 },
            ],
            startPoint: { x: 0.5, y: 0 },
            endPoint: { x: 0.5, y: 1 },
          }}
          allowsHitTesting={false}
        />
        <VStack spacing={0} frame={{ maxWidth: "infinity", height: BAR_HEIGHT }}>
          <Spacer />
          <HStack
            spacing={16}
            padding={{ horizontal: 16, bottom: 10 }}
            frame={{ maxWidth: "infinity" }}
          >
            <Text font={24} fontWeight="bold">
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
