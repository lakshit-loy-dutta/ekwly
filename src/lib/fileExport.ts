import { Capacitor } from '@capacitor/core';
import { showToast } from './utils';

export type ExportOutcome = 'shared' | 'downloaded' | 'cancelled';

function blobToBase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Failed to encode file for native sharing'));
    reader.onloadend = () => {
      const result = typeof reader.result === 'string' ? reader.result : '';
      const commaIdx = result.indexOf(',');
      resolve(commaIdx >= 0 ? result.slice(commaIdx + 1) : result);
    };
    reader.readAsDataURL(blob);
  });
}

export async function exportOrShareBlob(params: {
  blob: Blob;
  fileName: string;
  mimeType: string;
  mode?: 'share' | 'download';
  title?: string;
  text?: string;
  shareToast?: string | null;
  downloadToast?: string | null;
}): Promise<ExportOutcome> {
  const {
    blob,
    fileName,
    mimeType,
    mode = 'download',
    title,
    text,
    shareToast,
    downloadToast,
  } = params;

  // Native Android / iOS Share Sheet via Capacitor Filesystem Cache
  if (Capacitor.isNativePlatform()) {
    try {
      const [{ Filesystem, Directory }, { Share }] = await Promise.all([
        import('@capacitor/filesystem'),
        import('@capacitor/share'),
      ]);
      const safeName = fileName.replace(/[^a-z0-9._-]/gi, '_');
      const base64Data = await blobToBase64(blob);
      const written = await Filesystem.writeFile({
        path: safeName,
        data: base64Data,
        directory: Directory.Cache,
      });
      await Share.share({
        title: title || safeName,
        text: text || undefined,
        url: written.uri,
        dialogTitle: title || 'Share from Ekwly',
      });
      if (shareToast) showToast(shareToast, 'success');
      return 'shared';
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message.toLowerCase() : '';
      if (msg.includes('cancel') || msg.includes('dismiss') || msg.includes('abort')) {
        return 'cancelled';
      }
      throw err;
    }
  }

  // Web Share API (PWA / Mobile Browsers)
  if (
    mode === 'share' &&
    typeof navigator !== 'undefined' &&
    typeof navigator.canShare === 'function'
  ) {
    const file = new File([blob], fileName, { type: mimeType });
    if (navigator.canShare({ files: [file] })) {
      try {
        await navigator.share({ title, text, files: [file] });
        if (shareToast) showToast(shareToast, 'success');
        return 'shared';
      } catch (err: unknown) {
        if (err instanceof Error && err.name === 'AbortError') {
          return 'cancelled';
        }
      }
    }
  }

  // Desktop Browser Download Fallback (with URL revocation)
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.download = fileName;
  anchor.href = url;
  anchor.click();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);

  if (downloadToast) showToast(downloadToast, 'success');
  return 'downloaded';
}
