import { create } from "zustand";
import { INITIAL_PROJECT } from "@/data/initial-project";
import { pickPalette } from "@/lib/cn";
import { revokeAllManagedObjectUrls } from "@/lib/blob-registry";
import type {
  AspectRatio,
  CharacterAnchor,
  ProjectSnapshot,
  ShotAssetVersion,
  ShotTaskStatus,
  StoryboardShot,
} from "@/types/studio";

const MAX_HISTORY = 40;
const STORAGE_KEY = "ai-storyboard-studio:project:v2";

function cloneSnapshot(snapshot: ProjectSnapshot): ProjectSnapshot {
  return structuredClone(snapshot);
}

/** 存入历史栈前剥离瞬态异步状态，避免撤销其他镜头编辑时把已完成镜头回滚回 generating */
function cloneForHistory(snapshot: ProjectSnapshot): ProjectSnapshot {
  const copy = structuredClone(snapshot);
  for (const shot of copy.shots) {
    if (shot.taskStatus === "queued" || shot.taskStatus === "generating") {
      shot.taskStatus = shot.versions.length > 0 ? "succeeded" : "idle";
      shot.errorMessage = undefined;
    }
  }
  return copy;
}

/** 持久化前过滤掉临时 blob: URL，避免刷新后产生失效媒体句柄 */
function sanitizeForStorage(snapshot: ProjectSnapshot): ProjectSnapshot {
  const copy = cloneSnapshot(snapshot);
  for (const shot of copy.shots) {
    shot.versions = shot.versions.filter(
      (v) => !v.mediaUrl || !v.mediaUrl.startsWith("blob:")
    );
    if (
      shot.activeVersionId &&
      !shot.versions.some((v) => v.versionId === shot.activeVersionId)
    ) {
      shot.activeVersionId =
        shot.versions[shot.versions.length - 1]?.versionId ?? null;
    }
    if (shot.taskStatus === "queued" || shot.taskStatus === "generating") {
      shot.taskStatus = shot.versions.length > 0 ? "succeeded" : "idle";
    }
  }
  return copy;
}

function saveToLocalStorage(snapshot: ProjectSnapshot): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(
      STORAGE_KEY,
      JSON.stringify(sanitizeForStorage(snapshot))
    );
  } catch {
    // ignore storage quota errors
  }
}

function computeSpentCredits(shots: StoryboardShot[]): number {
  return shots.reduce(
    (sum, shot) =>
      sum + shot.versions.reduce((vSum, v) => vSum + v.creditsCost, 0),
    0
  );
}

export interface ProjectStoreState {
  present: ProjectSnapshot;
  past: ProjectSnapshot[];
  future: ProjectSnapshot[];
  selectedShotId: string | null;

  // Derived helpers
  getSpentCredits: () => number;
  getRemainingCredits: () => number;
  canAfford: (cost: number) => boolean;
  composeShotPrompt: (shotId: string) => string;

  // Undo / Redo
  undo: () => void;
  redo: () => void;
  canUndo: () => boolean;
  canRedo: () => boolean;

  // Project metadata
  setProjectTitle: (title: string) => void;
  setAspectRatio: (ratio: AspectRatio) => void;
  setCreditBudget: (budget: number) => void;

  // Selection
  selectShot: (shotId: string | null) => void;

  // Character anchor CRUD
  addCharacter: (character: Omit<CharacterAnchor, "id">) => void;
  removeCharacter: (characterId: string) => void;

  // Shot CRUD & DnD reorder (all push undo history)
  addShot: (
    shot?: Partial<Omit<StoryboardShot, "id" | "versions" | "activeVersionId">>
  ) => string;
  appendStreamedShot: (
    shot: Omit<
      StoryboardShot,
      "taskStatus" | "versions" | "activeVersionId" | "errorMessage"
    >
  ) => void;
  updateShot: (
    shotId: string,
    patch: Partial<
      Pick<
        StoryboardShot,
        | "title"
        | "durationSec"
        | "shotSize"
        | "cameraMove"
        | "dialogue"
        | "visualPrompt"
        | "characterIds"
      >
    >
  ) => void;
  deleteShot: (shotId: string) => void;
  reorderShots: (activeId: string, overId: string) => void;

