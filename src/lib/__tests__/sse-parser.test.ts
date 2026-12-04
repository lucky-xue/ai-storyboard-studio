import { describe, expect, it, vi } from "vitest";
import { consumeSSEStream, createSSEParser } from "@/lib/sse-parser";
import type { SSEEvent } from "@/types/studio";

describe("createSSEParser", () => {
  it("parses SSE frames split arbitrarily across network chunks", () => {
    const events: SSEEvent[] = [];
    const parser = createSSEParser({
      onEvent: (evt) => events.push(evt),
    });

    parser.feed('event: thinking\nda');
    parser.feed('ta: {"type":"thinking","delta":"构思');
    parser.feed('开场"}\n\nevent: text\ndata: {"type":"text","delta":"完成"}\n\n');
    parser.flush();

    expect(events).toEqual([
      { type: "thinking", delta: "构思开场" },
      { type: "text", delta: "完成" },
    ]);
  });

  it("isolates malformed JSON payloads without crashing subsequent valid events", () => {
    const events: SSEEvent[] = [];
    const onParseError = vi.fn();
    const parser = createSSEParser({
      onEvent: (evt) => events.push(evt),
      onParseError,
    });

    parser.feed(
      'event: text\ndata: {broken-json\n\nevent: text\ndata: {"type":"text","delta":"恢复正常"}\n\n'
    );

    expect(onParseError).toHaveBeenCalledTimes(1);
    expect(events).toEqual([{ type: "text", delta: "恢复正常" }]);
  });

  it("handles CRLF (\\r\\n) split across two consecutive chunks without falsely splitting a frame", () => {
    const events: SSEEvent[] = [];
    const parser = createSSEParser({
      onEvent: (evt) => events.push(evt),
    });

    parser.feed("event: text\r");
    parser.feed('\ndata: {"type":"text","delta":"跨包CRLF正常"}\r');
    parser.feed("\n\r");
    parser.feed("\n");
    parser.flush();

    expect(events).toEqual([{ type: "text", delta: "跨包CRLF正常" }]);
  });
});

describe("consumeSSEStream", () => {
  it("decodes multi-byte UTF-8 Chinese characters split mid-character across Uint8Array chunks", async () => {
    const encoder = new TextEncoder();
    const fullBytes = encoder.encode(
      'event: text\ndata: {"type":"text","delta":"橘猫老板煎三文鱼"}\n\n'
    );

    // 刻意按 2 字节切片，必然把 3 字节 UTF-8 中文劈成两半
    const stream = new ReadableStream<Uint8Array>({
      start(controller) {
        for (let i = 0; i < fullBytes.length; i += 2) {
          controller.enqueue(fullBytes.slice(i, i + 2));
        }
        controller.close();
      },
    });

    const events: SSEEvent[] = [];
    await consumeSSEStream(stream, {
      onEvent: (evt) => events.push(evt),
    });

    expect(events).toEqual([{ type: "text", delta: "橘猫老板煎三文鱼" }]);
  });

  it("rejects with AbortError and stops emitting events when AbortController fires", async () => {
    const controller = new AbortController();
    const encoder = new TextEncoder();
    const events: SSEEvent[] = [];

    const stream = new ReadableStream<Uint8Array>({
      async start(streamCtrl) {
        streamCtrl.enqueue(
          encoder.encode('event: text\ndata: {"type":"text","delta":"第一帧"}\n\n')
        );
        await new Promise((r) => setTimeout(r, 30));
        controller.abort();
        try {
          streamCtrl.enqueue(
            encoder.encode('event: text\ndata: {"type":"text","delta":"第二帧"}\n\n')
          );
          streamCtrl.close();
        } catch {
          // stream already cancelled
        }
      },
    });

    await expect(
      consumeSSEStream(
        stream,
        { onEvent: (evt) => events.push(evt) },
        controller.signal
      )
    ).rejects.toMatchObject({ name: "AbortError" });

    expect(events).toEqual([{ type: "text", delta: "第一帧" }]);
  });
});
