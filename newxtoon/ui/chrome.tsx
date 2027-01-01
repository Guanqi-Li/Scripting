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

export function TopGradient({
  height = BAR_HEIGHT,
  grouped = false,
}: {
  height?: number
  grouped?: boolean
}) {
  const dark = useColorScheme() === "dark"
  // grouped 匹配详情页 systemGroupedBackground（浅 #F2F2F7 / 深 #000000）
  const base = dark ? "0,0,0" : grouped ? "242,242,247" : "255,255,255"
  const maskColors = Array.from({ length: 25 }, (_, i) => {
    const x = i / 24
    return `rgba(255,255,255,${(1 - x * x * (3 - 2 * x)).toFixed(3)})`
  })
  const gradient = Array.from({ length: 25 }, (_, i) => {
    const t = i / 24
    const x = Math.min(1, Math.max(0, (t - 0.3) / 0.7))
    const alpha = 0.55 * (1 - x * x * (3 - 2 * x))
    return { color: `rgba(${base},${alpha.toFixed(3)})`, location: t }
  })
  return (
    <ZStack
      alignment="topLeading"
      frame={{ maxWidth: "infinity", height }}
      ignoresSafeArea={{ regions: "container", edges: "top" }}
      allowsHitTesting={false}
    >
      <Rectangle
        frame={{ maxWidth: "infinity", height }}
        fill="ultraThinMaterial"
        mask={
          <Rectangle
            frame={{ maxWidth: "infinity", height }}
            fill={{
              colors: maskColors,
              startPoint: "top",
              endPoint: "bottom",
            }}
          />
        }
        allowsHitTesting={false}
      />
      <Rectangle
        frame={{ maxWidth: "infinity", height }}
        fill={{
          gradient,
          startPoint: { x: 0.5, y: 0 },
          endPoint: { x: 0.5, y: 1 },
        }}
        allowsHitTesting={false}
      />
    </ZStack>
  )
}

export function RootShell({
  title,
  trailing,
  children,
}: {
  title: string
  trailing?: JSX.Element
  children: JSX.Element
}) {
  const dark = useColorScheme() === "dark"
  const base = dark ? "0,0,0" : "255,255,255"
  // 像 Muse 顶栏那样：毛玻璃模糊 + 底色，越往下越淡、栏底全透明。
  // 遮罩逐像素均匀递增透明度；底色上段保持浓度、末段逐像素淡出。
  const maskColors = Array.from({ length: 25 }, (_, i) => {
    const x = i / 24
    return `rgba(255,255,255,${(1 - x * x * (3 - 2 * x)).toFixed(3)})`
  })
  const gradient = Array.from({ length: 25 }, (_, i) => {
    const t = i / 24
    const x = Math.min(1, Math.max(0, (t - 0.3) / 0.7))
    const alpha = 0.95 * (1 - x * x * (3 - 2 * x))
    return { color: `rgba(${base},${alpha.toFixed(3)})`, location: t }
  })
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
          fill="ultraThinMaterial"
          mask={
            <Rectangle
              frame={{ maxWidth: "infinity", height: BAR_HEIGHT }}
              fill={{
                colors: maskColors,
                startPoint: "top",
                endPoint: "bottom",
              }}
            />
          }
          allowsHitTesting={false}
        />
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
            padding={{ horizontal: 16, bottom: 10 }}
            frame={{ maxWidth: "infinity" }}
          >
            <Text font={28} fontWeight="bold">
              {title}
            </Text>
            <Spacer />
            {trailing}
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