  // Async task state machine (non-undoable transient transitions)
  setShotTaskStatus: (
    shotId: string,
    status: ShotTaskStatus,
    errorMessage?: string
  ) => void;
  commitShotVersion: (shotId: string, version: ShotAssetVersion) => void;
  attachUploadedMedia: (
    shotId: string,
    fileName: string,
    mediaUrl: string,
    mediaType: "image" | "video"
  ) => void;
  switchShotVersion: (shotId: string, versionId: string) => void;

  // Persistence & Reset
  hydrateFromStorage: () => void;
  resetProject: () => void;
}

function pushUndoable(
  state: ProjectStoreState,
  updater: (draft: ProjectSnapshot) => void
): Pick<ProjectStoreState, "present" | "past" | "future"> {
  const previous = cloneForHistory(state.present);
  const next = cloneSnapshot(state.present);
  updater(next);
  saveToLocalStorage(next);
  const nextPast = [...state.past, previous].slice(-MAX_HISTORY);
  return {
    present: next,
    past: nextPast,
    future: [],
  };
}

export const useProjectStore = create<ProjectStoreState>((set, get) => ({
  present: cloneSnapshot(INITIAL_PROJECT),
  past: [],
  future: [],
  selectedShotId: INITIAL_PROJECT.shots[0]?.id ?? null,

  getSpentCredits: () => computeSpentCredits(get().present.shots),

  getRemainingCredits: () => {
    const spent = computeSpentCredits(get().present.shots);
    return Math.max(0, get().present.creditBudget - spent);
  },

  canAfford: (cost: number) => {
    const spent = computeSpentCredits(get().present.shots);
    return spent + cost <= get().present.creditBudget;
  },

  composeShotPrompt: (shotId: string) => {
    const { present } = get();
    const shot = present.shots.find((s) => s.id === shotId);
    if (!shot) return "";
    const boundChars = present.characters.filter((c) =>
      shot.characterIds.includes(c.id)
    );
    const anchorPrefix =
      boundChars.length > 0
        ? `[角色一致性锚点] ${boundChars
            .map((c) => `${c.name}(${c.appearancePrompt})`)
            .join("；")}\n`
        : "";
    return `${anchorPrefix}[镜头] ${shot.shotSize} · ${shot.cameraMove} · ${shot.durationSec}s · ${present.aspectRatio}\n[画面] ${shot.visualPrompt}`;
  },

  canUndo: () => get().past.length > 0,
  canRedo: () => get().future.length > 0,

  undo: () =>
    set((state) => {
      if (state.past.length === 0) return state;
      const previous = state.past[state.past.length - 1]!;
      const nextPast = state.past.slice(0, -1);
      const nextFuture = [cloneForHistory(state.present), ...state.future].slice(
        0,
        MAX_HISTORY
      );
      // 保留当前仍在运行的瞬态任务状态，不被历史快照覆盖
      const liveRuntimeMap = new Map(
        state.present.shots.map((s) => [s.id, { taskStatus: s.taskStatus, errorMessage: s.errorMessage }])
      );
      const restored = cloneForHistory(previous);
      for (const shot of restored.shots) {
        const live = liveRuntimeMap.get(shot.id);
        if (live && (live.taskStatus === "queued" || live.taskStatus === "generating")) {
          shot.taskStatus = live.taskStatus;
          shot.errorMessage = live.errorMessage;
        }
      }
      const nextSelected = restored.shots.some(
        (s) => s.id === state.selectedShotId
      )
        ? state.selectedShotId
        : restored.shots[0]?.id ?? null;

      return {
        present: restored,
        past: nextPast,
        future: nextFuture,
        selectedShotId: nextSelected,
      };
    }),

  redo: () =>
    set((state) => {
      if (state.future.length === 0) return state;
      const next = state.future[0]!;
      const nextFuture = state.future.slice(1);
      const nextPast = [...state.past, cloneForHistory(state.present)].slice(
        -MAX_HISTORY
      );
      const restored = cloneForHistory(next);
      const nextSelected = restored.shots.some((s) => s.id === state.selectedShotId)
        ? state.selectedShotId
        : restored.shots[0]?.id ?? null;

      return {
        present: restored,
        past: nextPast,
        future: nextFuture,
        selectedShotId: nextSelected,
      };
    }),

  setProjectTitle: (projectTitle) =>
    set((state) =>
      pushUndoable(state, (draft) => {
        draft.projectTitle = projectTitle;
      })
    ),

  setAspectRatio: (aspectRatio) =>
    set((state) =>
      pushUndoable(state, (draft) => {
        draft.aspectRatio = aspectRatio;
      })
    ),

  setCreditBudget: (creditBudget) =>
    set((state) =>
      pushUndoable(state, (draft) => {
        draft.creditBudget = Math.max(5, Math.min(500, creditBudget));
      })
    ),

  selectShot: (shotId) => set({ selectedShotId: shotId }),

  addCharacter: (character) =>
    set((state) =>
      pushUndoable(state, (draft) => {
        draft.characters.push({
          ...character,
          id: `char-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        });
      })
    ),

  removeCharacter: (characterId) =>
    set((state) =>
      pushUndoable(state, (draft) => {
        draft.characters = draft.characters.filter((c) => c.id !== characterId);
        for (const shot of draft.shots) {
          shot.characterIds = shot.characterIds.filter(
            (id) => id !== characterId
          );
        }
      })
    ),

  addShot: (partial) => {
    const newId = `shot-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`;
    set((state) => {
      const nextCount = state.present.shots.length + 1;
      const defaultCharId = state.present.characters[0]?.id;
      const updated = pushUndoable(state, (draft) => {
        draft.shots.push({
          id: newId,
          title: partial?.title ?? `镜头 ${nextCount} · 新分镜`,
          durationSec: partial?.durationSec ?? 4,
          shotSize: partial?.shotSize ?? "中景",
          cameraMove: partial?.cameraMove ?? "缓推",
          dialogue: partial?.dialogue ?? "（在此输入角色台词或旁白）",
          visualPrompt:
            partial?.visualPrompt ?? "温暖自然光，主角进入画面并做出表情特写",
          characterIds:
            partial?.characterIds ?? (defaultCharId ? [defaultCharId] : []),
          taskStatus: "idle",
          versions: [],
          activeVersionId: null,
        });
      });
      return { ...updated, selectedShotId: newId };
    });
    return newId;
  },

  appendStreamedShot: (incoming) =>
    set((state) => {
      const safeId = state.present.shots.some((s) => s.id === incoming.id)
        ? `${incoming.id}-${Date.now().toString(36)}`
        : incoming.id;
      const updated = pushUndoable(state, (draft) => {
        draft.shots.push({
          ...incoming,
          id: safeId,
          taskStatus: "idle",
          versions: [],
          activeVersionId: null,
        });
      });
      return { ...updated, selectedShotId: safeId };
    }),

  updateShot: (shotId, patch) =>
    set((state) =>
      pushUndoable(state, (draft) => {
        const target = draft.shots.find((s) => s.id === shotId);
        if (target) {
          Object.assign(target, patch);
        }
      })
    ),

  deleteShot: (shotId) =>
    set((state) => {
      const updated = pushUndoable(state, (draft) => {
        draft.shots = draft.shots.filter((s) => s.id !== shotId);
      });
      const nextSelected =
        state.selectedShotId === shotId
          ? updated.present.shots[0]?.id ?? null
          : state.selectedShotId;
      return { ...updated, selectedShotId: nextSelected };
    }),

  reorderShots: (activeId, overId) =>
    set((state) => {
      if (activeId === overId) return state;
      const oldIndex = state.present.shots.findIndex((s) => s.id === activeId);
      const newIndex = state.present.shots.findIndex((s) => s.id === overId);
      if (oldIndex === -1 || newIndex === -1) return state;

      return pushUndoable(state, (draft) => {
        const [moved] = draft.shots.splice(oldIndex, 1);
        if (moved) {
          draft.shots.splice(newIndex, 0, moved);
        }
      });
    }),

  setShotTaskStatus: (shotId, status, errorMessage) =>
    set((state) => ({
      present: {
        ...state.present,
        shots: state.present.shots.map((shot) =>
          shot.id === shotId
            ? {
                ...shot,
                taskStatus: status,
                errorMessage: status === "failed" ? errorMessage : undefined,
              }
            : shot
        ),
      },
    })),

  commitShotVersion: (shotId, version) =>
    set((state) => {
      const nextPresent: ProjectSnapshot = {
        ...state.present,
        shots: state.present.shots.map((shot) =>
          shot.id === shotId
            ? {
                ...shot,
                taskStatus: "succeeded",
                errorMessage: undefined,
                versions: [...shot.versions, version],
                activeVersionId: version.versionId,
              }
            : shot
        ),
      };
      saveToLocalStorage(nextPresent);
      return { present: nextPresent };
    }),

  attachUploadedMedia: (shotId, fileName, mediaUrl, mediaType) =>
    set((state) =>
      pushUndoable(state, (draft) => {
        const shot = draft.shots.find((s) => s.id === shotId);
        if (!shot) return;
        const nextIndex = shot.versions.length + 1;
        const shortName = fileName.replace(/\.[^.]+$/, "").slice(0, 14);
        const version: ShotAssetVersion = {
          versionId: `v-local-${Date.now()}`,
          label: `v${nextIndex} · ${shortName}`,
          promptUsed: `本地上传${mediaType === "video" ? "视频" : "图片"}：${fileName}`,
          model: "local_upload",
          creditsCost: 0,
          palette: pickPalette(nextIndex),
          seed: nextIndex * 100,
          createdAt: Date.now(),
          mediaUrl,
          mediaType,
          clipStartSec: 0,
        };
        shot.taskStatus = "succeeded";
        shot.errorMessage = undefined;
        shot.versions.push(version);
        shot.activeVersionId = version.versionId;
      })
    ),

  switchShotVersion: (shotId, versionId) =>
    set((state) =>
      pushUndoable(state, (draft) => {
        const shot = draft.shots.find((s) => s.id === shotId);
        if (shot && shot.versions.some((v) => v.versionId === versionId)) {
          shot.activeVersionId = versionId;
        }
      })
    ),

  hydrateFromStorage: () => {
    if (typeof window === "undefined") return;
    try {
      const raw = window.localStorage.getItem(STORAGE_KEY);
      if (!raw) return;
      const parsed = JSON.parse(raw) as ProjectSnapshot;
      if (parsed && Array.isArray(parsed.shots) && Array.isArray(parsed.characters)) {
        set({
          present: parsed,
          selectedShotId: parsed.shots[0]?.id ?? null,
        });
      }
    } catch {
      // ignore corrupted storage
    }
  },

  resetProject: () => {
    revokeAllManagedObjectUrls();
    if (typeof window !== "undefined") {
      try {
        window.localStorage.removeItem(STORAGE_KEY);
      } catch {
        // ignore
      }
    }
    set({
      present: cloneSnapshot(INITIAL_PROJECT),
      past: [],
      future: [],
      selectedShotId: INITIAL_PROJECT.shots[0]?.id ?? null,
    });
  },
}));
