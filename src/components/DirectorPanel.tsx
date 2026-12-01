"use client";

import React, { useEffect, useRef, useState } from "react";
import {
  Bot,
  ChevronDown,
  ChevronRight,
  Plus,
  Send,
  Sparkles,
  Square,
  Trash2,
  Users,
} from "lucide-react";
import { consumeSSEStream } from "@/lib/sse-parser";
import { useProjectStore } from "@/store/useProjectStore";
import { useRuntimeStore } from "@/store/useRuntimeStore";
import { MarkdownRenderer } from "@/components/MarkdownRenderer";
import { cn } from "@/lib/cn";

const QUICK_PROMPTS = [
  "橘总和团子雨夜接待迷路柯基外卖员，3个反转镜头",
  "胖橘猫半夜偷吃猫条被监控拍到，强装镇定辩解",
  "布偶猫学徒第一次煎小鱼干翻车，师徒爆笑互怼",
];

const ACCENT_COLORS = ["#f59e0b", "#38bdf8", "#a78bfa", "#34d399", "#fb7185"];

function ThinkingBox({
  thinking,
  isStreaming,
}: {
  thinking: string;
  isStreaming?: boolean;
}) {
  const [open, setOpen] = useState(true);
  if (!thinking) return null;

  return (
    <div className="mb-2 rounded-lg border border-zinc-800 bg-zinc-900/70">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        className="flex w-full items-center justify-between px-2.5 py-1.5 text-[11px] font-medium text-zinc-400 hover:text-zinc-200"
      >
        <span className="flex items-center gap-1.5">
          {open ? (
            <ChevronDown className="h-3.5 w-3.5" />
          ) : (
            <ChevronRight className="h-3.5 w-3.5" />
          )}
          导演思考过程
          {isStreaming && (
            <span className="inline-block h-1.5 w-1.5 animate-pulse rounded-full bg-amber-400" />
          )}
        </span>
        <span className="font-mono text-[10px] text-zinc-500">
          {thinking.length} 字
        </span>
      </button>
      {open && (
        <div className="border-t border-zinc-800/80 px-2.5 py-2 font-mono text-[11px] leading-relaxed whitespace-pre-wrap text-zinc-400">
          {thinking}
        </div>
      )}
    </div>
  );
}

