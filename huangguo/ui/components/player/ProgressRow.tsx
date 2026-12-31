// UI only: playback progress bar with scrub gesture.
// Scrub state lives on the session contract; this only renders
// and forwards touch intent.

import {
  GeometryReader, HStack, Rectangle, Text, ZStack,
} from "scripting"
import { formatPlayerTime } from "../../../domain/format"
import type { PlayerSessionContract } from "../../../domain/player"
import { PlayerIconButton } from "./PlayerButtons"

export function ProgressRow({ session, compact, showNext }: {
  session: PlayerSessionContract; compact?: boolean; showNext?: boolean
}) {
  const index = session.episodeIndex
  const nextEpisode = index >= 0 ? session.episodes[index + 1] : undefined
  const hasNext = !!nextEpisode && !nextEpisode.locked
  const duration = session.duration > 0 ? session.duration : 1
  const value = Math.min(
    session.scrubbing ? session.scrubValue : session.current, duration)
  return <HStack spacing={8} frame={{ maxWidth: "infinity" }}>
    {showNext
      ? <PlayerIconButton icon="forward.end.fill" size={20}
          disabled={!hasNext}
          action={() => { if (hasNext) session.stepEpisode(1) }} />
      : null}
    <Text font={13} foregroundStyle="white"
      shadow={{ color: "rgba(0,0,0,0.85)", radius: 4, x: 0, y: 1 }}>
      {formatPlayerTime(session.scrubbing ? session.scrubValue : session.current)}
    </Text>
    <GeometryReader frame={{ maxWidth: "infinity", height: 28 }}>
      {(proxy: { size: { width: number } }) => {
        const width = Math.max(proxy.size.width, 1)
        const ratio = Math.min(Math.max(value / duration, 0), 1)
        return <ZStack alignment="leading"
          frame={{ width, height: 28 }}
          onTouchGesture={{
            onEvent: (event: {
              phase: string
              location: { x: number; y: number }
            }) => {
              const next = Math.min(Math.max(
                event.location.x / width, 0), 1) * duration
              if (event.phase === "began" || event.phase === "moved") {
                session.scrubbing = true
                session.controls = true
                session.scrubValue = next
                session.notify()
              } else if (event.phase === "ended") {
                session.scrubbing = false
                session.seekTo(next)
                session.showControls()
                session.notify()
              } else if (event.phase === "cancelled") {
                session.scrubbing = false
                session.notify()
              }
            },
          }}>
          <Rectangle fill="rgba(255,255,255,0.35)"
            frame={{ width, height: 4 }}
            clipShape={{ type: "rect", cornerRadius: 2, style: "continuous" }} />
          <Rectangle fill="#FF2E4D"
            frame={{ width: width * ratio, height: 4 }}
            clipShape={{ type: "rect", cornerRadius: 2, style: "continuous" }} />
          <Rectangle fill="white"
            frame={{ width: 12, height: 12 }} clipShape="circle"
            offset={{ x: width * ratio - 6, y: 0 }} />
          {session.scrubbing
            ? <Text font={13} fontWeight="semibold" foregroundStyle="white"
                padding={{ horizontal: 8, vertical: 3 }}
                background="rgba(20,20,26,0.9)"
                clipShape={{ type: "rect", cornerRadius: 6, style: "continuous" }}
                offset={{
                  x: Math.min(Math.max(width * ratio - 24, 0), width - 48),
                  y: -30,
                }}>
                {formatPlayerTime(session.scrubValue)}
              </Text>
            : null}
        </ZStack>
      }}
    </GeometryReader>
    <Text font={13} foregroundStyle="white"
      shadow={{ color: "rgba(0,0,0,0.85)", radius: 4, x: 0, y: 1 }}>
      {session.duration > 0 ? formatPlayerTime(session.duration) : "--:--"}
    </Text>
    {compact ? null : null}
  </HStack>
}

/** 画面上的手势层：小窗和全屏一样，单击显隐控件、双击播放/暂停；
 *  全屏另有长按 2 倍速。单击延迟判定，避免双击时先闪两次控件显隐。 */
