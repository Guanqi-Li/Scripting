// App container: detail page wiring (controller + push state).
// 退出走 dismiss 关闭整个呈现界面，入口 finally 再 Script.exit；
// 界面还呈现着时直接 Script.exit 点了没反应（真机反馈）。

import { Navigation } from "scripting"
import type { VideoItem } from "../../domain/types"
import { imageLoader } from "../../services/image-loader"
import { DetailView } from "../../ui/pages/DetailView"
import { useDetailController } from "../use-detail-controller"
import { usePushState } from "../navigation"
import { PushContent } from "./PushContent"

export function DetailPage({ initial }: { initial: VideoItem }) {
  const dismiss = Navigation.useDismiss()
  const pushState = usePushState()
  const state = useDetailController(initial)
  return <DetailView
    {...state}
    initial={initial}
    loader={imageLoader}
    pushPresented={pushState.pushPresented}
    onPushPresentedChange={pushState.onPushPresentedChange}
    pushContent={<PushContent push={pushState.push} />}
    onPush={pushState.onPush}
    onExit={() => dismiss()}
  />
}
