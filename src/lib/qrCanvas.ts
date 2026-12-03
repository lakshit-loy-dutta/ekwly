export async function renderQrValueToSvgElement(
  value: string,
  size = 200
): Promise<SVGElement | null> {
  if (!value || typeof document === 'undefined') return null;
  try {
    const [{ createElement }, { renderToStaticMarkup }, { default: QRCode }] = await Promise.all([
      import('react'),
      import('react-dom/server'),
      import('react-qr-code'),
    ]);
    const markup = renderToStaticMarkup(createElement(QRCode, { value, size }));
    const wrapper = document.createElement('div');
    wrapper.innerHTML = markup;
    return wrapper.querySelector('svg');
  } catch {
    return null;
  }
}

export async function renderQrValueAsImage(
  value: string,
  size = 200
): Promise<HTMLImageElement | null> {
  const svgEl = await renderQrValueToSvgElement(value, size);
  if (!svgEl) return null;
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

export async function renderQrValueToPngDataUrl(
  value: string,
  size = 240,
  padding = 10
): Promise<string | null> {
  const img = await renderQrValueAsImage(value, size);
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
