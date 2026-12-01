import type {
  CameraMove,
  ShotSize,
  SSEEvent,
  StoryboardShot,
  StreamGenerationPayload,
} from "@/types/studio";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function formatSSE(event: SSEEvent): Uint8Array {
  const encoder = new TextEncoder();
  return encoder.encode(
    `event: ${event.type}\ndata: ${JSON.stringify(event)}\n\n`
  );
}

function sleep(ms: number, signal: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    if (signal.aborted) {
      reject(new DOMException("Aborted", "AbortError"));
      return;
    }
    const timer = setTimeout(() => {
      signal.removeEventListener("abort", onAbort);
      resolve();
    }, ms);
    const onAbort = () => {
      clearTimeout(timer);
      reject(new DOMException("Aborted", "AbortError"));
    };
    signal.addEventListener("abort", onAbort, { once: true });
  });
}

function buildMockShots(
  payload: StreamGenerationPayload
): Array<
  Omit<
    StoryboardShot,
    "taskStatus" | "versions" | "activeVersionId" | "errorMessage"
  >
> {
  const mainChar = payload.characters[0];
  const sideChar = payload.characters[1] ?? payload.characters[0];
  const baseIdx = payload.existingShotCount;
  const topic = payload.prompt.trim().slice(0, 28) || "萌宠反转名场面";

  return [
    {
      id: `shot-ai-${Date.now()}-1`,
      title: `镜头 ${baseIdx + 1} · 悬念切入（${topic.slice(0, 8)}）`,
      durationSec: 4,
      shotSize: "中景",
      cameraMove: "缓推",
      dialogue: `${mainChar?.name ?? "主角"}：等等，门外那道影子怎么有点眼熟？`,
      visualPrompt: `围绕“${topic}”展开，${mainChar?.name ?? "主角"}警觉竖起耳朵望向门口，暖冷光交错营造悬念氛围，${payload.aspectRatio} 竖屏构图`,
      characterIds: mainChar ? [mainChar.id] : [],
    },
    {
      id: `shot-ai-${Date.now()}-2`,
      title: `镜头 ${baseIdx + 2} · 情绪特写与反差`,
      durationSec: 3,
      shotSize: "特写",
      cameraMove: "环绕",
      dialogue: `${sideChar?.name ?? "搭档"}：别慌，先假装我们很专业！`,
      visualPrompt: `眼神与表情微动作特写，围绕“${topic}”制造喜剧反差，浅景深电影级光斑，毛发边缘逆光勾边`,
      characterIds: sideChar ? [sideChar.id] : [],
    },
    {
      id: `shot-ai-${Date.now()}-3`,
      title: `镜头 ${baseIdx + 3} · 爆梗收尾定格`,
      durationSec: 5,
      shotSize: "近景",
      cameraMove: "拉远",
      dialogue: `${mainChar?.name ?? "主角"}：今天的罐头预算……看来要翻倍了。`,
      visualPrompt: `喜剧反转落点，双角色同框定格，画面逐渐拉远露出完整温暖场景，预留底部字幕安全区`,
      characterIds: [mainChar?.id, sideChar?.id].filter(Boolean) as string[],
    },
  ];
}

const VALID_SHOT_SIZES = new Set<ShotSize>(["特写", "近景", "中景", "全景", "远景"]);
const VALID_CAMERA_MOVES = new Set<CameraMove>(["固定", "缓推", "拉远", "跟拍", "摇镜", "环绕"]);

/**
 * 从真实大模型返回的 Markdown 文本中提取 ```json ... ``` 里的分镜数组
 */
function extractShotsFromMarkdown(
  fullMarkdown: string,
  payload: StreamGenerationPayload
): Array<
  Omit<
    StoryboardShot,
    "taskStatus" | "versions" | "activeVersionId" | "errorMessage"
  >
