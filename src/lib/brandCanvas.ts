import {
  EKWLY_E_PATH,
  EKWLY_EQ_BOT,
  EKWLY_EQ_TOP,
  KWLY_SVG_PATHS,
  buildWordmarkSvgString,
} from './brandPaths';

export function drawBrandWordmarkOnCanvas(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  scale: number
): void {
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(scale, scale);

  ctx.fillStyle = '#FFFFFF';
  ctx.fill(new Path2D(EKWLY_E_PATH));

  ctx.fillStyle = '#0080FF';
  ctx.beginPath();
  ctx.roundRect(
    EKWLY_EQ_TOP.x,
    EKWLY_EQ_TOP.y,
    EKWLY_EQ_TOP.width,
    EKWLY_EQ_TOP.height,
    EKWLY_EQ_TOP.rx
  );
  ctx.fill();

  ctx.fillStyle = '#38BDF8';
  ctx.beginPath();
  ctx.roundRect(
    EKWLY_EQ_BOT.x,
    EKWLY_EQ_BOT.y,
    EKWLY_EQ_BOT.width,
    EKWLY_EQ_BOT.height,
    EKWLY_EQ_BOT.rx
  );
  ctx.fill();

  ctx.save();
  ctx.translate(91.25, 4.09);
  ctx.scale(1.09, 1.09);
  ctx.strokeStyle = '#93C5FD';
  ctx.lineWidth = 15;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  for (const d of KWLY_SVG_PATHS) {
    ctx.stroke(new Path2D(d));
  }
  ctx.restore();

  ctx.restore();
}

export function loadSvgElementAsImage(
  svgEl: SVGElement | null | undefined
): Promise<HTMLImageElement | null> {
  if (!svgEl || typeof document === 'undefined') return Promise.resolve(null);
  return new Promise((resolve) => {
    try {
      const xml = new XMLSerializer().serializeToString(svgEl);
      const blob = new Blob([xml], { type: 'image/svg+xml;charset=utf-8' });
      const url = URL.createObjectURL(blob);
      const img = new Image();
      img.onload = () => {
        URL.revokeObjectURL(url);
        resolve(img);
      };
      img.onerror = () => {
        URL.revokeObjectURL(url);
        resolve(null);
      };
      img.src = url;
    } catch {
      resolve(null);
    }
  });
}

export async function renderSvgElementToPngDataUrl(
  svgEl: SVGElement | null | undefined,
  size = 240,
  padding = 10
): Promise<string | null> {
  const img = await loadSvgElementAsImage(svgEl);
  if (!img || typeof document === 'undefined') return null;

  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(0, 0, size, size);
  ctx.drawImage(img, padding, padding, size - padding * 2, size - padding * 2);
  return canvas.toDataURL('image/png');
}

export function renderBrandWordmarkPngDataUrl(): Promise<string | null> {
  if (typeof document === 'undefined') return Promise.resolve(null);
  const svgStr = buildWordmarkSvgString();

  return new Promise((resolve) => {
    try {
      const canvas = document.createElement('canvas');
      canvas.width = 708;
      canvas.height = 228;
      const ctx = canvas.getContext('2d');
      if (!ctx) return resolve(null);

      const blob = new Blob([svgStr], { type: 'image/svg+xml;charset=utf-8' });
      const url = URL.createObjectURL(blob);
      const img = new Image();
      img.onload = () => {
        ctx.drawImage(img, 0, 0, 708, 228);
        URL.revokeObjectURL(url);
        resolve(canvas.toDataURL('image/png'));
      };
      img.onerror = () => {
        URL.revokeObjectURL(url);
        resolve(null);
      };
      img.src = url;
    } catch {
      resolve(null);
    }
  });
}
