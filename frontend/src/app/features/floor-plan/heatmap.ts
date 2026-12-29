import { CoverageResponse } from '../../core/api/contracts';
import { clamp, sample } from './geometry';

export const palette = [
  '#10236d',
  '#1365ec',
  '#00d5ec',
  '#39d681',
  '#f3e847',
  '#ff922b',
  '#ef3945',
];
const stops = palette.map((hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)));

export function paintField(
  data: Uint8ClampedArray,
  width: number,
  height: number,
  grid: CoverageResponse,
  low: number,
  high: number,
) {
  let i = 0;
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++, i += 4) {
      const level = sample(grid, (x + 0.5) / width, (y + 0.5) / height);
      if (level === null) {
        data[i + 3] = 0;
        continue;
      }
      const t = clamp((level - low) / (high - low), 1) * (stops.length - 1);
      const index = Math.min(Math.floor(t), stops.length - 2);
      for (let channel = 0; channel < 3; channel++) {
        const a = stops[index][channel];
        data[i + channel] = a + (stops[index + 1][channel] - a) * (t - index);
      }
      data[i + 3] = 255;
    }
  }
}

// Cache a bounded, interpolated colour image independently of marker positions or DPR.
export function heatmap(grid: CoverageResponse, low: number, high: number) {
  const image = document.createElement('canvas');
  image.width = Math.max(256, grid.columns * 2);
  image.height = Math.max(256, grid.rows * 2);
  const ctx = image.getContext('2d');
  if (!ctx) return null;
  const pixels = ctx.createImageData(image.width, image.height);
  paintField(pixels.data, image.width, image.height, grid, low, high);
  ctx.putImageData(pixels, 0, 0);
  return image;
}
