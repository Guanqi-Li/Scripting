// ui/chrome.tsx — UI 层：全屏脚本的顶栏约定。
// 标题靠左、× 退出靠右，两边分开；没有最小化。每个 tab 的根页面都挂同一套 toolbar，
// 不用 navigationTitle（大标题靠下、inline 标题居中，都不符合习惯）。

import { Button, Image, Script, Text } from "scripting"

export function rootToolbar(title: string) {
  return {
    topBarLeading: (
      <Text font="headline" fontWeight="semibold">
        {title}
      </Text>
    ),
    topBarTrailing: (
      <Button accessibilityLabel="退出" action={() => Script.exit()}>
        <Image systemName="xmark" />
      </Button>
    ),
  }
}
