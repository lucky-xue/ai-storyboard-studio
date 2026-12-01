import { pickPalette } from "@/lib/cn";
import type { ShotAssetVersion } from "@/types/studio";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

interface GenerateAssetBody {
  shotId: string;
  prompt: string;
  model?: "omni_1_2_flash" | "veo_3_1_lite";
  nextVersionIndex: number;
  simulateFailure?: boolean;
}

const MODEL_CREDITS: Record<string, number> = {
  omni_1_2_flash: 4,
  veo_3_1_lite: 5,
};

export async function POST(req: Request) {
  let body: GenerateAssetBody;
  try {
    body = (await req.json()) as GenerateAssetBody;
  } catch {
    return Response.json({ error: "请求体格式错误" }, { status: 400 });
  }

  // 模拟真实多模态生图/生视频异步耗时，同时响应请求取消
  await new Promise<void>((resolve, reject) => {
    const timer = setTimeout(resolve, 950);
    req.signal.addEventListener(
      "abort",
      () => {
        clearTimeout(timer);
        reject(new DOMException("Aborted", "AbortError"));
      },
      { once: true }
    );
  }).catch(() => {
    return null;
  });

  if (req.signal.aborted) {
    return new Response(null, { status: 499 });
  }

  if (body.simulateFailure) {
    return Response.json(
      {
        error:
          "模拟上游渲染节点超时（504），未扣除积分——请点击「重试」验证状态机自愈闭环",
      },
      { status: 504 }
    );
  }

  const model = body.model ?? "omni_1_2_flash";
  const creditsCost = MODEL_CREDITS[model] ?? 4;
  const seed = Math.floor(100 + Math.random() * 900);
  const version: ShotAssetVersion = {
    versionId: `v-${body.shotId}-${Date.now()}`,
    label: `v${body.nextVersionIndex} · ${model === "veo_3_1_lite" ? "电影运镜" : "疾速预览"}`,
    promptUsed: body.prompt,
    model,
    creditsCost,
    palette: pickPalette(seed + body.nextVersionIndex),
    seed,
    createdAt: Date.now(),
  };

  return Response.json({ version });
}