> {
  const match = /```json\s*([\s\S]*?)```/i.exec(fullMarkdown);
  if (!match?.[1]) return [];
  try {
    const parsed = JSON.parse(match[1]) as { shots?: Array<Record<string, unknown>> };
    if (!Array.isArray(parsed.shots)) return [];
    const defaultCharId = payload.characters[0]?.id;
    return parsed.shots.slice(0, 6).map((item, idx) => {
      const rawSize = String(item.shotSize ?? "中景") as ShotSize;
      const rawMove = String(item.cameraMove ?? "缓推") as CameraMove;
      return {
        id: `shot-live-${Date.now()}-${idx + 1}`,
        title: String(item.title ?? `镜头 ${payload.existingShotCount + idx + 1}`),
        durationSec: Math.max(1, Math.min(15, Number(item.durationSec) || 4)),
        shotSize: VALID_SHOT_SIZES.has(rawSize) ? rawSize : "中景",
        cameraMove: VALID_CAMERA_MOVES.has(rawMove) ? rawMove : "缓推",
        dialogue: String(item.dialogue ?? ""),
        visualPrompt: String(item.visualPrompt ?? payload.prompt),
        characterIds: defaultCharId ? [defaultCharId] : [],
      };
    });
  } catch {
    return [];
  }
}

/**
 * 真实大模型 OpenAI 兼容流式代理（支持 DeepSeek / 通义千问 / OpenAI / OneAPI 等）
 */
