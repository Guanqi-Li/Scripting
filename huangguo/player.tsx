// Legacy UI module (kept at its original path): fullscreen player
// view. Session state/logic lives in services/player-session.ts,
// presentation/orientation scheduling in app/player-actions.tsx,
// controls in ui/components/player/. This file only renders the
// session contract and forwards intent via callbacks.

import {
  AVPlayerView, Button, GeometryReader, HStack, Image,
  Spacer, Text, VStack, ZStack, useObservable,
} from "scripting"
import type { PlayerSessionContract } from "./domain/player"
import { AirPlayPanel } from "./ui/components/player/AirPlayPanel"
import { CenterOverlay } from "./ui/components/player/CenterOverlay"
import { EpisodeSheet } from "./ui/components/player/EpisodeSheet"
import { GestureLayer } from "./ui/components/player/GestureLayer"
import {
  CenterIconButton, PlayerIconButton,
} from "./ui/components/player/PlayerButtons"
import { ProgressRow } from "./ui/components/player/ProgressRow"
import { SpeedPanel } from "./ui/components/player/SpeedPanel"
import { animate } from "./ui/animation"
import { Pressable } from "./ui/components/Pressable"
import { useSession } from "./ui/components/player/use-session"

export function FullscreenPlayerView({ session, onDismiss }: {
  session: PlayerSessionContract
  onDismiss: () => void
}) {
  useSession(session)
  const pipStatus = useObservable()
  const sheetPresented = useObservable(false)
  const panelPresented = useObservable(false)
  const airplaySheet = useObservable(false)
  const airplayPanel = useObservable(false)
  const speedSheet = useObservable(false)
  const speedPanel = useObservable(false)
  const episode = session.currentEpisode

  // 全屏方向按视频本身：拉流/就绪时已从本地读好尺寸并缓存，进全屏
  // 直接用；竖视频竖屏、横视频横屏。极端情况下还没拿到就先不锁
  // （横竖都行），尺寸一到立刻转过来，哪怕已在全屏里。切集同理。
  // 退出先强制竖屏把详情页转回来，再延迟恢复用户配置。
  const orientationPortrait = session.orientationPortrait
  // 系统给的安全区都不同，读出来加小边距即可。GeometryReader 在
  // ignoresSafeArea 的 ZStack 外层读，拿到的是真实安全区。
  // 横屏取 max(原间距, 安全区+边距)，避开左右刘海/Home 条且观感接近原样；
  // 拿不到安全区时回退基础边距。
  return <GeometryReader>{(proxy: any) => {
    const insets = proxy?.safeAreaInsets
    const hasInsets = !!insets
      && [insets.top, insets.bottom, insets.leading, insets.trailing]
        .every(value => typeof value === "number" && isFinite(value))
    const margin = 8
    const topPadding = hasInsets
      ? (orientationPortrait
        ? insets.top + margin
        : Math.max(14, insets.top + margin))
      : 14
    const bottomPadding = hasInsets
      ? (orientationPortrait
        ? insets.bottom + margin
        : Math.max(14, insets.bottom + margin))
      : 14
    const topLeading = hasInsets
      ? Math.max(16, insets.leading + margin) : 16
    const topTrailing = hasInsets
      ? Math.max(16, insets.trailing + margin) : 16
    const bottomLeading = hasInsets
      ? Math.max(20, insets.leading + margin) : 20
    const bottomTrailing = hasInsets
      ? Math.max(20, insets.trailing + margin) : 20
    return <ZStack frame={{ maxWidth: "infinity", maxHeight: "infinity" }}
      background="black" ignoresSafeArea>
    {session.player
      ? <AVPlayerView player={session.player} pipStatus={pipStatus}
          renderingMode="layer" videoGravity="resizeAspect"
          frame={{ maxWidth: "infinity", maxHeight: "infinity" }} />
      : null}
    <GestureLayer session={session} fullscreen />
    <CenterOverlay session={session} fullscreen onPlay={() => session.refetch()} />
    {session.speed2
      ? <VStack frame={{ maxWidth: "infinity", maxHeight: "infinity", alignment: "top" }}
          padding={{ top: topPadding + 40 }}>
          <Text font="subheadline" foregroundStyle="white"
            padding={{ horizontal: 14, vertical: 7 }}
            background="rgba(0,0,0,0.55)" clipShape="capsule">2倍速</Text>
        </VStack>
      : null}
    {session.error
      ? <VStack frame={{ maxWidth: "infinity", maxHeight: "infinity", alignment: "top" }}
          padding={{ top: topPadding + 40 }}>
          <Text font="subheadline" foregroundStyle="white"
            padding={{ horizontal: 14, vertical: 7 }}
            background="rgba(0,0,0,0.55)" clipShape="capsule">{session.error}</Text>
        </VStack>
      : null}
    {session.controls
      ? <VStack spacing={0}
          frame={{ maxWidth: "infinity", maxHeight: "infinity" }}>
          <HStack spacing={4} padding={{ leading: topLeading, trailing: topTrailing, top: topPadding, bottom: 8 }}
              frame={{ maxWidth: "infinity", alignment: "leading" }}>
            <PlayerIconButton icon="xmark" size={20} hitSize={64}
              action={onDismiss} />
            <Spacer />
            <VStack spacing={2} alignment="center">
              <Text font="headline" foregroundStyle="white" lineLimit={1}
                shadow={{ color: "rgba(0,0,0,0.85)", radius: 4, x: 0, y: 1 }}>
                {session.title}
              </Text>
              {episode
                ? <Text font="caption" foregroundStyle="rgba(255,255,255,0.75)"
                    shadow={{ color: "rgba(0,0,0,0.85)", radius: 4, x: 0, y: 1 }}>
                    {"第" + episode.no + "集"}
                  </Text>
                : null}
            </VStack>
            <Spacer />
            <Button buttonStyle="plain" action={() => session.refetch()}>
              <HStack spacing={4} padding={{ horizontal: 14, vertical: 8 }}
                  background="rgba(255,255,255,0.16)" clipShape="capsule"
                  contentShape="capsule">
                <Image systemName="arrow.counterclockwise" font={16}
                  foregroundStyle="white" />
                <Text font="subheadline" foregroundStyle="white">重新加载</Text>
              </HStack>
            </Button>
          </HStack>
          <Spacer />
          {session.phase === "ready"
            ? <HStack spacing={36}
                frame={{ maxWidth: "infinity", alignment: "center" }}>
                <CenterIconButton icon="gobackward.15" size={28}
                  diameter={64} action={() => session.seekBy(-15)} />
                <CenterIconButton
                  icon={session.playing ? "pause.fill" : "play.fill"}
                  size={40} diameter={80}
                  action={() => session.togglePlay()} />
                <CenterIconButton icon="goforward.15" size={28}
                  diameter={64} action={() => session.seekBy(15)} />
              </HStack>
            : null}
          <Spacer />
          <VStack spacing={14} padding={{ leading: bottomLeading, trailing: bottomTrailing, top: 8, bottom: bottomPadding }}>
            <HStack spacing={10} frame={{ maxWidth: "infinity" }}>
              <Pressable cornerRadius={999}
                  frame={{ maxWidth: "infinity" }}
                  action={() => {
                    if (!session.episodes.length) return
                    session.setPanelOpen(true)
                    // 竖屏底部 sheet 从下往上推；横屏改右侧面板
                    // 从右往左推，底部 sheet 在横屏会占满整屏。
                    if (orientationPortrait === false) {
                      animate(() => panelPresented.setValue(true))
                    } else {
                      sheetPresented.setValue(true)
                    }
                  }}
                  sheet={{
                    isPresented: sheetPresented.value,
                    onChanged: (presented: boolean) => {
                      sheetPresented.setValue(presented)
                      if (!presented) {
                        session.setPanelOpen(false)
                        session.showControls()
                      }
                    },
                    content: <EpisodeSheet session={session}
                      onClose={() => sheetPresented.setValue(false)} />,
                  }}>
                <Text font="subheadline" foregroundStyle="white"
                  padding={{ horizontal: 16, vertical: 11 }}
                  frame={{ maxWidth: "infinity", alignment: "center" }}
                  background="rgba(255,255,255,0.16)" clipShape="capsule"
                  contentShape="capsule"
                  opacity={session.episodes.length ? 1 : 0.35}>选集</Text>
              </Pressable>
              {/* 倍速用自己的面板不用系统 Menu：Menu 没有打开/关闭
                  回调，选的时候状态栏 3 秒就全收了（真机反馈）。
                  自己的面板打开期间不自动收回，选完/收起后
                  再等 3 秒收。 */}
              <Pressable cornerRadius={999}
                  frame={{ maxWidth: "infinity" }}
                  action={() => {
                    session.setPanelOpen(true)
                    if (orientationPortrait === false) {
                      animate(() => speedPanel.setValue(true))
                    } else {
                      speedSheet.setValue(true)
                    }
                  }}
                  sheet={{
                    isPresented: speedSheet.value,
                    onChanged: (presented: boolean) => {
                      speedSheet.setValue(presented)
                      if (!presented) {
                        session.setPanelOpen(false)
                        session.showControls()
                      }
                    },
                    content: <SpeedPanel session={session}
                      onClose={() => speedSheet.setValue(false)} />,
                  }}>
                <Text font="subheadline" foregroundStyle="white"
                  padding={{ horizontal: 16, vertical: 11 }}
                  frame={{ maxWidth: "infinity", alignment: "center" }}
                  background="rgba(255,255,255,0.16)" clipShape="capsule"
                  contentShape="capsule">
                  {`倍速 ${session.speed}x`}
                </Text>
              </Pressable>
              {/* 投屏入口是自己的面板：竖屏底部 sheet 从下往上推，
                  横屏右侧半框从右往左推；面板里嵌系统 AirPlay
                  按钮点开设备菜单。系统菜单本身改不了位置。 */}
              <Pressable cornerRadius={999}
                  frame={{ maxWidth: "infinity" }}
                  action={() => {
                    session.setPanelOpen(true)
                    if (orientationPortrait === false) {
                      animate(() => airplayPanel.setValue(true))
                    } else {
                      airplaySheet.setValue(true)
                    }
                  }}
                  sheet={{
                    isPresented: airplaySheet.value,
                    onChanged: (presented: boolean) => {
                      airplaySheet.setValue(presented)
                      if (!presented) {
                        session.setPanelOpen(false)
                        session.showControls()
                      }
                    },
                    content: <AirPlayPanel />,
                  }}>
                <HStack spacing={4} padding={{ horizontal: 16, vertical: 11 }}
                    frame={{ maxWidth: "infinity", alignment: "center" }}
                    background="rgba(255,255,255,0.16)" clipShape="capsule"
                    contentShape="capsule">
                  <Image systemName="airplayvideo" font={15}
                    foregroundStyle="white" />
                  <Text font="subheadline" foregroundStyle="white">投屏</Text>
                </HStack>
              </Pressable>
            </HStack>
            <ProgressRow session={session} showNext />
          </VStack>
        </VStack>
      : null}
    {orientationPortrait === false
      ? <HStack spacing={0}
          frame={{ maxWidth: "infinity", maxHeight: "infinity" }}>
          {/* 点面板外的视频区域自动缩回，不必点关闭按钮。 */}
          <ZStack
              frame={{ maxWidth: "infinity", maxHeight: "infinity" }}
              background={panelPresented.value || airplayPanel.value || speedPanel.value
                ? "rgba(0,0,0,0.35)" : "rgba(0,0,0,0)"}
              contentShape="rect"
              allowsHitTesting={panelPresented.value || airplayPanel.value || speedPanel.value}
              onTapGesture={() => {
                animate(() => {
                  panelPresented.setValue(false)
                  airplayPanel.setValue(false)
                  speedPanel.setValue(false)
                })
                session.setPanelOpen(false)
                session.showControls()
              }} />
          <VStack spacing={0}
              padding={{ top: 12, bottom: 12, trailing: 12 }}
              frame={{ width: 400, maxHeight: "infinity" }}
              offset={{
                // 关时推到 440：400 时液态玻璃边缘在右屏边露一条。
                x: panelPresented.value || airplayPanel.value ||
                  speedPanel.value ? 0 : 440,
                y: 0,
              }}>
            {speedPanel.value
              ? <SpeedPanel session={session} side
                  onClose={() => {
                    animate(() => speedPanel.setValue(false))
                    session.setPanelOpen(false)
                    session.showControls()
                  }} />
              : airplayPanel.value
              ? <AirPlayPanel side />
              : <EpisodeSheet session={session} side
                  onClose={() => {
                    animate(() => panelPresented.setValue(false))
                    session.setPanelOpen(false)
                    session.showControls()
                  }} />}
          </VStack>
        </HStack>
      : null}
    </ZStack>
  }}</GeometryReader>
}

