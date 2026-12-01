import { create } from "zustand";
import type { DirectorMessage } from "@/types/studio";

const WELCOME_MESSAGE: DirectorMessage = {
  id: "msg-welcome",
  role: "assistant",
  status: "done",
  createdAt: 1733011200000,
  content: `欢迎来到 **AI Storyboard Studio** 导演工作台！

你可以直接输入一个萌宠或短剧创意，我将以 **SSE 流式协议** 实时输出思考过程与结构化分镜，并自动注入左侧锁定的 **角色一致性锚点**：

- 试试输入：\`橘总和团子在雨夜接待了一位迷路的柯基外卖员，3个反转镜头\`
- 或者点击右侧任意分镜，体验 **单镜头局部重生 / 多版本 A·B 对比 / 失败重试 / 成本守卫**`,
};

/**
 * 高频运行时 Store（与 useProjectStore 彻底隔离）：
 * - 承载 SSE 流式增量 token、播放进度 playheadSec 与竞态版本号 generationId
 * - 避免高频 60fps 播放或流式刷新触发分镜卡片列表和检查器的无效重渲染
 */
export interface RuntimeStoreState {
  messages: DirectorMessage[];
  isStreaming: boolean;
  generationId: number;
  engineMode: "mock" | "live";

  // Timeline preview playback state
  isPlaying: boolean;
  playheadSec: number;

  // Streaming conversation actions
  beginStreamTurn: (userPrompt: string) => {
    assistantId: string;
    generationId: number;
  };
  appendThinking: (
    assistantId: string,
    generationId: number,
    delta: string
  ) => void;
  appendContent: (
    assistantId: string,
    generationId: number,
    delta: string
  ) => void;
  markShotStreamed: (assistantId: string, generationId: number) => void;
  setEngineMode: (mode: "mock" | "live") => void;
  finishStreamTurn: (
    assistantId: string,
    generationId: number,
    status: DirectorMessage["status"],
    errorSuffix?: string
  ) => void;
  clearMessages: () => void;

  // Timeline playback actions
  setIsPlaying: (playing: boolean) => void;
  togglePlaying: () => void;
  setPlayheadSec: (sec: number) => void;
  advancePlayhead: (deltaSec: number, totalDurationSec: number) => void;
}

export const useRuntimeStore = create<RuntimeStoreState>((set) => ({
  messages: [WELCOME_MESSAGE],
  isStreaming: false,
  generationId: 0,
  engineMode: "mock",
  isPlaying: false,
  playheadSec: 0,

  beginStreamTurn: (userPrompt) => {
    const now = Date.now();
    const userMsg: DirectorMessage = {
      id: `user-${now}`,
      role: "user",
      content: userPrompt,
      status: "done",
      createdAt: now,
    };
    const assistantId = `assistant-${now}-${Math.random().toString(36).slice(2, 5)}`;
    const assistantMsg: DirectorMessage = {
      id: assistantId,
      role: "assistant",
      content: "",
      thinking: "",
      isStreaming: true,
      status: "streaming",
      generatedShotCount: 0,
      createdAt: now + 1,
    };

    let nextGenId = 0;
    set((state) => {
      nextGenId = state.generationId + 1;
      return {
        messages: [...state.messages, userMsg, assistantMsg],
        isStreaming: true,
        generationId: nextGenId,
      };
    });

    return { assistantId, generationId: nextGenId };
  },

  appendThinking: (assistantId, generationId, delta) =>
    set((state) => {
      // 竞态守卫：旧流的迟到回调直接丢弃，防止串台污染
      if (state.generationId !== generationId) return state;
      return {
        messages: state.messages.map((m) =>
          m.id === assistantId
            ? { ...m, thinking: (m.thinking ?? "") + delta }
            : m
        ),
      };
    }),

  appendContent: (assistantId, generationId, delta) =>
    set((state) => {
      if (state.generationId !== generationId) return state;
      return {
        messages: state.messages.map((m) =>
          m.id === assistantId ? { ...m, content: m.content + delta } : m
        ),
      };
    }),

  markShotStreamed: (assistantId, generationId) =>
    set((state) => {
      if (state.generationId !== generationId) return state;
      return {
        messages: state.messages.map((m) =>
          m.id === assistantId
            ? { ...m, generatedShotCount: (m.generatedShotCount ?? 0) + 1 }
            : m
        ),
      };
    }),

  setEngineMode: (engineMode) => set({ engineMode }),

  finishStreamTurn: (assistantId, generationId, status, errorSuffix) =>
    set((state) => {
      if (state.generationId !== generationId) return state;
      return {
        isStreaming: false,
        messages: state.messages.map((m) =>
          m.id === assistantId
            ? {
                ...m,
                isStreaming: false,
                status,
                content: errorSuffix
                  ? `${m.content}${m.content ? "\n\n" : ""}> ${errorSuffix}`
                  : m.content,
              }
            : m
        ),
      };
    }),

  clearMessages: () =>
    set((state) => ({
      messages: [WELCOME_MESSAGE],
      isStreaming: false,
      generationId: state.generationId + 1,
    })),

  setIsPlaying: (isPlaying) => set({ isPlaying }),
  togglePlaying: () => set((state) => ({ isPlaying: !state.isPlaying })),
  setPlayheadSec: (sec) => set({ playheadSec: Math.max(0, sec) }),
  advancePlayhead: (deltaSec, totalDurationSec) =>
    set((state) => {
      if (totalDurationSec <= 0) {
        return { playheadSec: 0, isPlaying: false };
      }
      const next = state.playheadSec + deltaSec;
      if (next >= totalDurationSec) {
        return { playheadSec: 0, isPlaying: false };
      }
      return { playheadSec: next };
    }),
}));
