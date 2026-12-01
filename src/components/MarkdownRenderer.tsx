"use client";

import React, { useMemo, useState } from "react";
import { Check, Copy } from "lucide-react";
import {
  parseMarkdownBlocks,
  type InlineToken,
  type MarkdownBlock,
} from "@/lib/markdown-ast";

function InlineRenderer({ tokens }: { tokens: InlineToken[] }) {
  return (
    <>
      {tokens.map((token, idx) => {
        if (token.type === "bold") {
          return (
            <strong key={idx} className="font-semibold text-zinc-50">
              {token.value}
            </strong>
          );
        }
        if (token.type === "code") {
          return (
            <code
              key={idx}
              className="rounded bg-zinc-800/90 px-1.5 py-0.5 font-mono text-[11px] text-amber-300"
            >
              {token.value}
            </code>
          );
        }
        return <React.Fragment key={idx}>{token.value}</React.Fragment>;
      })}
    </>
  );
}

function CodeBlock({
  lang,
  content,
  closed,
}: {
  lang: string;
  content: string;
  closed: boolean;
}) {
  const [copied, setCopied] = useState(false);

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(content);
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch {
      // ignore clipboard errors in restricted environments
    }
  };

  return (
    <div className="my-2 overflow-hidden rounded-lg border border-zinc-800 bg-[#0d1118]">
      <div className="flex items-center justify-between border-b border-zinc-800/80 bg-zinc-900/80 px-2.5 py-1 text-[11px] text-zinc-400">
        <span className="flex items-center gap-1.5 font-mono">
          <span>{lang}</span>
          {!closed && (
            <span className="inline-flex items-center gap-1 text-amber-400">
              <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-amber-400" />
              流式输出中
            </span>
          )}
        </span>
        <button
          type="button"
          onClick={handleCopy}
          className="inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-zinc-400 transition hover:bg-zinc-800 hover:text-zinc-100"
        >
          {copied ? (
            <>
              <Check className="h-3 w-3 text-emerald-400" />
              已复制
            </>
          ) : (
            <>
              <Copy className="h-3 w-3" />
              复制
            </>
          )}
        </button>
      </div>
      <pre className="overflow-x-auto p-2.5 font-mono text-[11.5px] leading-relaxed text-zinc-200">
        <code>{content}</code>
      </pre>
    </div>
  );
}

const BlockNode = React.memo(function BlockNode({
  block,
}: {
  block: MarkdownBlock;
}) {
  switch (block.type) {
    case "heading": {
      const cls =
        block.level === 1
          ? "mt-2 mb-1 text-sm font-bold text-zinc-50"
          : block.level === 2
            ? "mt-2 mb-1 text-[13px] font-bold text-zinc-100"
            : "mt-1.5 mb-1 text-xs font-semibold text-amber-300";
      return (
        <div className={cls}>
          <InlineRenderer tokens={block.tokens} />
        </div>
      );
    }
    case "code":
      return (
        <CodeBlock
          lang={block.lang}
          content={block.content}
          closed={block.closed}
        />
      );
    case "blockquote":
      return (
        <blockquote className="my-1.5 border-l-2 border-amber-500/70 bg-amber-500/5 py-1 pl-2.5 pr-2 text-xs text-zinc-300">
          <InlineRenderer tokens={block.tokens} />
        </blockquote>
      );
    case "list": {
      const ListTag = block.ordered ? "ol" : "ul";
      return (
        <ListTag
          className={`my-1.5 space-y-1 pl-4 text-xs leading-relaxed text-zinc-300 ${
            block.ordered ? "list-decimal" : "list-disc"
          }`}
        >
          {block.items.map((item, idx) => (
            <li key={idx}>
              <InlineRenderer tokens={item} />
            </li>
          ))}
        </ListTag>
      );
    }
    case "paragraph":
      return (
        <p className="my-1 text-xs leading-relaxed text-zinc-300">
          <InlineRenderer tokens={block.tokens} />
        </p>
      );
  }
});

/**
 * 基于 AST 块级节点的流式安全渲染组件：
 * - 零 dangerouslySetInnerHTML，避免 XSS 与流式全量 DOM 重绘
 * - 配合 React.memo 保证已闭合的历史块不重复渲染
 */
export const MarkdownRenderer = React.memo(function MarkdownRenderer({
  content,
}: {
  content: string;
}) {
  const blocks = useMemo(() => parseMarkdownBlocks(content), [content]);

  if (blocks.length === 0) return null;

  return (
    <div className="space-y-0.5">
      {blocks.map((block) => (
        <BlockNode key={block.id} block={block} />
      ))}
    </div>
  );
});
