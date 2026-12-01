import { beforeEach, describe, expect, it } from "vitest";
import { useProjectStore } from "@/store/useProjectStore";
import { exportProjectToMarkdown } from "@/lib/export-script";

describe("useProjectStore", () => {
  beforeEach(() => {
    useProjectStore.getState().resetProject();
  });

  it("supports undo and redo across shot creation, reorder, and deletion", () => {
    const store = useProjectStore.getState();
    const initialIds = store.present.shots.map((s) => s.id);

    const newId = store.addShot({ title: "新增反转镜头" });
    expect(useProjectStore.getState().present.shots).toHaveLength(
      initialIds.length + 1
    );

    useProjectStore.getState().reorderShots(newId, initialIds[0]!);
    expect(useProjectStore.getState().present.shots[0]?.id).toBe(newId);

    useProjectStore.getState().undo();
    expect(useProjectStore.getState().present.shots[0]?.id).toBe(initialIds[0]);

    useProjectStore.getState().undo();
    expect(useProjectStore.getState().present.shots).toHaveLength(
      initialIds.length
    );

    useProjectStore.getState().redo();
    expect(useProjectStore.getState().present.shots).toHaveLength(
      initialIds.length + 1
    );
  });

  it("does not pollute undo history with transient async task status transitions", () => {
    const firstId = useProjectStore.getState().present.shots[0]!.id;
    expect(useProjectStore.getState().past).toHaveLength(0);

    useProjectStore.getState().setShotTaskStatus(firstId, "queued");
    useProjectStore.getState().setShotTaskStatus(firstId, "generating");
    useProjectStore.getState().setShotTaskStatus(firstId, "failed", "504 超时");

    expect(useProjectStore.getState().past).toHaveLength(0);
    expect(useProjectStore.getState().present.shots[0]?.taskStatus).toBe(
      "failed"
    );
  });

  it("injects bound character consistency anchors into composed prompts", () => {
    const shotId = useProjectStore.getState().present.shots[0]!.id;
    const composed = useProjectStore.getState().composeShotPrompt(shotId);

    expect(composed).toContain("[角色一致性锚点]");
    expect(composed).toContain("肥肥");
  });

  it("attaches uploaded local media as a zero-credit version and exports Markdown script", () => {
    const shotId = useProjectStore.getState().present.shots[0]!.id;
    useProjectStore
      .getState()
      .attachUploadedMedia(shotId, "feifei-clip.mp4", "blob:mock-1", "video");

    const updatedShot = useProjectStore.getState().present.shots[0]!;
    const active = updatedShot.versions.find(
      (v) => v.versionId === updatedShot.activeVersionId
    );
    expect(active?.mediaType).toBe("video");
    expect(active?.creditsCost).toBe(0);

    const md = exportProjectToMarkdown(useProjectStore.getState().present);
    expect(md).toContain("《肥肥的日常》");
    expect(md).toContain("肥肥");
  });

  it("enforces credit budget guard when checking affordability", () => {
    const spent = useProjectStore.getState().getSpentCredits();
    useProjectStore.getState().setCreditBudget(spent + 4);

    expect(useProjectStore.getState().canAfford(4)).toBe(true);
    expect(useProjectStore.getState().canAfford(5)).toBe(false);
  });
});
