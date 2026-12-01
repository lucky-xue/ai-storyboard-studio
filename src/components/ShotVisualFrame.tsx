"use client";

import React, { useEffect, useRef } from "react";
import { AlertTriangle, Film, Loader2, Play, Sparkles } from "lucide-react";
import type {
  AspectRatio,
  CharacterAnchor,
  StoryboardShot,
} from "@/types/studio";
import { cn } from "@/lib/cn";

interface ShotVisualFrameProps {
  shot: StoryboardShot;
  characters: CharacterAnchor[];
  aspectRatio: AspectRatio;
  compact?: boolean;
  showSubtitle?: boolean;
  isPlaying?: boolean;
  singleShotMode?: boolean;
  localOffsetSec?: number;
  muted?: boolean;
  onTogglePlay?: () => void;
}

export const ShotVisualFrame = React.memo(function ShotVisualFrame({
  shot,
  characters,
  aspectRatio,
  compact = false,
  showSubtitle = false,
  isPlaying = false,
  singleShotMode = false,
  localOffsetSec = 0,
  muted = true,
  onTogglePlay,
}: ShotVisualFrameProps) {
  const videoRef = useRef<HTMLVideoElement | null>(null);

  const activeVersion =
    shot.versions.find((v) => v.versionId === shot.activeVersionId) ??
    shot.versions[shot.versions.length - 1] ??
    null;

  const hasRealVideo =
    activeVersion?.mediaType === "video" && Boolean(activeVersion.mediaUrl);
  const hasRealImage =
    activeVersion?.mediaType === "image" && Boolean(activeVersion.mediaUrl);

  const clipStart = activeVersion?.clipStartSec ?? 0;

  // 同步真实 <video> 元素的播放态与时间轴精确跳转（带 0.35s 漂移阈值防止 60fps 抖动寻址）
  useEffect(() => {
    const video = videoRef.current;
    if (!video || !hasRealVideo) return;

    const targetTime = clipStart + (compact ? 0 : localOffsetSec);

    const syncTime = () => {
      if (singleShotMode && isPlaying) {
        // 单镜试播模式下，如果当前游标不在本镜头区间内，归位到本镜起点
        if (
          video.currentTime < clipStart ||
          video.currentTime >= clipStart + shot.durationSec
        ) {
          try {
            video.currentTime = clipStart;
          } catch {
            // ignore before metadata loaded
          }
        }
        return;
      }

      if (Math.abs(video.currentTime - targetTime) > (isPlaying ? 0.45 : 0.12)) {
        try {
          video.currentTime = targetTime;
        } catch {
          // ignore before metadata loaded
        }
      }
    };

    if (video.readyState >= 1) {
      syncTime();
    } else {
      video.addEventListener("loadedmetadata", syncTime, { once: true });
    }

    if (!compact && isPlaying) {
      void video.play().catch(() => {
        // autoplay policy fallback
      });
    } else {
      video.pause();
    }

    return () => {
      video.removeEventListener("loadedmetadata", syncTime);
    };
  }, [
    hasRealVideo,
    clipStart,
    shot.durationSec,
    localOffsetSec,
    isPlaying,
    singleShotMode,
    compact,
    activeVersion?.mediaUrl,
  ]);

  const handleVideoTimeUpdate = () => {
    if (!singleShotMode || !isPlaying) return;
    const video = videoRef.current;
    if (!video) return;
    const endSec = clipStart + shot.durationSec;
    if (video.currentTime >= endSec) {
      video.currentTime = clipStart;
    }
  };

  const boundChars = characters.filter((c) => shot.characterIds.includes(c.id));

  const bgStyle: React.CSSProperties =
    hasRealVideo || hasRealImage
      ? { backgroundColor: "#06080d" }
      : activeVersion
        ? {
            backgroundImage: `radial-gradient(circle at 28% 24%, ${activeVersion.palette[2]}55 0%, transparent 52%), linear-gradient(140deg, ${activeVersion.palette[0]} 0%, ${activeVersion.palette[1]} 65%, #090c12 100%)`,
          }
        : {
            backgroundImage:
              "linear-gradient(140deg, #121722 0%, #171e2c 55%, #0c1018 100%)",
          };

  const ratioHint =
    aspectRatio === "9:16"
      ? "竖屏 9:16"
      : aspectRatio === "16:9"
        ? "横屏 16:9"
        : "方屏 1:1";

  const isBusy =
    shot.taskStatus === "generating" || shot.taskStatus === "queued";

  return (
    <div
      style={bgStyle}
      className={cn(
        "relative overflow-hidden rounded-lg border border-zinc-800/90 select-none",
        compact ? "h-28 w-full" : "h-full min-h-[210px] w-full"
      )}
    >
      {/* 真实视频 / 图片渲染层 */}
      {!isBusy && shot.taskStatus !== "failed" && hasRealVideo && activeVersion?.mediaUrl && (
        <div
          onClick={!compact ? onTogglePlay : undefined}
          className={cn("relative h-full w-full", !compact && onTogglePlay && "cursor-pointer")}
        >
          <video
            ref={videoRef}
            src={activeVersion.mediaUrl}
            playsInline
            preload="metadata"
            muted={compact || muted}
            onTimeUpdate={handleVideoTimeUpdate}
            className={cn(
              "h-full w-full",
              compact ? "object-cover" : "object-contain bg-black"
            )}
          />
          {!compact && onTogglePlay && !isPlaying && (
            <div className="pointer-events-none absolute inset-0 flex items-center justify-center bg-black/20 transition">
              <div className="flex h-11 w-11 items-center justify-center rounded-full bg-amber-500/90 text-zinc-950 shadow-lg">
                <Play className="ml-0.5 h-5 w-5 fill-current" />
              </div>
            </div>
          )}
        </div>
      )}

      {!isBusy && shot.taskStatus !== "failed" && hasRealImage && activeVersion?.mediaUrl && (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={activeVersion.mediaUrl}
          alt={shot.title}
          className={cn(
            "h-full w-full",
            compact ? "object-cover" : "object-contain bg-black"
          )}
        />
      )}

      {/* 电影三分构图参考线 */}
      <div className="pointer-events-none absolute inset-0 opacity-20">
        <div className="absolute top-1/3 right-0 left-0 h-px bg-white/30" />
        <div className="absolute top-2/3 right-0 left-0 h-px bg-white/30" />
        <div className="absolute top-0 bottom-0 left-1/3 w-px bg-white/30" />
        <div className="absolute top-0 bottom-0 left-2/3 w-px bg-white/30" />
      </div>

      {/* 顶部镜头参数角标 */}
      <div className="absolute top-2 right-2 left-2 z-10 flex items-center justify-between gap-1 text-[10px]">
        <span className="rounded bg-black/65 px-1.5 py-0.5 font-medium text-zinc-100 backdrop-blur-sm">
          {shot.shotSize} · {shot.cameraMove}
        </span>
        <span className="rounded bg-black/65 px-1.5 py-0.5 font-mono text-amber-300 backdrop-blur-sm">
          {shot.durationSec}s {!compact && `· ${ratioHint}`}
        </span>
      </div>

      {/* 无真实媒体时的中央状态 / 占位层 */}
      {(isBusy ||
        shot.taskStatus === "failed" ||
        (!hasRealVideo && !hasRealImage)) && (
        <div className="flex h-full flex-col items-center justify-center px-3 text-center">
          {isBusy ? (
            <div className="flex flex-col items-center gap-1.5">
              <Loader2 className="h-5 w-5 animate-spin text-amber-400" />
              <span className="text-[11px] font-medium text-amber-200">
                {shot.taskStatus === "queued"
                  ? "任务排队中..."
                  : "AI 渲染镜头素材中..."}
              </span>
            </div>
          ) : shot.taskStatus === "failed" ? (
            <div className="flex flex-col items-center gap-1 text-rose-300">
              <AlertTriangle className="h-5 w-5 text-rose-400" />
              <span className="text-[11px] font-medium">
                生成失败 · 支持单镜头重试
              </span>
            </div>
          ) : activeVersion ? (
            <div className="flex flex-col items-center gap-1.5">
              <div className="flex items-center gap-1.5">
                {boundChars.length > 0 ? (
                  boundChars.map((ch) => (
                    <span
                      key={ch.id}
                      className={cn(
                        "inline-flex items-center gap-1 rounded-full border border-white/15 bg-black/45 px-2 py-0.5 backdrop-blur-sm",
                        compact ? "text-[11px]" : "text-xs"
                      )}
                    >
                      <span>{ch.emoji}</span>
                      <span className="font-medium text-zinc-100">
                        {ch.name}
                      </span>
                    </span>
                  ))
                ) : (
                  <Film className="h-5 w-5 text-zinc-300/80" />
                )}
              </div>
              {!compact && (
                <p className="line-clamp-2 max-w-md text-xs text-zinc-100/90 drop-shadow">
                  {shot.visualPrompt}
                </p>
              )}
              <span className="inline-flex items-center gap-1 rounded bg-black/45 px-1.5 py-0.5 font-mono text-[10px] text-emerald-300 backdrop-blur-sm">
                <Sparkles className="h-2.5 w-2.5" />
                {activeVersion.label} · seed:{activeVersion.seed}
              </span>
            </div>
          ) : (
            <div className="flex flex-col items-center gap-1 text-zinc-400">
              <Film className="h-4 w-4 text-zinc-500" />
              <span className="text-[11px]">
                待生成素材 · 可在右侧生成或上传实拍视频
              </span>
            </div>
          )}
        </div>
      )}

      {/* 真实媒体的左下角版本标签 */}
      {!isBusy &&
        shot.taskStatus !== "failed" &&
        (hasRealVideo || hasRealImage) &&
        activeVersion &&
        !showSubtitle && (
          <div className="absolute bottom-1.5 left-2 z-10 inline-flex items-center gap-1 rounded bg-black/65 px-1.5 py-0.5 font-mono text-[10px] text-emerald-300 backdrop-blur-sm">
            <Sparkles className="h-2.5 w-2.5" />
            {activeVersion.label}
          </div>
        )}

      {/* 预演台字幕条 */}
      {showSubtitle && shot.dialogue && (
        <div className="absolute right-3 bottom-2.5 left-3 z-10 rounded-md bg-black/75 px-3 py-1.5 text-center text-xs font-medium text-white backdrop-blur-sm">
          {shot.dialogue}
        </div>
      )}
    </div>
  );
});
