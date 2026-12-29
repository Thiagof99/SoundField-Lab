import { CoverageRequest, Environment, Room } from '../core/api/contracts';
import { Point } from '../features/floor-plan/geometry';
import { demo, example } from '../features/layout-editor/layout-form';
import { boundary, occupied, inside, validPolygon, distance, Surface, fits } from './geometry';

export interface Background {
  data: string;
  x: number;
  y: number;
  width: number;
  rotation: number;
  opacity: number;
  visible: boolean;
  locked: boolean;
  calibration?: { a: Point; b: Point; metres: number };
}
export interface Project {
  version: 1;
  name: string;
  layout: CoverageRequest;
  environment: Environment;
  listener: Point;
  background: Background | null;
  preferences: {
    heat: boolean;
    grid: boolean;
    stage: boolean;
    cones: boolean;
    auto: boolean;
    low: number;
    high: number;
    snap: number;
  };
}
export const materials: Record<string, [number, number]> = {
  Concrete: [25, 3],
  Glass: [12, 5],
  Drywall: [15, 7],
  Wood: [9, 8],
  'Acoustic curtain': [5, 15],
  Custom: [10, 6],
};
export function surface(kind: Surface['kind'], a: Point, b: Point): Surface {
  return { kind, a, b, material: 'Wood', loss: 9, reflection: 8, reflect: kind === 'wall' };
}
export const scenes = [
  'Standard hall',
  'Reference room',
  'Directional pair',
  'L-shaped room',
  'Reflections',
  'Empty room',
];
export function scene(index = 0): Project {
  const p: Project = {
    version: 1,
    name: scenes[index],
    layout: structuredClone(index === 1 ? example : demo),
    environment: { mode: 'free', polygon: [], surfaces: [], boundaryLoss: 6 },
    listener: index === 1 ? { x: 3, y: 1 } : { x: 10, y: 8 },
    preferences: {
      heat: true,
      grid: true,
      stage: true,
      cones: true,
      auto: true,
      low: 70,
      high: 90,
      snap: 0,
    },
    background: null,
  };
  if (index >= 2) p.environment.mode = 'direct';
  if (index === 2)
    p.layout.sources = p.layout.sources.map((s, i) => ({
      ...s,
      azimuth: i ? 110 : 70,
      beam: 60,
      offAxis: 24,
    }));
  if (index === 3) {
    p.environment.polygon = [
      [0, 0],
      [20, 0],
      [20, 6],
      [12, 6],
      [12, 12],
      [0, 12],
    ].map(([x, y]) => ({ x, y }));
    p.environment.surfaces = [
      surface('wall', { x: 11, y: 1 }, { x: 11, y: 5 }),
      surface('box', { x: 3, y: 5 }, { x: 6, y: 7 }),
    ];
  }
  if (index === 4) {
    p.environment.mode = 'reflections';
    p.layout.columns = 80;
    p.layout.rows = 48;
    p.layout.sources.pop();
  }
  if (index === 5) {
    p.name = 'Untitled';
    p.layout.sources = [];
  }
  return p;
}
export function within(n: unknown, min: number, max: number): n is number {
  return typeof n === 'number' && Number.isFinite(n) && n >= min && n <= max;
}
export function inRoom(p: Point, r: Room) {
  return p && within(p.x, 0, r.widthM) && within(p.y, 0, r.depthM);
}
export function environmentIssue(r: Room, env: Environment): string {
  const { polygon, surfaces, boundaryLoss, mode } = env;
  if (!['free', 'direct', 'reflections'].includes(mode) || !within(boundaryLoss, 0, 60))
    return 'Check simulation settings.';
  if (
    !Array.isArray(polygon) ||
    (polygon.length && (!validPolygon(polygon) || !polygon.every((v) => inRoom(v, r))))
  )
    return 'Use a simple polygon with 3–32 vertices inside the room bounds.';
  if (!Array.isArray(surfaces) || surfaces.length > 24) return 'Use up to 24 objects.';
  const shape = boundary(r, polygon);
  for (const s of surfaces) {
    if (
      !['box', 'wall', 'column'].includes(s.kind) ||
      !inRoom(s.a, r) ||
      !inRoom(s.b, r) ||
      !within(s.loss, 0, 60) ||
      !within(s.reflection, 0, 60) ||
      typeof s.reflect !== 'boolean' ||
      typeof s.material !== 'string' ||
      !Object.hasOwn(materials, s.material)
    )
      return 'Check object coordinates, material and losses (0–60 dB).';
    if (
      distance(s.a, s.b) < 0.001 ||
      (s.kind === 'box' && Math.min(Math.abs(s.a.x - s.b.x), Math.abs(s.a.y - s.b.y)) < 0.001)
    )
      return 'Object dimensions must be at least 1 mm.';
    if (!fits(shape, s)) return 'Keep objects inside the room.';
  }
  return '';
}
export function issue(layout: CoverageRequest, env: Environment) {
  const error = environmentIssue(layout.room, env);
  if (error) return error;
  const poly = boundary(layout.room, env.polygon);
  for (const s of layout.sources) {
    const p = { x: s.xM, y: s.yM };
    if (!inside(poly, p) || env.surfaces.some((o) => occupied(o, p)))
      return 'Move speaker ' + s.id + ' inside the room and outside solid objects.';
  }
  return '';
}
export const fileLimit = 5 * 1024 * 1024;
export function parseProject(text: string): Project {
  if (text.length > fileLimit || new Blob([text]).size > fileLimit)
    throw Error('Project exceeds 5 MiB.');
  let p: Project;
  try {
    p = JSON.parse(text);
  } catch {
    throw Error('Malformed project JSON.');
  }
  if (p?.version !== 1) throw Error('Unsupported project version. Expected version 1.');
  try {
    const { layout: l, preferences: v, environment: e, background: bg } = p,
      r = l.room;
    const flag = (b: unknown) => typeof b === 'boolean';
    const valid =
      typeof p.name === 'string' &&
      p.name.trim() &&
      p.name.length <= 80 &&
      within(r.widthM, Number.MIN_VALUE, 1000) &&
      within(r.depthM, Number.MIN_VALUE, 1000) &&
      [l.columns, l.rows].every((n) => Number.isInteger(n) && within(n, 1, 256)) &&
      Array.isArray(l.sources) &&
      l.sources.length <= 32 &&
      l.sources.every(
        (s) =>
          typeof s.id === 'string' &&
          s.id.length > 0 &&
          s.id.length <= 256 &&
          inRoom({ x: s.xM, y: s.yM }, r) &&
          within(s.referenceLevelDb, 0, 120) &&
          (s.enabled === undefined || flag(s.enabled)) &&
          (s.azimuth === undefined || within(s.azimuth, -36000, 36000)) &&
          (s.beam === undefined || within(s.beam, 1, 360)) &&
          (s.offAxis === undefined || within(s.offAxis, 0, 60)),
      ) &&
      new Set(l.sources.map((s) => s.id)).size === l.sources.length &&
      !issue(l, e) &&
      inRoom(p.listener, r) &&
      [v.grid, v.heat, v.cones, v.stage, v.auto].every(flag) &&
      within(v.snap, 0, 100) &&
      within(v.low, -2000, 2000) &&
      within(v.high, -2000, 2000) &&
      v.low < v.high &&
      (bg === null ||
        (typeof bg.data === 'string' &&
          /^data:image\/(png|jpeg);base64,[a-zA-Z0-9+/]+={0,2}$/.test(bg.data) &&
          [bg.visible, bg.locked].every(flag) &&
          within(bg.width, 0.001, 10000) &&
          within(bg.rotation, -36000, 36000) &&
          within(bg.opacity, 0, 1) &&
          [bg.x, bg.y].every((n) => within(n, -10000, 10000)) &&
          (bg.calibration === undefined ||
            (within(bg.calibration.metres, 0.001, 10000) &&
              [bg.calibration.a, bg.calibration.b].every(
                (a) => within(a.x, -20000, 20000) && within(a.y, -20000, 20000),
              ) &&
              distance(bg.calibration.a, bg.calibration.b) > 0))));
    if (
      valid &&
      !l.environment &&
      JSON.stringify({ ...p, background: bg ? { ...bg, data: '' } : null }).length < 60000
    )
      return p;
  } catch {
    /* The shape is checked before any project is installed. */
  }
  throw Error('Invalid project. Check geometry, speakers, image and settings.');
}
