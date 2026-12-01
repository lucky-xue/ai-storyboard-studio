import type { ProjectSnapshot } from "@/types/studio";

export function exportProjectToMarkdown(project: ProjectSnapshot): string {
  const totalSec = project.shots.reduce((sum, s) => sum + s.durationSec, 0);
  const lines: string[] = [
    `# ${project.projectTitle}`,
    "",
    `- **画幅比例**：${project.aspectRatio}`,
    `- **镜头总数**：${project.shots.length} 镜（总时长 ${totalSec.toFixed(1)} 秒）`,
    `- **积分预算上限**：${project.creditBudget} 积分`,
    "",
    "## 一、角色一致性锚点（Character Anchors）",
    "",
  ];

  if (project.characters.length === 0) {
    lines.push("- 暂未配置角色锚点");
  } else {
    for (const ch of project.characters) {
      lines.push(
        `- **${ch.emoji} ${ch.name}**（${ch.roleTag}）：${ch.appearancePrompt}`
      );
    }
  }

  lines.push("", "## 二、分镜脚本与提示词清单", "");

  project.shots.forEach((shot, idx) => {
    const bound = project.characters.filter((c) =>
      shot.characterIds.includes(c.id)
    );
    const activeVer = shot.versions.find(
      (v) => v.versionId === shot.activeVersionId
    );
    lines.push(
      `### 镜头 #${idx + 1}：${shot.title}`,
      `- **参数**：${shot.shotSize} · ${shot.cameraMove} · ${shot.durationSec}s`,
      `- **绑定角色**：${bound.length > 0 ? bound.map((c) => c.name).join("、") : "无"}`,
      `- **台词 / 旁白**：${shot.dialogue || "（无）"}`,
      `- **画面提示词**：${shot.visualPrompt}`,
      `- **当前选用版本**：${activeVer ? `${activeVer.label} (${activeVer.model})` : "待生成"}`,
      ""
    );
  });

  return lines.join("\n");
}

export function triggerTextDownload(
  filename: string,
  content: string,
  mimeType: string
): void {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  // 延迟释放确保浏览器完成下载句柄接管
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
