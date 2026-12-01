"use client";

import React, { useMemo, useState } from "react";
import {
  DndContext,
  PointerSensor,
  closestCenter,
  useSensor,
  useSensors,
  type DragEndEvent,
} from "@dnd-kit/core";
import {
  SortableContext,
  rectSortingStrategy,
  useSortable,
} from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import {
  GripVertical,
  Layers,
  Pause,
  Play,
  Plus,
  Sparkles,
  Trash2,
  Volume2,
  VolumeX,
} from "lucide-react";
import { useProjectStore } from "@/store/useProjectStore";
import { useRuntimeStore } from "@/store/useRuntimeStore";
import { ShotVisualFrame } from "@/components/ShotVisualFrame";
import type {
  AspectRatio,
  CharacterAnchor,
  StoryboardShot,
} from "@/types/studio";
import { cn } from "@/lib/cn";

const STATUS_META: Record<
  StoryboardShot["taskStatus"],
  { label: string; cls: string }
> = {
  idle: {
    label: "待生成",
    cls: "bg-zinc-800 text-zinc-400 border-zinc-700",
  },
  queued: {
    label: "排队中",
    cls: "bg-sky-500/15 text-sky-300 border-sky-500/30",
  },
  generating: {
    label: "渲染中",
    cls: "bg-amber-500/15 text-amber-300 border-amber-500/30",
  },
  succeeded: {
    label: "已出片",
    cls: "bg-emerald-500/15 text-emerald-300 border-emerald-500/30",
  },
  failed: {
    label: "失败",
    cls: "bg-rose-500/15 text-rose-300 border-rose-500/30",
  },
};

interface SortableShotCardProps {
  shot: StoryboardShot;
  index: number;
  isSelected: boolean;
  isActivePlayback: boolean;
  characters: CharacterAnchor[];
  aspectRatio: AspectRatio;
  onSelect: (id: string) => void;
  onPlaySingle: (id: string) => void;
  onDelete: (id: string) => void;
}

const SortableShotCard = React.memo(function SortableShotCard({
  shot,
  index,
  isSelected,
  isActivePlayback,
  characters,
  aspectRatio,
  onSelect,
  onPlaySingle,
  onDelete,
}: SortableShotCardProps) {
  const {
    attributes,
    listeners,
    setNodeRef,
    transform,
    transition,
    isDragging,
  } = useSortable({ id: shot.id });

  const style: React.CSSProperties = {
    transform: CSS.Transform.toString(transform),
    transition,
  };

  const statusMeta = STATUS_META[shot.taskStatus];

  return (
    <div
      ref={setNodeRef}
      style={style}
      onClick={() => onSelect(shot.id)}
      className={cn(
        "group relative flex cursor-pointer flex-col rounded-xl border bg-[#101520] p-2.5 transition",
        isSelected
          ? "border-amber-500/80 ring-1 ring-amber-500/40"
          : "border-zinc-800/90 hover:border-zinc-700",
        isActivePlayback && "ring-2 ring-emerald-400/70",
        isDragging && "z-30 opacity-80 shadow-2xl"
      )}
    >
      {/* 卡片头部：拖拽手柄 + 序号 + 状态 */}
      <div className="mb-2 flex items-center justify-between gap-1.5">
        <div className="flex min-w-0 items-center gap-1.5">
          <button
            type="button"
            {...attributes}
            {...listeners}
            onClick={(e) => e.stopPropagation()}
            title="拖拽排序"
            className="cursor-grab rounded p-0.5 text-zinc-500 hover:bg-zinc-800 hover:text-zinc-200 active:cursor-grabbing"
          >
            <GripVertical className="h-3.5 w-3.5" />
          </button>
          <span className="rounded bg-zinc-800 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-zinc-300">
            #{index + 1}
          </span>
          <span className="truncate text-xs font-semibold text-zinc-100">
            {shot.title}
          </span>
        </div>

        <div className="flex shrink-0 items-center gap-1">
          <span
            className={cn(
              "shrink-0 whitespace-nowrap rounded border px-1.5 py-0.5 text-[10px] font-medium",
              statusMeta.cls
            )}
          >
            {statusMeta.label}
          </span>
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onDelete(shot.id);
            }}
            title="删除镜头（支持 Cmd+Z 撤销）"
            className="rounded p-1 text-zinc-500 opacity-0 transition group-hover:opacity-100 hover:bg-zinc-800 hover:text-rose-400"
          >
            <Trash2 className="h-3 w-3" />
          </button>
        </div>
      </div>

      {/* 镜头缩略预览 */}
      <ShotVisualFrame
        shot={shot}
        characters={characters}
        aspectRatio={aspectRatio}
        compact
      />

      {/* 台词与多版本脚标 */}
      <p className="mt-2 line-clamp-2 min-h-[32px] text-[11px] leading-relaxed text-zinc-400">
        {shot.dialogue || shot.visualPrompt}
      </p>

      <div className="mt-2 flex items-center justify-between border-t border-zinc-800/80 pt-1.5 text-[10px] text-zinc-500">
        <span className="inline-flex items-center gap-1">
          <Layers className="h-3 w-3 text-zinc-500" />
          {shot.versions.length > 0
            ? `${shot.versions.length} 个候选版本`
            : "暂无版本"}
        </span>
        <div className="flex items-center gap-2">
          {shot.versions.some((v) => v.mediaType === "video" && v.mediaUrl) && (
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onPlaySingle(shot.id);
              }}
              className="inline-flex items-center gap-0.5 rounded bg-amber-500/15 px-1.5 py-0.5 font-medium text-amber-300 transition hover:bg-amber-500/25"
            >
              <Play className="h-2.5 w-2.5 fill-current" />
              试播
            </button>
          )}
          <span className="font-mono text-zinc-400">{shot.durationSec}s</span>
        </div>
      </div>
    </div>
  );
});

