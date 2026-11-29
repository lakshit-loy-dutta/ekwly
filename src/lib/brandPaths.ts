/**
 * Locked v3 Master Geometry Constants (100x100 Coordinate Grid):
 * T = 13.90 | H = 85.50 | W = 76.50 | g = 4.00 | s = 8.50
 * Outer R = 12.00 | Inner Fillet = 7.00 | Tip R = 6.00
 * Mid Arm = 66% (xMidRight = 68.15) | '=' Ext = -10 (xEqStart = 37.63, eqWidth = 40.63)
 */
export const EKWLY_E_PATH =
  'M 23.75 7.25 L 82.25 7.25 A 6.00 6.00 0 0 1 88.25 13.25 L 88.25 15.15 A 6.00 6.00 0 0 1 82.25 21.15 L 36.13 21.15 A 7.00 7.00 0 0 0 29.13 28.15 L 29.13 36.05 A 7.00 7.00 0 0 0 36.13 43.05 L 62.15 43.05 A 6.00 6.00 0 0 1 68.15 49.05 L 68.15 50.95 A 6.00 6.00 0 0 1 62.15 56.95 L 36.13 56.95 A 7.00 7.00 0 0 0 29.13 63.95 L 29.13 71.85 A 7.00 7.00 0 0 0 36.13 78.85 L 82.25 78.85 A 6.00 6.00 0 0 1 88.25 84.85 L 88.25 86.75 A 6.00 6.00 0 0 1 82.25 92.75 L 23.75 92.75 A 12.00 12.00 0 0 1 11.75 80.75 L 11.75 19.25 A 12.00 12.00 0 0 1 23.75 7.25 Z';

export const KWLY_SVG_PATHS: readonly string[] = [
  'M 14 12 L 14 74',
  'M 46 34 L 18 53 L 48 74',
  'M 70 34 L 83 74 L 99 44 L 115 74 L 128 34',
  'M 152 12 L 152 65 Q 152 74 162 74',
  'M 182 34 L 200 68',
  'M 220 34 L 195 83 Q 190 91 179 89',
];

export const EKWLY_EQ_TOP = { x: 37.63, y: 25.15, width: 40.63, height: 13.9, rx: 6 } as const;
export const EKWLY_EQ_BOT = { x: 37.63, y: 60.95, width: 40.63, height: 13.9, rx: 6 } as const;

export function buildWordmarkSvgString(options?: {
  eFill?: string;
  kwlyStroke?: string;
  eqTop?: string;
  eqBot?: string;
  width?: number;
  height?: number;
}): string {
  const eFill = options?.eFill ?? '#001E3B';
  const kwlyStroke = options?.kwlyStroke ?? '#0284C7';
  const eqTop = options?.eqTop ?? '#0080FF';
  const eqBot = options?.eqBot ?? '#38BDF8';
  const width = options?.width ?? 708;
  const height = options?.height ?? 228;

  const kwlyElements = KWLY_SVG_PATHS.map((d) => `<path d="${d}" />`).join('');

  return [
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 354 114" width="${width}" height="${height}" fill="none">`,
    `<path d="${EKWLY_E_PATH}" fill="${eFill}" />`,
    `<rect x="${EKWLY_EQ_TOP.x}" y="${EKWLY_EQ_TOP.y}" width="${EKWLY_EQ_TOP.width}" height="${EKWLY_EQ_TOP.height}" rx="${EKWLY_EQ_TOP.rx}" fill="${eqTop}" />`,
    `<rect x="${EKWLY_EQ_BOT.x}" y="${EKWLY_EQ_BOT.y}" width="${EKWLY_EQ_BOT.width}" height="${EKWLY_EQ_BOT.height}" rx="${EKWLY_EQ_BOT.rx}" fill="${eqBot}" />`,
    `<g transform="translate(91.25, 4.09) scale(1.09)" stroke="${kwlyStroke}" stroke-width="15" stroke-linecap="round" stroke-linejoin="round">`,
    kwlyElements,
    '</g>',
    '</svg>',
  ].join('');
}
