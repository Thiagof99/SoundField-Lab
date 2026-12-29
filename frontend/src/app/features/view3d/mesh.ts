import { Surface, contour, edges } from '../../project/geometry';
import { LayoutValues } from '../layout-editor/layout-form';
import { Point } from '../floor-plan/geometry';

type Colour = [number, number, number];
export interface Model {
  outline: Point[];
  objects: Surface[];
  layout: LayoutValues;
  listener: Point;
  cones: boolean;
}
// Interleaved XYZ and RGB. The first two triangles sample the floor texture.
export function mesh(model: Model) {
  const { layout, outline, objects, listener, cones } = model;
  const width = layout.room.widthM!,
    depth = layout.room.depthM!,
    unit = Math.max(width, depth) / 100;
  const data: number[] = [];
  const vertex = (p: Point, z: number, c: Colour) => {
    data.push(p.x, p.y, z, ...c);
  };
  const floor: Colour = [-1, 0, 0];
  const quad = [
    { x: 0, y: 0 },
    { x: width, y: 0 },
    { x: width, y: depth },
    { x: 0, y: depth },
  ];
  for (const i of [0, 1, 2, 0, 2, 3]) vertex(quad[i], 0, floor);
  function wall(a: Point, b: Point, h: number, c: Colour) {
    vertex(a, 0, c);
    vertex(b, 0, c);
    vertex(b, h, c);
    vertex(a, 0, c);
    vertex(b, h, c);
    vertex(a, h, c);
  }
  function solid(points: Point[], h: number, c: Colour) {
    for (const { a, b } of edges(points)) {
      wall(a, b, h, [c[0] * 0.6, c[1] * 0.6, c[2] * 0.6]);
      vertex(points[0], h, c);
      vertex(a, h, c);
      vertex(b, h, c);
    }
  }
  for (const { a, b } of edges(outline)) wall(a, b, unit * 3, [0.27, 0.39, 0.54]);
  for (const obj of objects) {
    if (obj.kind === 'wall') wall(obj.a, obj.b, unit * 7, [0.76, 0.78, 0.82]);
    else solid(contour(obj), unit * 6, [0.5, 0.62, 0.72]);
  }
  function ring(p: Point, r: number, angle: number) {
    return { x: p.x + unit * r * Math.cos(angle), y: p.y + unit * r * Math.sin(angle) };
  }
  for (const s of layout.sources) {
    if (s.xM == null || s.yM == null) continue;
    const p = { x: s.xM, y: s.yM },
      angle = ((s.azimuth ?? 0) * Math.PI) / 180;
    const wedge = (a: number, b: number, length: number, h: number, c: Colour) => {
      vertex(p, h, c);
      vertex(ring(p, length, a), h, c);
      vertex(ring(p, length, b), h, c);
    };
    if (cones && s.enabled && s.beam && s.beam < 360) {
      const half = (s.beam * Math.PI) / 360;
      for (let i = 0; i < 20; i++)
        wedge(
          angle - half + (i * half) / 10,
          angle - half + ((i + 1) * half) / 10,
          12,
          unit * 0.1,
          [0.75, 0.91, 1],
        );
    }
    solid(
      Array.from({ length: 4 }, (_, i) => ring(p, 1.9, angle + Math.PI * (0.25 + i / 2))),
      unit * 5,
      s.enabled ? [0.06, 0.14, 0.25] : [0.5, 0.5, 0.5],
    );
    wedge(angle - 0.25, angle + 0.25, 4, unit * 5.1, [0.1, 0.85, 1]);
  }
  solid(
    Array.from({ length: 18 }, (_, i) => ring(listener, 1.3, (i * Math.PI) / 9)),
    unit * 4,
    [1, 1, 1],
  );
  return new Float32Array(data);
}
