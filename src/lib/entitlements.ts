import { showToast } from './utils';

export type ExportOutcome = 'shared' | 'downloaded' | 'cancelled';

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

  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.download = fileName;
  anchor.href = url;
  anchor.click();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);

  if (downloadToast) showToast(downloadToast, 'success');
  return 'downloaded';
}
