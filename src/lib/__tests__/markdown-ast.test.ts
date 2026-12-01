import { describe, expect, it } from "vitest";
import { parseInlineTokens, parseMarkdownBlocks } from "@/lib/markdown-ast";

describe("parseMarkdownBlocks", () => {
  it("gracefully parses an unclosed fenced code block during streaming", () => {
    const streamingText = `### 分镜配置\n\n\`\`\`json\n{\n  "shotCount": 3`;
    const blocks = parseMarkdownBlocks(streamingText);

    expect(blocks).toHaveLength(2);
    expect(blocks[0]).toMatchObject({ type: "heading", level: 3 });
    expect(blocks[1]).toMatchObject({
      type: "code",
      lang: "json",
      closed: false,
      content: '{\n  "shotCount": 3',
    });
  });

  it("marks fenced code block closed once closing fence arrives", () => {
    const completeText = `\`\`\`ts\nconst x = 1;\n\`\`\``;
    const blocks = parseMarkdownBlocks(completeText);

    expect(blocks[0]).toMatchObject({
      type: "code",
      lang: "ts",
      closed: true,
      content: "const x = 1;",
    });
  });

  it("keeps raw HTML/XSS payloads as inert text tokens without HTML parsing", () => {
    const tokens = parseInlineTokens(
      '注意 **安全** `<img src=x onerror=alert(1)>` <script>alert(1)</script>'
    );

    expect(tokens).toEqual([
      { type: "text", value: "注意 " },
      { type: "bold", value: "安全" },
      { type: "text", value: " " },
      { type: "code", value: "<img src=x onerror=alert(1)>" },
      { type: "text", value: " <script>alert(1)</script>" },
    ]);
  });
});
