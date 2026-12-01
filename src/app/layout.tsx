import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "AI Storyboard Studio · AIGC 短剧与萌宠分镜创作工作台",
  description:
    "基于 Next.js + React 19 + TypeScript + Zustand Multi-Store 架构的 AIGC 分镜拆解、角色锚点管理与时间轴预演工作台",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="zh-CN" className="dark">
      <body className="min-h-screen bg-[#0b0e14] text-zinc-100 antialiased">
        {children}
      </body>
    </html>
  );
}