/**
 * 预演舞台独立订阅 playheadSec，避免播放时整片分镜卡片网格 60fps 无效重渲染
 */
function DirectorPreviewStage({
  singlePlaying,
  onToggleSinglePlay,
}: {
  singlePlaying: boolean;
  onToggleSinglePlay: () => void;
}) {
  const [muted, setMuted] = useState(false);
  const shots = useProjectStore((s) => s.present.shots);
  const characters = useProjectStore((s) => s.present.characters);
  const aspectRatio = useProjectStore((s) => s.present.aspectRatio);
  const selectedShotId = useProjectStore((s) => s.selectedShotId);
  const switchShotVersion = useProjectStore((s) => s.switchShotVersion);

  const isTimelinePlaying = useRuntimeStore((s) => s.isPlaying);
  const playheadSec = useRuntimeStore((s) => s.playheadSec);

  const { activeShot, localOffsetSec } = useMemo(() => {
    if (shots.length === 0) return { activeShot: null, localOffsetSec: 0 };
    if (isTimelinePlaying) {
      let acc = 0;
      for (const s of shots) {
        if (playheadSec < acc + s.durationSec) {
          return { activeShot: s, localOffsetSec: Math.max(0, playheadSec - acc) };
        }
        acc += s.durationSec;
      }
      const last = shots[shots.length - 1] ?? null;
      return { activeShot: last, localOffsetSec: 0 };
    }
    const selected =
      shots.find((s) => s.id === selectedShotId) ?? shots[0] ?? null;
    return { activeShot: selected, localOffsetSec: 0 };
  }, [shots, isTimelinePlaying, playheadSec, selectedShotId]);

  if (!activeShot) {
    return (
      <div className="flex h-60 items-center justify-center rounded-xl border border-dashed border-zinc-800 bg-[#0e131d] text-xs text-zinc-500">
        暂无分镜，请在左侧输入创意或点击「新增分镜」
      </div>
    );
  }

  const effectivePlaying = isTimelinePlaying || singlePlaying;
  const activeVersion = activeShot.versions.find(
    (v) => v.versionId === activeShot.activeVersionId
  );
  const hasVideo =
    activeVersion?.mediaType === "video" && Boolean(activeVersion.mediaUrl);

  return (
    <div className="rounded-xl border border-zinc-800/90 bg-[#0e131d] p-3">
      <div className="mb-2 flex items-center justify-between gap-2">
        <div className="flex min-w-0 items-center gap-2">
          <span className="inline-flex shrink-0 items-center gap-1 rounded bg-amber-500/15 px-2 py-0.5 text-[11px] font-semibold text-amber-300">
            <Sparkles className="h-3 w-3" />
            {isTimelinePlaying
              ? "时间轴串联预演中"
              : singlePlaying
                ? "单镜头循环试播中"
                : "导演预演舞台"}
          </span>
          <span className="truncate text-xs font-medium text-zinc-200">
            {activeShot.title}
          </span>
        </div>

        {/* 快速多版本 A/B 切换 + 单镜试播 + 声音开关 */}
        <div className="flex shrink-0 items-center gap-1.5">
          {hasVideo && !isTimelinePlaying && (
            <button
              type="button"
              onClick={onToggleSinglePlay}
              className="inline-flex items-center gap-1 rounded bg-amber-500 px-2 py-0.5 text-[11px] font-semibold text-zinc-950 transition hover:bg-amber-400"
            >
              {singlePlaying ? (
                <>
                  <Pause className="h-3 w-3 fill-current" />
                  暂停本镜
                </>
              ) : (
                <>
                  <Play className="h-3 w-3 fill-current" />
                  试播本镜
                </>
              )}
            </button>
          )}
          {activeShot.versions.length > 0 && (
            <div className="flex items-center gap-1">
              {activeShot.versions.map((ver) => (
                <button
                  key={ver.versionId}
                  type="button"
                  onClick={() => switchShotVersion(activeShot.id, ver.versionId)}
                  className={cn(
                    "rounded px-2 py-0.5 text-[10px] font-medium transition",
                    ver.versionId === activeShot.activeVersionId
                      ? "bg-emerald-500/20 text-emerald-300 ring-1 ring-emerald-500/40"
                      : "bg-zinc-800 text-zinc-400 hover:text-zinc-200"
                  )}
                >
                  {ver.label}
                </button>
              ))}
            </div>
          )}
          <button
            type="button"
            onClick={() => setMuted((v) => !v)}
            title={muted ? "开启声音" : "静音"}
            className="rounded border border-zinc-800 bg-zinc-900 p-1 text-zinc-400 transition hover:text-zinc-100"
          >
            {muted ? (
              <VolumeX className="h-3.5 w-3.5" />
            ) : (
              <Volume2 className="h-3.5 w-3.5 text-amber-300" />
            )}
          </button>
        </div>
      </div>

      <div className="h-64">
        <ShotVisualFrame
          shot={activeShot}
          characters={characters}
          aspectRatio={aspectRatio}
          showSubtitle
          isPlaying={effectivePlaying}
          singleShotMode={!isTimelinePlaying && singlePlaying}
          localOffsetSec={localOffsetSec}
          muted={muted}
          onTogglePlay={!isTimelinePlaying ? onToggleSinglePlay : undefined}
        />
      </div>
    </div>
  );
}