async function streamFromLiveLLM(
  controller: ReadableStreamDefaultController<Uint8Array>,
  payload: StreamGenerationPayload,
  signal: AbortSignal
): Promise<void> {
  const apiKey = process.env.LLM_API_KEY!;
  const baseUrl = (process.env.LLM_BASE_URL || "https://api.openai.com/v1").replace(
    /\/+$/,
    ""
  );
  const model = process.env.LLM_MODEL || "gpt-4o-mini";

  const anchorDesc =
    payload.characters.length > 0
      ? payload.characters
          .map((c) => `${c.name}(${c.roleTag}): ${c.appearancePrompt}`)
          .join("\n")
      : "无固定角色锚点";

  const systemPrompt = `你是资深短视频/萌宠短剧导演。请先用简洁 Markdown 给出分镜拆解思路，然后在回复末尾必须附带一个 \`\`\`json 代码块，格式严格如下：
{
  "shots": [
    {
      "title": "镜头标题",
      "durationSec": 4,
      "shotSize": "特写|近景|中景|全景|远景",
      "cameraMove": "固定|缓推|拉远|跟拍|摇镜|环绕",
      "dialogue": "台词或旁白",
      "visualPrompt": "详细画面提示词"
    }
  ]
}
输出 3 个连贯镜头，画幅为 ${payload.aspectRatio}，角色一致性锚点：\n${anchorDesc}`;

  const upstream = await fetch(`${baseUrl}/chat/completions`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${apiKey}`,
    },
    signal,
    body: JSON.stringify({
      model,
      stream: true,
      temperature: 0.7,
      messages: [
        { role: "system", content: systemPrompt },
        { role: "user", content: payload.prompt.trim() },
      ],
    }),
  });

  if (!upstream.ok || !upstream.body) {
    throw new Error(`上游大模型接口错误（HTTP ${upstream.status}）`);
  }

  controller.enqueue(
    formatSSE({ type: "usage", estimatedCredits: 12, mode: "live" })
  );

  const reader = upstream.body.getReader();
  const decoder = new TextDecoder("utf-8");
  let sseBuffer = "";
  let fullContent = "";

  try {
    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      sseBuffer += decoder.decode(value, { stream: true }).replace(/\r\n/g, "\n");

      let sepIdx = sseBuffer.indexOf("\n\n");
      while (sepIdx !== -1) {
        const frame = sseBuffer.slice(0, sepIdx);
        sseBuffer = sseBuffer.slice(sepIdx + 2);

        for (const line of frame.split("\n")) {
          if (!line.startsWith("data:")) continue;
          const dataStr = line.slice(5).trim();
          if (!dataStr || dataStr === "[DONE]") continue;
          try {
            const json = JSON.parse(dataStr) as {
              choices?: Array<{
                delta?: {
                  content?: string;
                  reasoning_content?: string;
                };
              }>;
            };
            const delta = json.choices?.[0]?.delta;
            if (delta?.reasoning_content) {
              controller.enqueue(
                formatSSE({
                  type: "thinking",
                  delta: delta.reasoning_content,
                })
              );
            }
            if (delta?.content) {
              fullContent += delta.content;
              controller.enqueue(
                formatSSE({ type: "text", delta: delta.content })
              );
            }
          } catch {
            // 忽略单帧解析异常，保持流式不中断
          }
        }
        sepIdx = sseBuffer.indexOf("\n\n");
      }
    }
  } finally {
    reader.releaseLock();
  }

  // 解析模型返回的结构化分镜 JSON，并推送给前端画布实时渲染
  const parsedShots = extractShotsFromMarkdown(fullContent, payload);
  const shotsToEmit =
    parsedShots.length > 0 ? parsedShots : buildMockShots(payload);
  for (const shot of shotsToEmit) {
    controller.enqueue(formatSSE({ type: "shot", shot }));
  }

  controller.enqueue(formatSSE({ type: "done" }));
}

export async function POST(req: Request) {
  let payload: StreamGenerationPayload;
  try {
    payload = (await req.json()) as StreamGenerationPayload;
  } catch {
    return Response.json({ error: "Invalid JSON payload" }, { status: 400 });
  }

  if (!payload.prompt || !payload.prompt.trim()) {
    return Response.json({ error: "请输入剧情或分镜创意" }, { status: 400 });
  }

  const hasLiveKey = Boolean(process.env.LLM_API_KEY?.trim());
  const shots = buildMockShots(payload);
  const charSummary =
    payload.characters.length > 0
      ? payload.characters.map((c) => `${c.emoji}${c.name}`).join("、")
      : "未绑定角色锚点";

  const thinkingSteps = [
    `正在解析创意主题：「${payload.prompt.trim()}」\n`,
    `已读取角色一致性锚点：${charSummary}，画幅锁定为 ${payload.aspectRatio}。\n`,
    `规划黄金 3 秒钩子 → 中段反差特写 → 结尾爆梗留存，控制在 12 秒黄金完播节奏内……\n`,
  ];

  const markdownChunks = [
    `### 分镜拆解方案\n\n`,
    `已为你围绕 **${payload.prompt.trim()}** 拆解出 **3 个连贯镜头**，并自动绑定角色锚点（${charSummary}）：\n\n`,
    `- **黄金开场（4s）**：中景缓推制造悬念钩子，提升前 3 秒留存率\n`,
    `- **反差特写（3s）**：表情微动作配合环绕运镜，放大萌宠情绪张力\n`,
    `- **爆梗收尾（5s）**：近景拉远双角色同框，预留评论区互动槽点\n\n`,
    `\`\`\`json\n`,
    `{\n  "aspectRatio": "${payload.aspectRatio}",\n  "characterAnchors": ${JSON.stringify(payload.characters.map((c) => c.name))},\n  "shotCount": 3,\n  "estimatedCredits": 12\n}\n`,
    `\`\`\`\n\n`,
    `> 分镜卡片已实时写入中间编排画布，你可以**拖拽调整顺序**，或点选单个镜头触发**局部重生与版本对比**。`,
  ];

  const stream = new ReadableStream<Uint8Array>({
    async start(controller) {
      try {
        // 优先走真实大模型流式代理；未配置 LLM_API_KEY 时自动降级为零 Key 高保真 Mock 流
        if (hasLiveKey) {
          await streamFromLiveLLM(controller, payload, req.signal);
          controller.close();
          return;
        }

        controller.enqueue(
          formatSSE({
            type: "usage",
            estimatedCredits: 12,
            mode: "mock",
          })
        );

        for (const step of thinkingSteps) {
          for (let i = 0; i < step.length; i += 6) {
            await sleep(28, req.signal);
            controller.enqueue(
              formatSSE({ type: "thinking", delta: step.slice(i, i + 6) })
            );
          }
        }

        for (const chunk of markdownChunks) {
          for (let i = 0; i < chunk.length; i += 10) {
            await sleep(24, req.signal);
            controller.enqueue(
              formatSSE({ type: "text", delta: chunk.slice(i, i + 10) })
            );
          }
        }

        for (const shot of shots) {
          await sleep(260, req.signal);
          controller.enqueue(formatSSE({ type: "shot", shot }));
        }

        controller.enqueue(formatSSE({ type: "done" }));
        controller.close();
      } catch (err) {
        if (err instanceof DOMException && err.name === "AbortError") {
          controller.close();
          return;
        }
        controller.enqueue(
          formatSSE({
            type: "error",
            message: err instanceof Error ? err.message : "流式生成异常",
          })
        );
        controller.close();
      }
    },
  });

  return new Response(stream, {
    headers: {
      "Content-Type": "text/event-stream; charset=utf-8",
      "Cache-Control": "no-cache, no-transform",
      Connection: "keep-alive",
      "X-Accel-Buffering": "no",
    },
  });
}
