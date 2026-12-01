# AI Storyboard Studio · AIGC 短剧与萌宠分镜创作工作台

面向 AIGC 短剧 / 萌宠短视频创作者的一站式 Web 导演工作台，基于 **Next.js 15 (App Router) + React 19 + TypeScript + Zustand Multi-Store + dnd-kit + Vitest** 构建。

内置**零 Key 高保真流式 Mock 引擎**，无需配置任何外部密钥即可开箱体验完整流式分镜拆解、单镜头局部重生、失败重试与时间轴预演；同时预留标准 OpenAI 兼容环境变量接入层。

## 核心架构亮点

```mermaid
flowchart LR
  A["左侧：AI 导演流式面板<br/>useRuntimeStore"] -- "SSE (fetch + ReadableStream)" --> B["Next.js BFF Route<br/>/api/storyboard/stream"]
  A -- "shot 事件增量写入" --> C["中间：预演舞台 + 拖拽画布<br/>useProjectStore + dnd-kit"]
  D["左侧：角色一致性锚点库"] -- "自动注入外貌约束" --> E["右侧：属性检查器 & 单镜头重生"]
  E -- "预算守卫 + 状态机" --> F["Next.js BFF Route<br/>/api/assets/generate"]
  C -- "时长比例同步" --> G["底部：时间轴轨道<br/>rAF + useRuntimeStore"]
```

1. **Zustand Multi-Store 状态隔离**：将低频核心文档态（`useProjectStore`：分镜列表、角色锚点、Undo/Redo 历史栈）与高频运行时态（`useRuntimeStore`：SSE 流式缓冲、60fps 时间轴 `playheadSec`、竞态版本号 `generationId`）解耦，避免流式输出或时间轴播放引起整页重渲染。
2. **手写生产级 SSE 流式引擎（`src/lib/sse-parser.ts`）**：基于 `ReadableStream.getReader() + TextDecoder("utf-8", { stream: true })`，完整处理网络任意位置拆包、UTF-8 多字节中文跨 chunk 截断、非法 JSON 隔离，以及 `AbortController` 中止与竞态防串台。
3. **流式安全 Markdown AST 渲染器（`src/lib/markdown-ast.ts`）**：将流式文本解析为稳定块级 AST，显式识别未闭合代码块（`closed: false`），全程零 `dangerouslySetInnerHTML`，杜绝 XSS 与流式全量 DOM 抖动。
4. **单镜头异步状态机 + Undo/Redo + 预算守卫**：支持单镜头局部重生（`idle → queued → generating → succeeded / failed`）、504 失败自愈重试（不重复扣费）、多版本候选 A/B 切换，以及瞬态轮询状态不污染 Undo 历史栈的边界设计。
5. **Vitest 核心单元测试**：对 SSE 跨字节中文拆包、Abort 中止、未闭合代码块、XSS 免疫、Undo/Redo 不变量与预算守卫均提供自动化测试覆盖。

## 本地运行与测试

```bash
pnpm install
pnpm test        # 运行核心引擎与状态机单元测试
pnpm typecheck   # TypeScript 严格类型检查
pnpm dev         # 启动本地开发服务 (http://localhost:3000)
pnpm build       # 生产构建验证
```

## 文档

- [Vue 3 → React 19 心智模型对照指南（结合本项目源码）](./docs/vue3-to-react-guide.md)
