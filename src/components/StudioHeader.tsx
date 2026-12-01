"use client";

import React from "react";
import {
  Clapperboard,
  Coins,
  Download,
  Redo2,
  RotateCcw,
  Undo2,
} from "lucide-react";
import {
  exportProjectToMarkdown,
  triggerTextDownload,
} from "@/lib/export-script";
import { useProjectStore } from "@/store/useProjectStore";
import { useRuntimeStore } from "@/store/useRuntimeStore";
import type { AspectRatio } from "@/types/studio";
import { cn } from "@/lib/cn";

const RATIOS: AspectRatio[] = ["9:16", "16:9", "1:1"];

export function StudioHeader() {
  const present = useProjectStore((s) => s.present);
  const projectTitle = present.projectTitle;
  const aspectRatio = present.aspectRatio;
  const creditBudget = present.creditBudget;
  const pastLen = useProjectStore((s) => s.past.length);
  const futureLen = useProjectStore((s) => s.future.length);
  const getSpentCredits = useProjectStore((s) => s.getSpentCredits);
  const setProjectTitle = useProjectStore((s) => s.setProjectTitle);
  const setAspectRatio = useProjectStore((s) => s.setAspectRatio);
  const setCreditBudget = useProjectStore((s) => s.setCreditBudget);
  const undo = useProjectStore((s) => s.undo);
  const redo = useProjectStore((s) => s.redo);
  const resetProject = useProjectStore((s) => s.resetProject);

  const engineMode = useRuntimeStore((s) => s.engineMode);
  const spent = getSpentCredits();
  const isNearLimit = spent >= creditBudget * 0.8;

  return (
    <header className="flex h-13 shrink-0 items-center justify-between gap-3 border-b border-zinc-800/90 bg-[#0d1119] px-4">
      {/* 品牌与项目标题 */}
      <div className="flex min-w-0 items-center gap-3">
        <div className="flex items-center gap-2">
          <div className="flex h-7 w-7 items-center justify-center rounded-lg bg-amber-500/20 text-amber-400">
            <Clapperboard className="h-4 w-4" />
          </div>
          <span className="hidden text-xs font-bold tracking-wide text-zinc-100 sm:inline">
            AI Storyboard Studio
          </span>
        </div>

        <span className="text-zinc-700">/</span>

        <input
          value={projectTitle}
          onChange={(e) => setProjectTitle(e.target.value)}
          className="w-44 truncate rounded-md border border-transparent bg-transparent px-1.5 py-1 text-xs font-medium text-zinc-200 hover:border-zinc-800 focus:border-amber-500/60 focus:bg-[#0a0d13] focus:outline-none sm:w-56"
        />

        <span className="hidden rounded-full border border-zinc-800 bg-zinc-900 px-2 py-0.5 font-mono text-[10px] text-zinc-400 md:inline">
          {engineMode === "live" ? "LIVE LLM" : "ZERO-KEY DEMO STREAM"}
        </span>
      </div>

      {/* 中央画幅切换 + Undo / Redo */}
      <div className="flex items-center gap-2">
        <div className="hidden items-center rounded-lg border border-zinc-800 bg-[#0a0d13] p-0.5 lg:flex">
          {RATIOS.map((r) => (
            <button
              key={r}
              type="button"
              onClick={() => setAspectRatio(r)}
              className={cn(
                "rounded-md px-2 py-0.5 font-mono text-[11px] transition",
                aspectRatio === r
                  ? "bg-zinc-800 font-semibold text-amber-300"
                  : "text-zinc-500 hover:text-zinc-300"
              )}
            >
              {r}
            </button>
          ))}
        </div>

        <div className="flex items-center gap-1 rounded-lg border border-zinc-800 bg-[#0a0d13] p-0.5">
          <button
            type="button"
            disabled={pastLen === 0}
            onClick={undo}
            title="撤销（Cmd+Z）"
            className="inline-flex items-center gap-1 rounded-md px-2 py-1 text-[11px] text-zinc-300 transition hover:bg-zinc-800 disabled:opacity-35"
          >
            <Undo2 className="h-3.5 w-3.5" />
            <span className="hidden font-mono text-[10px] sm:inline">
              {pastLen}
            </span>
          </button>
          <button
            type="button"
            disabled={futureLen === 0}
            onClick={redo}
            title="重做（Cmd+Shift+Z）"
            className="inline-flex items-center gap-1 rounded-md px-2 py-1 text-[11px] text-zinc-300 transition hover:bg-zinc-800 disabled:opacity-35"
          >
            <Redo2 className="h-3.5 w-3.5" />
            <span className="hidden font-mono text-[10px] sm:inline">
              {futureLen}
            </span>
          </button>
        </div>

        {/* 积分预算守卫 */}
        <div
          className={cn(
            "flex items-center gap-1.5 rounded-lg border px-2.5 py-1 text-[11px]",
            isNearLimit
              ? "border-amber-500/50 bg-amber-500/10 text-amber-200"
              : "border-zinc-800 bg-[#0a0d13] text-zinc-300"
          )}
        >
          <Coins className="h-3.5 w-3.5 text-amber-400" />
          <span className="font-mono">
            已用 {spent} / 预算
          </span>
          <input
            type="number"
            min={5}
            max={500}
            value={creditBudget}
            onChange={(e) => setCreditBudget(Number(e.target.value) || 20)}
            title="单项目积分预算上限守卫"
            className="w-11 rounded bg-zinc-900 px-1 py-0.5 text-center font-mono text-[11px] text-amber-300 focus:outline-none"
          />
        </div>

        <button
          type="button"
          onClick={() => {
            const md = exportProjectToMarkdown(present);
            triggerTextDownload(
              `${projectTitle.replace(/[\\/:*?"<>|]/g, "_")}.md`,
              md,
              "text/markdown;charset=utf-8"
            );
          }}
          title="一键导出 Markdown 分镜脚本"
          className="inline-flex items-center gap-1 rounded-lg border border-zinc-800 bg-zinc-900 px-2.5 py-1 text-[11px] font-medium text-zinc-200 transition hover:border-emerald-500/50 hover:text-emerald-300"
        >
          <Download className="h-3.5 w-3.5" />
          <span className="hidden md:inline">导出脚本</span>
        </button>

        <button
          type="button"
          onClick={resetProject}
          title="重置示例工程"
          className="rounded-lg border border-zinc-800 p-1.5 text-zinc-400 transition hover:bg-zinc-800 hover:text-zinc-100"
        >
          <RotateCcw className="h-3.5 w-3.5" />
        </button>
      </div>
    </header>
  );
}
