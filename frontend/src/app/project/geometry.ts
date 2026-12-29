import type { Room } from '../core/api/contracts';
import { Point } from '../features/floor-plan/geometry';

export interface Surface {
  kind: 'wall' | 'box' | 'column';
  a: Point;
  b: Point;
  material: string;
  loss: number;
  reflection: number;
  reflect: boolean;
}
export const distance = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y);
export const mid = (a: Point, b: Point) => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 });
export function boundary(room: Room, vertices: Point[]) {
  return vertices.length
    ? vertices
    : [
        { x: 0, y: 0 },
        { x: room.widthM, y: 0 },
        { x: room.widthM, y: room.depthM },
        { x: 0, y: room.depthM },
      ];
}
export function edges(poly: Point[]) {
  return poly.map((a, i) => ({ a, b: poly[(i + 1) % poly.length] }));
}
export function metrics(poly: Point[]) {
  const sides = edges(poly);
  return {
    area: Math.abs(sides.reduce((n, { a, b }) => n + a.x * b.y - b.x * a.y, 0)) / 2,
    perimeter: sides.reduce((n, { a, b }) => n + distance(a, b), 0),
  };
}
const eps = 1e-8;
function side(a: Point, b: Point, p: Point) {
  const n = (b.x - a.x) * (p.y - a.y) - (b.y - a.y) * (p.x - a.x);
  return Math.abs(n) < eps ? 0 : Math.sign(n);
}
function on(a: Point, b: Point, p: Point) {
  return !side(a, b, p) && (p.x - a.x) * (p.x - b.x) + (p.y - a.y) * (p.y - b.y) <= eps;
}
export function intersects(a: Point, b: Point, c: Point, d: Point) {
  return (
    (side(a, b, c) * side(a, b, d) < 0 && side(c, d, a) * side(c, d, b) < 0) ||
    on(a, b, c) ||
    on(a, b, d) ||
    on(c, d, a) ||
    on(c, d, b)
  );
}
export function inside(poly: Point[], p: Point) {
  let odd = false;
  for (const { a, b } of edges(poly)) {
    if (on(a, b, p)) return true;
    if (a.y > p.y !== b.y > p.y && p.x < a.x + ((b.x - a.x) * (p.y - a.y)) / (b.y - a.y))
      odd = !odd;
  }
  return odd;
}
export function validPolygon(poly: Point[]) {
  if (poly.length < 3 || poly.length > 32 || metrics(poly).area < eps) return false;
  const sides = edges(poly);
  return sides.every(({ a, b }, i) => {
    const next = sides[(i + 1) % sides.length].b;
    if (distance(a, b) < 0.001 || on(a, b, next) || on(b, next, a)) return false;
    return !sides.some(
      ({ a: c, b: d }, j) =>
        j > i + 1 && !(i === 0 && j === sides.length - 1) && intersects(a, b, c, d),
    );
  });
}
export function occupied(s: Surface, p: Point) {
  const { a, b } = s;
  return s.kind === 'column'
    ? distance(a, p) <= distance(a, b)
    : s.kind === 'box' && (p.x - a.x) * (p.x - b.x) <= 0 && (p.y - a.y) * (p.y - b.y) <= 0;
}
export function contour(s: Surface) {
  const { a, b } = s;
  if (s.kind === 'wall') return [a, b];
  if (s.kind === 'box') return [a, { x: b.x, y: a.y }, b, { x: a.x, y: b.y }];
  const r = distance(a, b);
  return Array.from({ length: 48 }, (_, i) => ({
    x: a.x + r * Math.cos((i * Math.PI) / 24),
    y: a.y + r * Math.sin((i * Math.PI) / 24),
  }));
}
export function azimuth(p: Point, target: Point) {
  return ((Math.atan2(target.y - p.y, target.x - p.x) * 180) / Math.PI + 360) % 360;
}

// Require the complete shape to fit, including edges that span a concave notch.
export function fits(poly: Point[], s: Surface) {
  const sides = edges(poly);
  if (s.kind === 'column') {
    if (!inside(poly, s.a)) return false;
    return sides.every(({ a, b }) => {
      const x = b.x - a.x,
        y = b.y - a.y;
      const t = Math.min(1, Math.max(0, ((s.a.x - a.x) * x + (s.a.y - a.y) * y) / (x * x + y * y)));
      return distance(s.a, { x: a.x + t * x, y: a.y + t * y }) + eps >= distance(s.a, s.b);
    });
  }
  return edges(contour(s)).every(({ a, b }) => {
    if (!inside(poly, a)) return false;
    if (
      sides.some(
        ({ a: c, b: d }) => side(a, b, c) * side(a, b, d) < 0 && side(c, d, a) * side(c, d, b) < 0,
      )
    )
      return false;
    const points = [a, b, ...poly.filter((q) => on(a, b, q))].sort(
      (p, q) => distance(a, p) - distance(a, q),
    );
    return points.every((p, i) => !i || inside(poly, mid(p, points[i - 1])));
  });
}
