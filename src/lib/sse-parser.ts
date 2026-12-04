import type { SSEEvent } from "@/types/studio";

export interface SSEParseError {
  rawEvent: string;
  rawData: string;
  reason: string;
}

export interface SSEParserCallbacks {
  onEvent: (event: SSEEvent) => void;
  onParseError?: (error: SSEParseError) => void;
}

/**
 * 增量 SSE 帧解析器：
 * - 兼容 \r\n 与 \n 换行
 * - 正确拼接跨网络 chunk 被截断的半包帧
 * - 支持单个事件多行 data: 拼接
 * - 对非法 JSON 做容错隔离，不中断整条流
 */
export function createSSEParser(callbacks: SSEParserCallbacks) {
  let buffer = "";
  let pendingCR = false;

  const dispatchFrame = (rawFrame: string) => {
    const trimmed = rawFrame.trim();
    if (!trimmed) return;

    let eventName = "message";
    const dataLines: string[] = [];

    for (const line of rawFrame.split("\n")) {
      if (!line || line.startsWith(":")) {
        // SSE 注释行 / 心跳保活行，忽略
        continue;
      }
      const colonIdx = line.indexOf(":");
      const field = colonIdx === -1 ? line : line.slice(0, colonIdx);
      let value = colonIdx === -1 ? "" : line.slice(colonIdx + 1);
      if (value.startsWith(" ")) {
        value = value.slice(1);
      }

      if (field === "event") {
        eventName = value;
      } else if (field === "data") {
        dataLines.push(value);
      }
    }

    if (dataLines.length === 0) return;
    const rawData = dataLines.join("\n");

    if (rawData === "[DONE]") {
      callbacks.onEvent({ type: "done" });
      return;
    }

    try {
      const parsed = JSON.parse(rawData) as Record<string, unknown>;
      const type =
        typeof parsed.type === "string" ? parsed.type : eventName;

      if (type === "thinking" && typeof parsed.delta === "string") {
        callbacks.onEvent({ type: "thinking", delta: parsed.delta });
      } else if (type === "text" && typeof parsed.delta === "string") {
        callbacks.onEvent({ type: "text", delta: parsed.delta });
      } else if (type === "shot" && parsed.shot && typeof parsed.shot === "object") {
        callbacks.onEvent({
          type: "shot",
          shot: parsed.shot as Extract<SSEEvent, { type: "shot" }>["shot"],
        });
      } else if (type === "usage") {
        callbacks.onEvent({
          type: "usage",
          estimatedCredits: Number(parsed.estimatedCredits ?? 0),
          mode: parsed.mode === "live" ? "live" : "mock",
        });
      } else if (type === "error") {
        callbacks.onEvent({
          type: "error",
          message: String(parsed.message ?? "流式响应异常"),
        });
      } else if (type === "done") {
        callbacks.onEvent({ type: "done" });
      } else {
        callbacks.onParseError?.({
          rawEvent: eventName,
          rawData,
          reason: `Unknown SSE event type: ${type}`,
        });
      }
    } catch (err) {
      callbacks.onParseError?.({
        rawEvent: eventName,
        rawData,
        reason: err instanceof Error ? err.message : "Invalid JSON payload",
      });
    }
  };

  return {
    feed(chunkText: string) {
      if (!chunkText) return;
      // 正确处理跨 chunk 被劈开的 \r\n：上一包以 \r 结尾且本包以 \n 开头时，合并为单个 \n
      let normalized = chunkText;
      if (pendingCR) {
        if (normalized.startsWith("\n")) {
          normalized = normalized.slice(1);
        }
        pendingCR = false;
      }
      if (normalized.endsWith("\r")) {
        pendingCR = true;
        normalized = normalized.slice(0, -1) + "\n";
      }
      buffer += normalized.replace(/\r\n/g, "\n").replace(/\r/g, "\n");

      let separatorIndex = buffer.indexOf("\n\n");
      while (separatorIndex !== -1) {
        const frame = buffer.slice(0, separatorIndex);
        buffer = buffer.slice(separatorIndex + 2);
        dispatchFrame(frame);
        separatorIndex = buffer.indexOf("\n\n");
      }
    },
    flush() {
      pendingCR = false;
      if (buffer.trim().length > 0) {
        dispatchFrame(buffer);
        buffer = "";
      }
    },
  };
}

/**
 * 基于 fetch + ReadableStream + TextDecoder({ stream: true }) 消费 SSE 流：
 * - { stream: true } 保证 UTF-8 多字节中文字符跨 chunk 切分时不乱码
 * - 完整响应 AbortSignal，中止时主动释放 reader 锁并避免旧流污染新状态
 */
export async function consumeSSEStream(
  body: ReadableStream<Uint8Array>,
  callbacks: SSEParserCallbacks,
  signal?: AbortSignal
): Promise<void> {
  const reader = body.getReader();
  const decoder = new TextDecoder("utf-8");
  const parser = createSSEParser(callbacks);

  const onAbort = () => {
    void reader.cancel().catch(() => {
      // ignore cancel errors on already closed streams
    });
  };

  if (signal?.aborted) {
    onAbort();
    throw new DOMException("Stream aborted before reading", "AbortError");
  }

  signal?.addEventListener("abort", onAbort, { once: true });

  try {
    while (true) {
      const { value, done } = await reader.read();
      if (signal?.aborted) {
        throw new DOMException("Stream aborted by user", "AbortError");
      }
      if (done) {
        // 冲刷 decoder 内部可能残留的多字节缓冲
        const trailing = decoder.decode();
        if (trailing) parser.feed(trailing);
        parser.flush();
        break;
      }
      if (value) {
        const text = decoder.decode(value, { stream: true });
        parser.feed(text);
      }
    }
  } finally {
    signal?.removeEventListener("abort", onAbort);
    reader.releaseLock();
  }
}
