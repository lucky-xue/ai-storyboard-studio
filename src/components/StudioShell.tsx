"use client";

import React, { useEffect } from "react";
import { StudioHeader } from "@/components/StudioHeader";
import { DirectorPanel } from "@/components/DirectorPanel";
import { StoryboardCanvas } from "@/components/StoryboardCanvas";
import { ShotInspector } from "@/components/ShotInspector";
import { TimelineBar } from "@/components/TimelineBar";
import { useProjectStore } from "@/store/useProjectStore";
import { useRuntimeStore } from "@/store/useRuntimeStore";
import { revokeAllManagedObjectUrls } from "@/lib/blob-registry";

export function StudioShell() {
  const undo = useProjectStore((s) => s.undo);
  const redo = useProjectStore((s) => s.redo);
  const hydrateFromStorage = useProjectStore((s) => s.hydrateFromStorage);
  const togglePlaying = useRuntimeStore((s) => s.togglePlaying);

  // 客户端挂载时恢复 localStorage 草稿，页面卸载时统一回收所有 Blob 内存
  useEffect(() => {
    hydrateFromStorage();
    const handleUnload = () => revokeAllManagedObjectUrls();
    window.addEventListener("beforeunload", handleUnload);
    return () => {
      window.removeEventListener("beforeunload", handleUnload);
      revokeAllManagedObjectUrls();
    };
  }, [hydrateFromStorage]);

  // 全局工作台快捷键：Cmd/Ctrl+Z 撤销、Cmd/Ctrl+Shift+Z 重做、Space 播放/暂停
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const isEditingText =
        target?.tagName === "INPUT" ||
        target?.tagName === "TEXTAREA" ||
        target?.tagName === "SELECT" ||
        target?.isContentEditable;

      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "z" && !isEditingText) {
        e.preventDefault();
        if (e.shiftKey) {
          redo();
        } else {
          undo();
        }
        return;
      }

      if (e.code === "Space" && !isEditingText) {
        e.preventDefault();
        togglePlaying();
      }
    };

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [undo, redo, togglePlaying]);

  return (
    <div className="flex h-screen w-screen flex-col overflow-hidden bg-[#0b0e14]">
      <StudioHeader />
      <div className="grid min-h-0 flex-1 grid-cols-1 lg:grid-cols-[330px_1fr_320px]">
        <div className="min-h-0 overflow-hidden">
          <DirectorPanel />
        </div>
        <div className="min-h-0 overflow-hidden">
          <StoryboardCanvas />
        </div>
        <div className="min-h-0 overflow-hidden">
          <ShotInspector />
        </div>
      </div>
      <TimelineBar />
    </div>
  );
}
