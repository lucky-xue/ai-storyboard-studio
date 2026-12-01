/**
 * Blob ObjectURL 生命周期注册表：
 * 统一追踪本地上传图片/视频产生的 blob: URL，在版本移除、工程重置或页面卸载时主动调用
 * URL.revokeObjectURL 释放浏览器底层内存，防止长时间编辑多模态素材导致内存泄漏。
 */
const activeBlobUrls = new Set<string>();

export function createManagedObjectUrl(file: Blob): string {
  const url = URL.createObjectURL(file);
  activeBlobUrls.add(url);
  return url;
}

export function revokeManagedObjectUrl(url?: string | null): void {
  if (!url || !url.startsWith("blob:")) return;
  if (activeBlobUrls.has(url)) {
    URL.revokeObjectURL(url);
    activeBlobUrls.delete(url);
  }
}

export function revokeAllManagedObjectUrls(): void {
  for (const url of activeBlobUrls) {
    URL.revokeObjectURL(url);
  }
  activeBlobUrls.clear();
}

export function getActiveBlobUrlCount(): number {
  return activeBlobUrls.size;
}
