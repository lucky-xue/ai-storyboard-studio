"use client";

import React, { useRef, useState } from "react";
import {
  AlertCircle,
  CheckCircle2,
  Coins,
  Loader2,
  RefreshCw,
  ShieldAlert,
  Sparkles,
  Upload,
  Wand2,
} from "lucide-react";
import { createManagedObjectUrl } from "@/lib/blob-registry";
import { useProjectStore } from "@/store/useProjectStore";
import type { CameraMove, ShotSize, ShotAssetVersion } from "@/types/studio";
import { cn } from "@/lib/cn";

const SHOT_SIZES: ShotSize[] = ["特写", "近景", "中景", "全景", "远景"];
const CAMERA_MOVES: CameraMove[] = ["固定", "缓推", "拉远", "跟拍", "摇镜", "环绕"];

const MODELS = [
  { id: "omni_1_2_flash" as const, label: "Omni Flash（低耗预览）", cost: 4 },
  { id: "veo_3_1_lite" as const, label: "Veo 3.1 Lite（电影质感）", cost: 5 },
];

export function ShotInspector() {
  const [selectedModel, setSelectedModel] = useState<
    "omni_1_2_flash" | "veo_3_1_lite"
  >("omni_1_2_flash");
  const [simulateFailure, setSimulateFailure] = useState(false);
  const [budgetWarning, setBudgetWarning] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const shots = useProjectStore((s) => s.present.shots);
  const characters = useProjectStore((s) => s.present.characters);
  const selectedShotId = useProjectStore((s) => s.selectedShotId);
  const updateShot = useProjectStore((s) => s.updateShot);
  const setShotTaskStatus = useProjectStore((s) => s.setShotTaskStatus);
  const commitShotVersion = useProjectStore((s) => s.commitShotVersion);
  const attachUploadedMedia = useProjectStore((s) => s.attachUploadedMedia);
  const switchShotVersion = useProjectStore((s) => s.switchShotVersion);
  const canAfford = useProjectStore((s) => s.canAfford);
  const getRemainingCredits = useProjectStore((s) => s.getRemainingCredits);
  const composeShotPrompt = useProjectStore((s) => s.composeShotPrompt);

  const shot = shots.find((s) => s.id === selectedShotId) ?? null;

  if (!shot) {
    return (
      <aside className="flex h-full items-center justify-center border-l border-zinc-800/90 bg-[#0e121a] p-4 text-center text-xs text-zinc-500">
        请在中间画布选中一个分镜卡片，查看属性与单镜头局部重生面板
      </aside>
    );
  }

  const activeModelMeta =
    MODELS.find((m) => m.id === selectedModel) ?? MODELS[0]!;
  const composedPrompt = composeShotPrompt(shot.id);
  const isBusy =
    shot.taskStatus === "queued" || shot.taskStatus === "generating";

  const toggleCharacterBind = (charId: string) => {
    const exists = shot.characterIds.includes(charId);
    const nextIds = exists
      ? shot.characterIds.filter((id) => id !== charId)
      : [...shot.characterIds, charId];
    updateShot(shot.id, { characterIds: nextIds });
  };

  const handleUploadMedia = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const mediaType: "image" | "video" = file.type.startsWith("video/")
      ? "video"
      : "image";
    const blobUrl = createManagedObjectUrl(file);
    attachUploadedMedia(shot.id, file.name, blobUrl, mediaType);
    e.target.value = "";
  };

  const handleGenerateShot = async () => {
    if (isBusy) return;
    setBudgetWarning(null);

    // 积分预算守卫：触发扣费前严格拦截超额请求
    if (!canAfford(activeModelMeta.cost)) {
      setBudgetWarning(
        `剩余预算仅 ${getRemainingCredits()} 积分，不足以支付 ${activeModelMeta.cost} 积分。可在顶部调高预算上限后再生成。`
      );
      return;
    }

    setShotTaskStatus(shot.id, "queued");
    await new Promise((r) => setTimeout(r, 180));
    setShotTaskStatus(shot.id, "generating");

    try {
      const res = await fetch("/api/assets/generate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          shotId: shot.id,
          prompt: composedPrompt,
          model: selectedModel,
          nextVersionIndex: shot.versions.length + 1,
          simulateFailure,
        }),
      });

      const data = (await res.json()) as {
        version?: ShotAssetVersion;
        error?: string;
      };

      if (!res.ok || !data.version) {
        setShotTaskStatus(
          shot.id,
          "failed",
          data.error ?? `渲染接口异常（HTTP ${res.status}）`
        );
        return;
      }

      commitShotVersion(shot.id, data.version);
    } catch (err) {
      setShotTaskStatus(
        shot.id,
        "failed",
        err instanceof Error ? err.message : "网络异常，未扣减积分"
      );
    }
  };

  return (
    <aside className="flex h-full flex-col overflow-y-auto border-l border-zinc-800/90 bg-[#0e121a] p-3.5">
      <div className="mb-3 flex items-center justify-between border-b border-zinc-800/80 pb-2">
        <span className="text-xs font-semibold text-zinc-100">
          分镜属性检查器
        </span>
        <span className="font-mono text-[10px] text-zinc-500">{shot.id}</span>
      </div>

      <div className="space-y-3">
        {/* 标题 */}
        <div>
          <label className="mb-1 block text-[11px] font-medium text-zinc-400">
            镜头标题
          </label>
          <input
            value={shot.title}
            onChange={(e) => updateShot(shot.id, { title: e.target.value })}
            className="w-full rounded-lg border border-zinc-800 bg-[#0a0d13] px-2.5 py-1.5 text-xs text-zinc-100 focus:border-amber-500/60 focus:outline-none"
          />
        </div>

        {/* 景别 / 运镜 / 时长 */}
        <div className="grid grid-cols-3 gap-2">
          <div>
            <label className="mb-1 block text-[11px] font-medium text-zinc-400">
              景别
            </label>
            <select
              value={shot.shotSize}
              onChange={(e) =>
                updateShot(shot.id, { shotSize: e.target.value as ShotSize })
              }
              className="w-full rounded-lg border border-zinc-800 bg-[#0a0d13] px-2 py-1.5 text-xs text-zinc-100 focus:border-amber-500/60 focus:outline-none"
            >
              {SHOT_SIZES.map((s) => (
                <option key={s} value={s}>
                  {s}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="mb-1 block text-[11px] font-medium text-zinc-400">
              运镜
            </label>
            <select
              value={shot.cameraMove}
              onChange={(e) =>
                updateShot(shot.id, {
                  cameraMove: e.target.value as CameraMove,
                })
              }
              className="w-full rounded-lg border border-zinc-800 bg-[#0a0d13] px-2 py-1.5 text-xs text-zinc-100 focus:border-amber-500/60 focus:outline-none"
            >
              {CAMERA_MOVES.map((m) => (
                <option key={m} value={m}>
                  {m}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="mb-1 block text-[11px] font-medium text-zinc-400">
              时长 (秒)
            </label>
            <input
              type="number"
              min={1}
              max={15}
              value={shot.durationSec}
              onChange={(e) =>
                updateShot(shot.id, {
                  durationSec: Math.max(1, Math.min(15, Number(e.target.value) || 1)),
                })
              }
              className="w-full rounded-lg border border-zinc-800 bg-[#0a0d13] px-2 py-1.5 text-xs text-zinc-100 focus:border-amber-500/60 focus:outline-none"
            />
          </div>
        </div>

        {/* 角色一致性锚点绑定 */}
        <div>
          <label className="mb-1.5 block text-[11px] font-medium text-zinc-400">
            绑定角色锚点（自动注入外貌提示词）
          </label>
          <div className="flex flex-wrap gap-1.5">
            {characters.map((ch) => {
              const bound = shot.characterIds.includes(ch.id);
              return (
                <button
                  key={ch.id}
                  type="button"
                  onClick={() => toggleCharacterBind(ch.id)}
                  className={cn(
                    "inline-flex items-center gap-1 rounded-full border px-2.5 py-1 text-[11px] font-medium transition",
                    bound
                      ? "border-sky-500/60 bg-sky-500/15 text-sky-200"
                      : "border-zinc-800 bg-zinc-900 text-zinc-400 hover:border-zinc-700"
                  )}
                >
                  <span>{ch.emoji}</span>
                  <span>{ch.name}</span>
                </button>
              );
            })}
          </div>
        </div>

        {/* 台词 */}
        <div>
          <label className="mb-1 block text-[11px] font-medium text-zinc-400">
            台词 / 旁白字幕
          </label>
          <textarea
            rows={2}
            value={shot.dialogue}
            onChange={(e) => updateShot(shot.id, { dialogue: e.target.value })}
            className="w-full resize-none rounded-lg border border-zinc-800 bg-[#0a0d13] p-2 text-xs text-zinc-100 focus:border-amber-500/60 focus:outline-none"
          />
        </div>

        {/* 画面描述 */}
        <div>
          <label className="mb-1 block text-[11px] font-medium text-zinc-400">
            镜头画面提示词
          </label>
          <textarea
            rows={3}
            value={shot.visualPrompt}
            onChange={(e) =>
              updateShot(shot.id, { visualPrompt: e.target.value })
            }
            className="w-full resize-none rounded-lg border border-zinc-800 bg-[#0a0d13] p-2 text-xs text-zinc-100 focus:border-amber-500/60 focus:outline-none"
          />
        </div>

        {/* 自动合成的最终 Prompt 预览 */}
        <div className="rounded-lg border border-zinc-800/80 bg-[#0a0d13] p-2.5">
          <div className="mb-1 text-[10px] font-semibold text-zinc-400">
            自动合成 Prompt（含角色一致性锚点）
          </div>
          <pre className="font-mono text-[10.5px] leading-relaxed whitespace-pre-wrap text-zinc-400">
            {composedPrompt}
          </pre>
        </div>

        {/* 单镜头局部重生面板 + 预算守卫 */}
        <div className="space-y-2.5 rounded-xl border border-amber-500/25 bg-amber-500/5 p-3">
          <div className="flex items-center justify-between">
            <span className="inline-flex items-center gap-1 text-xs font-semibold text-amber-200">
              <Wand2 className="h-3.5 w-3.5 text-amber-400" />
              单镜头局部重生
            </span>
            <span className="inline-flex items-center gap-1 font-mono text-[11px] text-amber-300">
              <Coins className="h-3 w-3" />
              {activeModelMeta.cost} 积分/次
            </span>
          </div>

          <select
            value={selectedModel}
            onChange={(e) =>
              setSelectedModel(
                e.target.value as "omni_1_2_flash" | "veo_3_1_lite"
              )
            }
            className="w-full rounded-lg border border-zinc-800 bg-[#0b0e14] px-2.5 py-1.5 text-xs text-zinc-100 focus:border-amber-500 focus:outline-none"
          >
            {MODELS.map((m) => (
              <option key={m.id} value={m.id}>
                {m.label} · {m.cost} 积分
              </option>
            ))}
          </select>

          <label className="flex cursor-pointer items-center gap-2 text-[11px] text-zinc-400">
            <input
              type="checkbox"
              checked={simulateFailure}
              onChange={(e) => setSimulateFailure(e.target.checked)}
              className="rounded border-zinc-700 bg-zinc-900 accent-amber-500"
            />
            模拟上游 504 失败（演示失败状态与自愈重试）
          </label>

          {budgetWarning && (
            <div className="flex items-start gap-1.5 rounded-lg border border-amber-500/40 bg-amber-500/10 p-2 text-[11px] text-amber-200">
              <ShieldAlert className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-400" />
              <span>{budgetWarning}</span>
            </div>
          )}

          {shot.taskStatus === "failed" && shot.errorMessage && (
            <div className="flex items-start gap-1.5 rounded-lg border border-rose-500/40 bg-rose-500/10 p-2 text-[11px] text-rose-200">
              <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-rose-400" />
              <span>{shot.errorMessage}</span>
            </div>
          )}

          <button
            type="button"
            disabled={isBusy}
            onClick={() => void handleGenerateShot()}
            className="flex w-full items-center justify-center gap-1.5 rounded-lg bg-amber-500 py-2 text-xs font-semibold text-zinc-950 transition hover:bg-amber-400 disabled:opacity-50"
          >
            {isBusy ? (
              <>
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
                {shot.taskStatus === "queued" ? "排队中..." : "正在渲染新版本..."}
              </>
            ) : shot.taskStatus === "failed" ? (
              <>
                <RefreshCw className="h-3.5 w-3.5" />
                立即重试生成（不重复扣费）
              </>
            ) : (
              <>
                <Sparkles className="h-3.5 w-3.5" />
                生成新候选版本（v{shot.versions.length + 1}）
              </>
            )}
          </button>

          {/* 上传本地真实图片 / 视频素材（含 Blob 内存回收管理） */}
          <input
            ref={fileInputRef}
            type="file"
            accept="image/*,video/*"
            onChange={handleUploadMedia}
            className="hidden"
          />
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="flex w-full items-center justify-center gap-1.5 rounded-lg border border-zinc-700 bg-zinc-900/90 py-1.5 text-[11px] font-medium text-zinc-200 transition hover:border-sky-500/60 hover:text-sky-200"
          >
            <Upload className="h-3.5 w-3.5 text-sky-400" />
            上传本地实拍图片 / MP4 视频作为新版本
          </button>
        </div>

        {/* 多版本候选对比列表 */}
        <div>
          <div className="mb-1.5 flex items-center justify-between text-[11px] font-medium text-zinc-400">
            <span>候选版本库（A/B 一键切换）</span>
            <span>{shot.versions.length} 个</span>
          </div>
          {shot.versions.length === 0 ? (
            <div className="rounded-lg border border-dashed border-zinc-800 p-3 text-center text-[11px] text-zinc-500">
              尚未生成素材，点击上方按钮即可生成 v1
            </div>
          ) : (
            <div className="space-y-1.5">
              {shot.versions.map((v) => {
                const active = v.versionId === shot.activeVersionId;
                return (
                  <button
                    key={v.versionId}
                    type="button"
                    onClick={() => switchShotVersion(shot.id, v.versionId)}
                    className={cn(
                      "flex w-full items-center justify-between rounded-lg border px-2.5 py-2 text-left transition",
                      active
                        ? "border-emerald-500/60 bg-emerald-500/10"
                        : "border-zinc-800 bg-zinc-900/60 hover:border-zinc-700"
                    )}
                  >
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5 text-xs font-medium text-zinc-100">
                        <span
                          className="h-2.5 w-2.5 rounded-full"
                          style={{ backgroundColor: v.palette[2] }}
                        />
                        <span className="truncate">{v.label}</span>
                      </div>
                      <div className="mt-0.5 font-mono text-[10px] text-zinc-500">
                        {v.model} · {v.creditsCost}积分 · seed:{v.seed}
                      </div>
                    </div>
                    {active && (
                      <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-400" />
                    )}
                  </button>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </aside>
  );
}
