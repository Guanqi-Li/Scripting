// ui/chrome.tsx — UI 层：根页面外壳。隐藏系统导航栏，顶部叠一层渐变羽化，
// 标题靠左纯文字（不加按钮框），× 退出靠右玻璃圆钮；内容从渐变下面滑过去，
// 顶栏左右不再孤零零。参考禁漫天堂的顶栏做法，按本脚本的标题/退出习惯取舍。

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

export const ROOT_TOP_INSET = 104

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
      <Rectangle
        frame={{ maxWidth: "infinity", height: 150 }}
        ignoresSafeArea={{ regions: "container", edges: "top" }}
        fill={{
          gradient: [
            { color: `rgba(${base},0.97)`, location: 0 },
            { color: `rgba(${base},0.82)`, location: 0.55 },
            { color: `rgba(${base},0)`, location: 1 },
          ],
          startPoint: { x: 0.5, y: 0 },
          endPoint: { x: 0.5, y: 1 },
        }}
        allowsHitTesting={false}
      />
      <VStack spacing={0} frame={{ maxWidth: "infinity" }}>
        <HStack
          spacing={16}
          padding={{ horizontal: 16, top: 58, bottom: 8 }}
          frame={{ maxWidth: "infinity" }}
        >
          <Text font="headline" fontWeight="bold">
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
  )
}
