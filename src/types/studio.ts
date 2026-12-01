export type ShotTaskStatus =
  | "idle"
  | "queued"
  | "generating"
  | "succeeded"
  | "failed";

export type AspectRatio = "9:16" | "16:9" | "1:1";

export type ShotSize = "特写" | "近景" | "中景" | "全景" | "远景";

export type CameraMove = "固定" | "缓推" | "拉远" | "跟拍" | "摇镜" | "环绕";

export interface CharacterAnchor {
  id: string;
  name: string;
  roleTag: string;
  appearancePrompt: string;
  accentColor: string;
  emoji: string;
}

export interface ShotAssetVersion {
  versionId: string;
  label: string;
  promptUsed: string;
  model: string;
  creditsCost: number;
  palette: [string, string, string];
  seed: number;
  createdAt: number;
  /** 真实图片或视频预览地址（支持静态素材路径或本地上传生成的 blob: URL） */
  mediaUrl?: string;
  mediaType?: "image" | "video";
  /** 若多个镜头共享同一条成片视频，标记本镜头在视频里的起始播放秒数 */
  clipStartSec?: number;
}

export interface StoryboardShot {
  id: string;
  title: string;
  durationSec: number;
  shotSize: ShotSize;
  cameraMove: CameraMove;
  dialogue: string;
  visualPrompt: string;
  characterIds: string[];
  taskStatus: ShotTaskStatus;
  errorMessage?: string;
  versions: ShotAssetVersion[];
  activeVersionId: string | null;
}

export interface ProjectSnapshot {
  projectTitle: string;
  aspectRatio: AspectRatio;
  creditBudget: number;
  characters: CharacterAnchor[];
  shots: StoryboardShot[];
}

export interface DirectorMessage {
  id: string;
  role: "user" | "assistant";
  content: string;
  thinking?: string;
  isStreaming?: boolean;
  status: "done" | "streaming" | "aborted" | "error";
  generatedShotCount?: number;
  createdAt: number;
}

export type SSEEvent =
  | { type: "thinking"; delta: string }
  | { type: "text"; delta: string }
  | {
      type: "shot";
      shot: Omit<
        StoryboardShot,
        "taskStatus" | "versions" | "activeVersionId" | "errorMessage"
      >;
    }
  | { type: "usage"; estimatedCredits: number; mode: "mock" | "live" }
  | { type: "error"; message: string }
  | { type: "done" };

export interface StreamGenerationPayload {
  prompt: string;
  aspectRatio: AspectRatio;
  characters: CharacterAnchor[];
  existingShotCount: number;
}
