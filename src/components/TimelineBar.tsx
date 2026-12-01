"use client";

import React, { useEffect, useMemo } from "react";
import { Pause, Play, RotateCcw } from "lucide-react";
import { useProjectStore } from "@/store/useProjectStore";
import { useRuntimeStore } from "@/store/useRuntimeStore";
import { cn } from "@/lib/cn";

function formatTime(sec: number): string {
  const s = Math.max(0, sec);
  const mins = Math.floor(s / 60);
  const rem = (s % 60).toFixed(1).padStart(4, "0");
  return `${String(mins).padStart(2, "0")}:${rem}`;
}

export function TimelineBar() {
  const shots = useProjectStore((s) => s.present.shots);
  const selectedShotId = useProjectStore((s) => s.selectedShotId);
  const selectShot = useProjectStore((s) => s.selectShot);

  const isPlaying = useRuntimeStore((s) => s.isPlaying);
  const playheadSec = useRuntimeStore((s) => s.playheadSec);
  const togglePlaying = useRuntimeStore((s) => s.togglePlaying);
  const setIsPlaying = useRuntimeStore((s) => s.setIsPlaying);
  const setPlayheadSec = useRuntimeStore((s) => s.setPlayheadSec);
  const advancePlayhead = useRuntimeStore((s) => s.advancePlayhead);

  const totalDurationSec = useMemo(
    () => shots.reduce((sum, s) => sum + s.durationSec, 0),
    [shots]
  );

  // 高频 requestAnimationFrame 播放驱动（仅触发订阅 playheadSec 的轻量组件）
  useEffect(() => {
    if (!isPlaying) return;
    let rafId = 0;
    let lastTs = performance.now();

    const tick = (now: number) => {
      const dt = (now - lastTs) / 1000;
      lastTs = now;
      advancePlayhead(dt, totalDurationSec);
      rafId = requestAnimationFrame(tick);
    };

    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, [isPlaying, totalDurationSec, advancePlayhead]);

  const progressPct =
    totalDurationSec > 0
      ? Math.min(100, (playheadSec / totalDurationSec) * 100)
      : 0;

  let cursorAcc = 0;

  return (
    <footer className="flex h-20 shrink-0 items-center gap-4 border-t border-zinc-800/90 bg-[#0d1119] px-4">
      {/* 播放控制 */}
      <div className="flex items-center gap-2">
        <button
          type="button"
          onClick={togglePlaying}
          disabled={totalDurationSec === 0}
          title="空格键播放 / 暂停"
          className="flex h-9 w-9 items-center justify-center rounded-full bg-amber-500 text-zinc-950 transition hover:bg-amber-400 disabled:opacity-40"
        >
          {isPlaying ? (
            <Pause className="h-4 w-4 fill-current" />
          ) : (
            <Play className="ml-0.5 h-4 w-4 fill-current" />
          )}
        </button>
        <button
          type="button"
          onClick={() => {
            setIsPlaying(false);
            setPlayheadSec(0);
          }}
          title="回到起点"
          className="rounded-lg border border-zinc-800 p-2 text-zinc-400 transition hover:bg-zinc-800 hover:text-zinc-100"
        >
          <RotateCcw className="h-3.5 w-3.5" />
        </button>
        <div className="min-w-[92px] font-mono text-xs text-zinc-300">
          <span className="text-amber-300">{formatTime(playheadSec)}</span>
          <span className="text-zinc-600"> / </span>
          <span>{formatTime(totalDurationSec)}</span>
        </div>
      </div>

      {/* 可视化比例轨道 */}
      <div className="relative flex flex-1 flex-col gap-1">
        <div className="relative flex h-10 w-full overflow-hidden rounded-lg border border-zinc-800 bg-[#090c12]">
          {shots.map((shot, idx) => {
            const start = cursorAcc;
            cursorAcc += shot.durationSec;
            const widthPct =
              totalDurationSec > 0
                ? (shot.durationSec / totalDurationSec) * 100
                : 0;
            const isSelected = shot.id === selectedShotId;
            const hasAsset = shot.versions.length > 0;

            return (
              <button
                key={shot.id}
                type="button"
                style={{ width: `${widthPct}%` }}
                onClick={() => {
                  selectShot(shot.id);
                  setPlayheadSec(start);
                }}
                className={cn(
                  "flex h-full flex-col justify-center border-r border-zinc-900/90 px-2 text-left transition last:border-r-0",
                  hasAsset
                    ? "bg-emerald-500/15 hover:bg-emerald-500/25"
                    : "bg-zinc-800/60 hover:bg-zinc-800",
                  isSelected && "ring-1 ring-inset ring-amber-400"
                )}
              >
                <span className="truncate text-[10px] font-semibold text-zinc-100">
                  #{idx + 1} {shot.title}
                </span>
                <span className="font-mono text-[9px] text-zinc-400">
                  {shot.durationSec}s · {shot.shotSize}
                </span>
              </button>
            );
          })}

          {/* 播放红线游标 */}
          <div
            style={{ left: `${progressPct}%` }}
            className="pointer-events-none absolute top-0 bottom-0 w-0.5 bg-amber-400 shadow-[0_0_8px_rgba(251,191,36,0.9)]"
          />
        </div>
      </div>
    </footer>
  );
}