export function DirectorPanel() {
  const [activeTab, setActiveTab] = useState<"director" | "characters">(
    "director"
  );
  const [prompt, setPrompt] = useState("");
  const abortControllerRef = useRef<AbortController | null>(null);
  const messageListRef = useRef<HTMLDivElement | null>(null);
  const stickToBottomRef = useRef(true);

  // Character form state
  const [charName, setCharName] = useState("");
  const [charRole, setCharRole] = useState("");
  const [charPrompt, setCharPrompt] = useState("");
  const [charEmoji, setCharEmoji] = useState("🐱");

  // 订阅高频运行时 Store（与画布/时间轴隔离）
  const messages = useRuntimeStore((s) => s.messages);
  const isStreaming = useRuntimeStore((s) => s.isStreaming);
  const beginStreamTurn = useRuntimeStore((s) => s.beginStreamTurn);
  const appendThinking = useRuntimeStore((s) => s.appendThinking);
  const appendContent = useRuntimeStore((s) => s.appendContent);
  const markShotStreamed = useRuntimeStore((s) => s.markShotStreamed);
  const setEngineMode = useRuntimeStore((s) => s.setEngineMode);
  const finishStreamTurn = useRuntimeStore((s) => s.finishStreamTurn);

  // 智能粘底滚动：仅当用户本来就在底部附近时才跟随流式输出自动滚动，不抢占用户手动上滑阅读
  useEffect(() => {
    const el = messageListRef.current;
    if (!el || !stickToBottomRef.current) return;
    // 等浏览器完成本帧布局后再滚动，确保拿到最新的 scrollHeight
    const rafId = requestAnimationFrame(() => {
      el.scrollTop = el.scrollHeight;
    });
    return () => cancelAnimationFrame(rafId);
  }, [messages]);

  const handleMessageScroll = () => {
    const el = messageListRef.current;
    if (!el) return;
    const distanceToBottom = el.scrollHeight - el.scrollTop - el.clientHeight;
    stickToBottomRef.current = distanceToBottom < 48;
  };

  // 文档 Store 仅按需订阅角色列表与方法
  const characters = useProjectStore((s) => s.present.characters);
  const aspectRatio = useProjectStore((s) => s.present.aspectRatio);
  const shotCount = useProjectStore((s) => s.present.shots.length);
  const appendStreamedShot = useProjectStore((s) => s.appendStreamedShot);
  const addCharacter = useProjectStore((s) => s.addCharacter);
  const removeCharacter = useProjectStore((s) => s.removeCharacter);

  const handleStopStream = () => {
    abortControllerRef.current?.abort();
    abortControllerRef.current = null;
  };

  const handleSend = async (customPrompt?: string) => {
    const text = (customPrompt ?? prompt).trim();
    if (!text || isStreaming) return;

    setPrompt("");
    // 用户主动发送新消息时，强制恢复粘底，跳到最新一条
    stickToBottomRef.current = true;
    // 取消可能残留的旧流，保证竞态安全
    abortControllerRef.current?.abort();
    const controller = new AbortController();
    abortControllerRef.current = controller;

    const { assistantId, generationId } = beginStreamTurn(text);

    try {
      const response = await fetch("/api/storyboard/stream", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        signal: controller.signal,
        body: JSON.stringify({
          prompt: text,
          aspectRatio,
          characters,
          existingShotCount: shotCount,
        }),
      });

      if (!response.ok || !response.body) {
        throw new Error(`流式接口返回异常（HTTP ${response.status}）`);
      }

      await consumeSSEStream(
        response.body,
        {
          onEvent: (event) => {
            switch (event.type) {
              case "thinking":
                appendThinking(assistantId, generationId, event.delta);
                break;
              case "text":
                appendContent(assistantId, generationId, event.delta);
                break;
              case "shot":
                appendStreamedShot(event.shot);
                markShotStreamed(assistantId, generationId);
                break;
              case "usage":
                setEngineMode(event.mode);
                break;
              case "error":
                finishStreamTurn(
                  assistantId,
                  generationId,
                  "error",
                  event.message
                );
                break;
              case "done":
                finishStreamTurn(assistantId, generationId, "done");
                break;
            }
          },
          onParseError: (parseErr) => {
            console.warn("[SSE Parse Warning]", parseErr);
          },
        },
        controller.signal
      );

      // 兜底结束（防服务端未显式发 done）
      finishStreamTurn(assistantId, generationId, "done");
    } catch (err) {
      if (err instanceof DOMException && err.name === "AbortError") {
        finishStreamTurn(
          assistantId,
          generationId,
          "aborted",
          "已手动中止流式生成，已产出的内容与分镜已保留。"
        );
      } else {
        finishStreamTurn(
          assistantId,
          generationId,
          "error",
          err instanceof Error ? err.message : "网络连接中断"
        );
      }
    } finally {
      if (abortControllerRef.current === controller) {
        abortControllerRef.current = null;
      }
    }
  };

  const handleAddCharacter = (e: React.FormEvent) => {
    e.preventDefault();
    if (!charName.trim() || !charPrompt.trim()) return;
    addCharacter({
      name: charName.trim(),
      roleTag: charRole.trim() || "配角",
      appearancePrompt: charPrompt.trim(),
      emoji: charEmoji.trim() || "🐱",
      accentColor: ACCENT_COLORS[characters.length % ACCENT_COLORS.length]!,
    });
    setCharName("");
    setCharRole("");
    setCharPrompt("");
  };

  return (
    <aside className="flex h-full flex-col border-r border-zinc-800/90 bg-[#0e121a]">
      {/* 顶部 Tab 切换 */}
      <div className="flex border-b border-zinc-800/90 p-1.5">
        <button
          type="button"
          onClick={() => setActiveTab("director")}
          className={cn(
            "flex flex-1 items-center justify-center gap-1.5 rounded-md py-1.5 text-xs font-medium transition",
            activeTab === "director"
              ? "bg-zinc-800 text-zinc-50 shadow-sm"
              : "text-zinc-400 hover:text-zinc-200"
          )}
        >
          <Bot className="h-3.5 w-3.5 text-amber-400" />
          AI 导演拆镜
        </button>
        <button
          type="button"
          onClick={() => setActiveTab("characters")}
          className={cn(
            "flex flex-1 items-center justify-center gap-1.5 rounded-md py-1.5 text-xs font-medium transition",
            activeTab === "characters"
              ? "bg-zinc-800 text-zinc-50 shadow-sm"
              : "text-zinc-400 hover:text-zinc-200"
          )}
        >
          <Users className="h-3.5 w-3.5 text-sky-400" />
          角色锚点 ({characters.length})
        </button>
      </div>

      {activeTab === "director" ? (
        <>
          {/* 对话消息流 */}
          <div
            ref={messageListRef}
            onScroll={handleMessageScroll}
            className="flex-1 space-y-3 overflow-y-auto p-3"
          >
            {messages.map((msg) => (
              <div
                key={msg.id}
                className={cn(
                  "rounded-xl p-3",
                  msg.role === "user"
                    ? "ml-4 border border-amber-500/25 bg-amber-500/10 text-xs text-zinc-100"
                    : "border border-zinc-800/80 bg-zinc-900/60"
                )}
              >
                <div className="mb-1.5 flex items-center justify-between text-[11px] text-zinc-400">
                  <span className="font-medium text-zinc-300">
                    {msg.role === "user" ? "创作者指令" : "AI 分镜导演"}
                  </span>
                  {msg.generatedShotCount ? (
                    <span className="inline-flex items-center gap-1 rounded bg-emerald-500/15 px-1.5 py-0.5 text-[10px] font-medium text-emerald-300">
                      <Sparkles className="h-2.5 w-2.5" />
                      已写入 {msg.generatedShotCount} 个镜头
                    </span>
                  ) : null}
                </div>

                {msg.role === "assistant" && msg.thinking && (
                  <ThinkingBox
                    thinking={msg.thinking}
                    isStreaming={msg.isStreaming}
                  />
                )}

                {msg.role === "user" ? (
                  <p className="leading-relaxed whitespace-pre-wrap">
                    {msg.content}
                  </p>
                ) : (
                  <MarkdownRenderer content={msg.content} />
                )}
              </div>
            ))}
          </div>

          {/* 快捷创意提示词 */}
          <div className="border-t border-zinc-800/80 px-3 pt-2 pb-1">
            <div className="mb-1.5 text-[10px] font-medium text-zinc-500">
              一键体验流式分镜拆解：
            </div>
            <div className="flex flex-wrap gap-1.5">
              {QUICK_PROMPTS.map((item) => (
                <button
                  key={item}
                  type="button"
                  disabled={isStreaming}
                  onClick={() => void handleSend(item)}
                  className="max-w-full truncate rounded-md border border-zinc-800 bg-zinc-900/80 px-2 py-1 text-[11px] text-zinc-300 transition hover:border-amber-500/50 hover:text-amber-200 disabled:opacity-40"
                >
                  {item}
                </button>
              ))}
            </div>
          </div>

          {/* 输入框与中止控制 */}
          <div className="p-3 pt-2">
            <div className="rounded-xl border border-zinc-800 bg-[#0a0d13] p-2 focus-within:border-amber-500/60">
              <textarea
                rows={2}
                value={prompt}
                onChange={(e) => setPrompt(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter" && !e.shiftKey) {
                    e.preventDefault();
                    void handleSend();
                  }
                }}
                placeholder="输入剧情创意（回车发送，Shift+回车换行）..."
                className="w-full resize-none bg-transparent text-xs text-zinc-100 placeholder:text-zinc-500 focus:outline-none"
              />
              <div className="mt-1.5 flex items-center justify-between">
                <span className="text-[10px] text-zinc-500">
                  自动注入 {characters.length} 个角色一致性锚点
                </span>
                {isStreaming ? (
                  <button
                    type="button"
                    onClick={handleStopStream}
                    className="inline-flex items-center gap-1 rounded-lg bg-rose-500/20 px-2.5 py-1 text-xs font-medium text-rose-300 transition hover:bg-rose-500/30"
                  >
                    <Square className="h-3 w-3 fill-current" />
                    停止生成
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => void handleSend()}
                    disabled={!prompt.trim()}
                    className="inline-flex items-center gap-1 rounded-lg bg-amber-500 px-2.5 py-1 text-xs font-semibold text-zinc-950 transition hover:bg-amber-400 disabled:opacity-40"
                  >
                    <Send className="h-3 w-3" />
                    流式拆镜
                  </button>
                )}
              </div>
            </div>
          </div>
        </>
      ) : (
        /* 角色一致性锚点库 */
        <div className="flex flex-1 flex-col overflow-y-auto p-3">
          <p className="mb-3 rounded-lg border border-sky-500/20 bg-sky-500/5 p-2.5 text-[11px] leading-relaxed text-sky-200/90">
            角色锚点会在每次流式拆镜和单镜头重生时自动拼入外貌约束，解决 AI
            短剧/萌宠“换镜头变脸”的核心痛点。
          </p>

          <div className="space-y-2.5">
            {characters.map((ch) => (
              <div
                key={ch.id}
                className="rounded-xl border border-zinc-800 bg-zinc-900/60 p-3"
              >
                <div className="mb-1.5 flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <span className="text-base">{ch.emoji}</span>
                    <span className="text-xs font-semibold text-zinc-100">
                      {ch.name}
                    </span>
                    <span className="rounded bg-zinc-800 px-1.5 py-0.5 text-[10px] text-zinc-400">
                      {ch.roleTag}
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() => removeCharacter(ch.id)}
                    title="移除角色锚点"
                    className="rounded p-1 text-zinc-500 transition hover:bg-zinc-800 hover:text-rose-400"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
                <p className="text-[11px] leading-relaxed text-zinc-400">
                  {ch.appearancePrompt}
                </p>
              </div>
            ))}
          </div>

          <form
            onSubmit={handleAddCharacter}
            className="mt-4 space-y-2 rounded-xl border border-zinc-800 bg-[#0a0d13] p-3"
          >
            <div className="text-xs font-semibold text-zinc-200">
              新增角色锚点
            </div>
            <div className="flex gap-2">
              <input
                value={charEmoji}
                onChange={(e) => setCharEmoji(e.target.value)}
                className="w-11 rounded-lg border border-zinc-800 bg-zinc-900 px-2 py-1.5 text-center text-xs focus:border-sky-500 focus:outline-none"
                placeholder="🐱"
              />
              <input
                value={charName}
                onChange={(e) => setCharName(e.target.value)}
                className="flex-1 rounded-lg border border-zinc-800 bg-zinc-900 px-2.5 py-1.5 text-xs text-zinc-100 placeholder:text-zinc-500 focus:border-sky-500 focus:outline-none"
                placeholder="角色名（如：柯基小旺）"
              />
            </div>
            <input
              value={charRole}
              onChange={(e) => setCharRole(e.target.value)}
              className="w-full rounded-lg border border-zinc-800 bg-zinc-900 px-2.5 py-1.5 text-xs text-zinc-100 placeholder:text-zinc-500 focus:border-sky-500 focus:outline-none"
              placeholder="定位标签（如：外卖骑手）"
            />
            <textarea
              rows={2}
              value={charPrompt}
              onChange={(e) => setCharPrompt(e.target.value)}
              className="w-full resize-none rounded-lg border border-zinc-800 bg-zinc-900 px-2.5 py-1.5 text-xs text-zinc-100 placeholder:text-zinc-500 focus:border-sky-500 focus:outline-none"
              placeholder="固定外貌描述（毛色、服饰、画风、特征）..."
            />
            <button
              type="submit"
              disabled={!charName.trim() || !charPrompt.trim()}
              className="flex w-full items-center justify-center gap-1 rounded-lg bg-sky-500/20 py-1.5 text-xs font-medium text-sky-300 transition hover:bg-sky-500/30 disabled:opacity-40"
            >
              <Plus className="h-3.5 w-3.5" />
              添加到一致性锚点库
            </button>
          </form>
        </div>
      )}
    </aside>
  );
}
