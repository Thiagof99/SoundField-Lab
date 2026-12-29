import { CoverageResponse, Room } from '../../core/api/contracts';

export interface Point {
  x: number;
  y: number;
}
export interface Plot extends Point {
  width: number;
  height: number;
}

export function clamp(n: number, max: number) {
  return Math.max(0, Math.min(max, n));
}

// All geometry uses CSS pixels. Only the canvas backing store uses device pixels.
export function fitRoom(room: Room, width: number, height: number): Plot {
  const left = width < 500 ? 32 : 45;
  const innerWidth = Math.max(1, width - left - 22);
  const innerHeight = Math.max(1, height - 56);
  const ratio = room.widthM / room.depthM;
  const w = Math.max(Number.MIN_VALUE, Math.min(innerWidth, innerHeight * ratio));
  const h = Math.max(Number.MIN_VALUE, Math.min(innerHeight, innerWidth / ratio));
  return { x: left + (innerWidth - w) / 2, y: 24 + (innerHeight - h) / 2, width: w, height: h };
}

export function toPixel(p: Point, room: Room, plot: Plot): Point {
  return {
    x: plot.x + (p.x / room.widthM) * plot.width,
    y: plot.y + (p.y / room.depthM) * plot.height,
  };
}

export function toRoom(p: Point, room: Room, plot: Plot): Point {
  return {
    x: clamp((p.x - plot.x) / plot.width, 1) * room.widthM,
    y: clamp((p.y - plot.y) / plot.height, 1) * room.depthM,
  };
}

// Samples represent cell centres. Extend the nearest centre to each wall.
// A missing value with nonzero weight makes the measurement unavailable.
export function sample(grid: CoverageResponse, u: number, v: number): number | null {
  const { columns, rows, valuesDb } = grid;
  const x = clamp(u * columns - 0.5, columns - 1);
  const y = clamp(v * rows - 0.5, rows - 1);
  const col = Math.floor(x);
  const row = Math.floor(y);
  const i = row * columns + col;
  const right = i + (col === x ? 0 : 1);
  const top = blend(valuesDb[i], valuesDb[right], x - col);
  if (row === y) return top;
  return blend(top, blend(valuesDb[i + columns], valuesDb[right + columns], x - col), y - row);
}

function blend(a: number | null, b: number | null, weight: number) {
  if (weight === 0) return a;
  return a === null || b === null ? null : a + (b - a) * weight;
}

export function measure(grid: CoverageResponse, room: Room, p: Point) {
  return sample(grid, p.x / room.widthM, p.y / room.depthM);
}