export function StoryboardCanvas() {
  const [singlePlaying, setSinglePlaying] = useState(false);

  const shots = useProjectStore((s) => s.present.shots);
  const characters = useProjectStore((s) => s.present.characters);
  const aspectRatio = useProjectStore((s) => s.present.aspectRatio);
  const selectedShotId = useProjectStore((s) => s.selectedShotId);
  const selectShot = useProjectStore((s) => s.selectShot);
  const deleteShot = useProjectStore((s) => s.deleteShot);
  const addShot = useProjectStore((s) => s.addShot);
  const reorderShots = useProjectStore((s) => s.reorderShots);

  const isPlaying = useRuntimeStore((s) => s.isPlaying);
  const setIsPlaying = useRuntimeStore((s) => s.setIsPlaying);
  const playheadSec = useRuntimeStore((s) => s.playheadSec);

  const handleSelectShot = (id: string) => {
    if (id !== selectedShotId) {
      setSinglePlaying(false);
    }
    selectShot(id);
  };

  const handlePlaySingleShot = (id: string) => {
    setIsPlaying(false);
    selectShot(id);
    setSinglePlaying(true);
  };

  const handleToggleSinglePlay = () => {
    if (isPlaying) {
      setIsPlaying(false);
    }
    setSinglePlaying((v) => !v);
  };

  const playingShotId = useMemo(() => {
    if (!isPlaying) return null;
    let acc = 0;
    for (const s of shots) {
      if (playheadSec < acc + s.durationSec) return s.id;
      acc += s.durationSec;
    }
    return null;
  }, [isPlaying, playheadSec, shots]);

  const sensors = useSensors(
    useSensor(PointerSensor, {
      activationConstraint: { distance: 6 },
    })
  );

  const handleDragEnd = (event: DragEndEvent) => {
    const { active, over } = event;
    if (over && active.id !== over.id) {
      reorderShots(String(active.id), String(over.id));
    }
  };

  return (
    <main className="flex h-full flex-col gap-3 overflow-y-auto bg-[#0b0e14] p-3.5">
      {/* 顶部导演预演舞台 */}
      <DirectorPreviewStage
        singlePlaying={!isPlaying && singlePlaying}
        onToggleSinglePlay={handleToggleSinglePlay}
      />

      {/* 分镜卡片区头部 */}
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2">
          <h2 className="text-xs font-semibold text-zinc-200">
            分镜编排画布（{shots.length} 镜头）
          </h2>
          <span className="text-[11px] text-zinc-500">
            支持拖拽排序 · Cmd+Z 撤销
          </span>
        </div>
        <button
          type="button"
          onClick={() => addShot()}
          className="inline-flex items-center gap-1 rounded-lg border border-zinc-700 bg-zinc-900 px-2.5 py-1 text-xs font-medium text-zinc-200 transition hover:border-amber-500/60 hover:text-amber-300"
        >
          <Plus className="h-3.5 w-3.5" />
          新增空白分镜
        </button>
      </div>

      {/* 可拖拽排序分镜卡片网格 */}
      <DndContext
        sensors={sensors}
        collisionDetection={closestCenter}
        onDragEnd={handleDragEnd}
      >
        <SortableContext
          items={shots.map((s) => s.id)}
          strategy={rectSortingStrategy}
        >
          <div className="grid grid-cols-1 gap-3 pb-4 xl:grid-cols-2 2xl:grid-cols-3">
            {shots.map((shot, index) => (
              <SortableShotCard
                key={shot.id}
                shot={shot}
                index={index}
                isSelected={shot.id === selectedShotId}
                isActivePlayback={shot.id === playingShotId}
                characters={characters}
                aspectRatio={aspectRatio}
                onSelect={handleSelectShot}
                onPlaySingle={handlePlaySingleShot}
                onDelete={deleteShot}
              />
            ))}
          </div>
        </SortableContext>
      </DndContext>
    </main>
  );
}
