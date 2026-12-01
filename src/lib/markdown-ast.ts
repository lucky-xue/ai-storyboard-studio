export type InlineToken =
  | { type: "text"; value: string }
  | { type: "bold"; value: string }
  | { type: "code"; value: string };

export type MarkdownBlock =
  | { id: string; type: "heading"; level: 1 | 2 | 3; tokens: InlineToken[] }
  | { id: string; type: "code"; lang: string; content: string; closed: boolean }
  | { id: string; type: "list"; ordered: boolean; items: InlineToken[][] }
  | { id: string; type: "blockquote"; tokens: InlineToken[] }
  | { id: string; type: "paragraph"; tokens: InlineToken[] };

/**
 * 行内安全分词（支持 **加粗** 与 `行内代码`），完全不依赖 dangerouslySetInnerHTML
 */
export function parseInlineTokens(text: string): InlineToken[] {
  const tokens: InlineToken[] = [];
  const pattern = /(\*\*[^*]+\*\*|`[^`]+`)/g;
  let lastIndex = 0;
  let match: RegExpExecArray | null;

  while ((match = pattern.exec(text)) !== null) {
    if (match.index > lastIndex) {
      tokens.push({ type: "text", value: text.slice(lastIndex, match.index) });
    }
    const raw = match[0];
    if (raw.startsWith("**") && raw.endsWith("**")) {
      tokens.push({ type: "bold", value: raw.slice(2, -2) });
    } else if (raw.startsWith("`") && raw.endsWith("`")) {
      tokens.push({ type: "code", value: raw.slice(1, -1) });
    }
    lastIndex = match.index + raw.length;
  }

  if (lastIndex < text.length) {
    tokens.push({ type: "text", value: text.slice(lastIndex) });
  }

  return tokens.length > 0 ? tokens : [{ type: "text", value: text }];
}

/**
 * 流式容错 Markdown AST 块级解析器：
 * - 将流式文本拆分为稳定节点数组，供 React 按块增量渲染
 * - 显式识别未闭合代码块（closed: false），避免流式输出中途布局闪烁
 * - 无 HTML 注入，彻底规避 XSS 风险
 */
export function parseMarkdownBlocks(source: string): MarkdownBlock[] {
  if (!source.trim()) return [];

  const lines = source.replace(/\r\n/g, "\n").split("\n");
  const blocks: MarkdownBlock[] = [];

  let i = 0;
  let blockIdx = 0;

  while (i < lines.length) {
    const line = lines[i] ?? "";
    const trimmed = line.trim();

    if (!trimmed) {
      i += 1;
      continue;
    }

    // 1. 围栏代码块（支持未闭合流式态）
    if (trimmed.startsWith("```")) {
      const lang = trimmed.slice(3).trim() || "text";
      const codeLines: string[] = [];
      let closed = false;
      i += 1;

      while (i < lines.length) {
        const cur = lines[i] ?? "";
        if (cur.trim().startsWith("```")) {
          closed = true;
          i += 1;
          break;
        }
        codeLines.push(cur);
        i += 1;
      }

      blocks.push({
        id: `code-${blockIdx++}`,
        type: "code",
        lang,
        content: codeLines.join("\n"),
        closed,
      });
      continue;
    }

    // 2. 标题 (# / ## / ###)
    const headingMatch = /^(#{1,3})\s+(.+)$/.exec(trimmed);
    if (headingMatch) {
      const level = Math.min(3, headingMatch[1]!.length) as 1 | 2 | 3;
      blocks.push({
        id: `heading-${blockIdx++}`,
        type: "heading",
        level,
        tokens: parseInlineTokens(headingMatch[2]!),
      });
      i += 1;
      continue;
    }

    // 3. 引用块 (> ...)
    if (trimmed.startsWith(">")) {
      const quoteLines: string[] = [];
      while (i < lines.length && (lines[i] ?? "").trim().startsWith(">")) {
        quoteLines.push((lines[i] ?? "").trim().replace(/^>\s?/, ""));
        i += 1;
      }
      blocks.push({
        id: `quote-${blockIdx++}`,
        type: "blockquote",
        tokens: parseInlineTokens(quoteLines.join(" ")),
      });
      continue;
    }

    // 4. 无序 / 有序列表
    const unorderedMatch = /^[-*]\s+(.+)$/.exec(trimmed);
    const orderedMatch = /^\d+\.\s+(.+)$/.exec(trimmed);
    if (unorderedMatch || orderedMatch) {
      const ordered = Boolean(orderedMatch);
      const items: InlineToken[][] = [];
      const itemRegex = ordered ? /^\d+\.\s+(.+)$/ : /^[-*]\s+(.+)$/;

      while (i < lines.length) {
        const curTrimmed = (lines[i] ?? "").trim();
        const m = itemRegex.exec(curTrimmed);
        if (!m) break;
        items.push(parseInlineTokens(m[1]!));
        i += 1;
      }

      blocks.push({
        id: `list-${blockIdx++}`,
        type: "list",
        ordered,
        items,
      });
      continue;
    }

    // 5. 普通段落
    const paraLines: string[] = [trimmed];
    i += 1;
    while (i < lines.length) {
      const nextTrimmed = (lines[i] ?? "").trim();
      if (
        !nextTrimmed ||
        nextTrimmed.startsWith("```") ||
        /^#{1,3}\s+/.test(nextTrimmed) ||
        nextTrimmed.startsWith(">") ||
        /^[-*]\s+/.test(nextTrimmed) ||
        /^\d+\.\s+/.test(nextTrimmed)
      ) {
        break;
      }
      paraLines.push(nextTrimmed);
      i += 1;
    }

    blocks.push({
      id: `para-${blockIdx++}`,
      type: "paragraph",
      tokens: parseInlineTokens(paraLines.join(" ")),
    });
  }

  return blocks;
}
