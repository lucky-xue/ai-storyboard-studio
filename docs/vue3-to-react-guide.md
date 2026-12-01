# Vue 3 → React 19 心智模型对照指南（结合本项目源码）

这份笔记直接对照你刚刚搭建的 **AI Storyboard Studio** 源码，把 4 年 Vue 3 经验在 20 分钟内无缝映射到 React 19 + Next.js 面试与实战中。

## 1. 核心语法与心智对照表

| 能力 | Vue 3 写法 | React 19 写法（本项目位置） | 面试必懂差异 |
| :--- | :--- | :--- | :--- |
| 局部响应式状态 | `const prompt = ref("")` | `const [prompt, setPrompt] = useState("")` (`DirectorPanel.tsx`) | Vue 基于 `Proxy` 原地修改触发精确依赖更新；React 基于**不可变数据替换**触发组件函数重新执行 |
| 派生计算属性 | `computed(() => ...)` | `useMemo(() => ..., [deps])` (`StoryboardCanvas.tsx`) | Vue 自动收集依赖；React 需显式声明依赖数组（或依赖 React Compiler 自动优化） |
| 副作用与生命周期 | `onMounted` / `watch` / `onUnmounted` | `useEffect(() => { ...; return cleanup }, [deps])` (`TimelineBar.tsx`, `StudioShell.tsx`) | React 把挂载、监听与卸载清理统一在 `useEffect` 返回函数中（如清理 `keydown` 和 `cancelAnimationFrame`） |
| 非渲染可变引用 | 普通变量或 `shallowRef` | `useRef<AbortController \| null>(null)` (`DirectorPanel.tsx`) | 修改 `ref.current` **不会触发重渲染**，专门存 `AbortController`、定时器 ID、DOM 引用 |
| 全局状态管理 | `Pinia` (`defineStore`) | `Zustand` (`create<State>(...)`) (`useProjectStore.ts`, `useRuntimeStore.ts`) | Zustand 通过 `useStore(s => s.xxx)` 细粒度 Selector 订阅，避免无关状态变化触发重渲染 |
| 防止子组件重渲染 | Vue 编译期静态提升 / `v-memo` | `React.memo(Component)` (`MarkdownRenderer.tsx`, `ShotVisualFrame.tsx`) | React 默认父组件渲染会连带子组件渲染，`React.memo` 浅比较 Props 跳过重复渲染 |
| 服务端/客户端组件 | Nuxt SSR | Next.js App Router（默认 Server Component，交互组件顶部加 `"use client"`） | BFF 接口直接写在 `src/app/api/**/route.ts`，前后端共享 TypeScript 类型 |

## 2. 本项目里最能体现“5~8 年资深前端”的 4 个面试必问点

### Q1：为什么把状态拆成 `useProjectStore` 和 `useRuntimeStore` 两个 Store？
- **场景痛点**：时间轴播放（`requestAnimationFrame` 每秒更新 60 次 `playheadSec`）和 SSE 流式输出（每秒更新几十次 token）属于**高频变更**；分镜卡片拖拽、角色锚点、Undo/Redo 属于**低频文档态**。
- **架构解法**：双 Store 物理隔离 + 组件侧按需 Selector 订阅。比如 `TimelineBar` 和 `DirectorPreviewStage` 订阅 `playheadSec`，但 `DirectorPanel` 和 `ShotInspector` 完全不订阅，播放时零无效重渲染。

### Q2：手写 SSE 解析器时踩过哪些坑？
- **坑 1（中文乱码）**：网络 chunk 可能把一个 3 字节 UTF-8 中文劈成两半，直接 `new TextDecoder().decode(chunk)` 会出现 ``。**解法**：必须传 `{ stream: true }`，并在流结束时调用一次无参 `decoder.decode()` 冲刷残留字节（见 `src/lib/sse-parser.ts` 及对应单测）。
- **坑 2（半包/粘包）**：一条 `data: {...}\n\n` 可能跨多个 chunk，也可能一个 chunk 粘多条。**解法**：维护行缓冲 `buffer`，严格按 `\n\n` 切帧。
- **坑 3（竞态串台）**：用户点停止或快速连发新请求，旧请求的延迟回调可能覆盖新消息。**解法**：`AbortController` 主动 `reader.cancel()` + 单调递增 `generationId` 守卫丢弃过期回调。

### Q3：为什么不用 `dangerouslySetInnerHTML` / `v-html` 渲染 AI 流式 Markdown？
- 流式输出每秒触发几十次更新，全量替换 HTML 会导致**代码块选中态丢失、复制按钮交互无法挂载、浏览器反复解析整棵 DOM 树卡顿，且存在 XSS 注入风险**。
- **解法**：`src/lib/markdown-ast.ts` 按块拆成 AST 数组，显式标识未闭合代码块（`closed: false`），配合 `React.memo` 渲染组件树，安全且零闪烁。

### Q4：Undo / Redo 历史栈为什么要避开异步任务状态？
- 如果把 `queued → generating → succeeded` 这些瞬态也压入 `past` 历史栈，用户按 `Cmd+Z` 时会“撤销回正在加载中”，体验极其诡异。
- **解法**：仅在用户显式文档操作（增删改镜头、拖拽排序、切版本、改角色锚点）时调用 `pushUndoable` 并限制栈深 `MAX_HISTORY = 40`；瞬态轮询状态走独立的 `setShotTaskStatus`。
