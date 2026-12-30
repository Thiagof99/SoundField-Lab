import { Room } from '../../core/api/contracts';
import { Background } from '../../project/project';
import { contour, distance, edges, mid, Surface } from '../../project/geometry';
import { Point, Plot, toPixel } from './geometry';
import { drawRoom, markers, drawMarkers } from './render';
export function handle(p: Point, degrees: number) {
  const angle = (degrees * Math.PI) / 180;
  return { x: p.x + 45 * Math.cos(angle), y: p.y + 45 * Math.sin(angle) };
}
export function path(ctx: CanvasRenderingContext2D, points: Point[], closed = true) {
  ctx.beginPath();
  points.forEach(({ x, y }, i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
  if (closed) ctx.closePath();
}
export interface Drawing {
  trace: import('../../core/api/soundfield-api').Trace | null;
  room: Room;
  plot: Plot;
  polygon: Point[];
  objects: Surface[];
  speakers: ReturnType<typeof markers>;
  selected: number | null;
  vertex: number | null;
  object: number | null;
  draft: Point[];
  listener: Point;
  level: number | null;
  grid: boolean;
  stage: boolean;
  cones: boolean;
  image: HTMLCanvasElement | null;
  stale: boolean;
  bg: Background | null;
  bitmap: ImageBitmap | null;
}
export function draw(ctx: CanvasRenderingContext2D, s: Drawing) {
  const { plot, room, bg, bitmap } = s;
  const pixel = (p: Point) => toPixel(p, room, plot);
  const dot = (p: Point, active = false) => {
    ctx.beginPath();
    ctx.arc(p.x, p.y, active ? 6 : 4, 0, 2 * Math.PI);
    ctx.fillStyle = active ? '#ffca49' : '#88f6ff';
    ctx.fill();
    ctx.lineWidth = 2;
    ctx.strokeStyle = '#061c32';
    ctx.stroke();
  };
  const poly = s.polygon.map(pixel);
  drawRoom(ctx, room, plot, null, false, false, false);
  if (bg?.visible && bitmap) {
    ctx.save();
    const a = pixel(bg);
    ctx.translate(a.x, a.y);
    ctx.rotate((bg.rotation * Math.PI) / 180);
    const w = (bg.width / room.widthM) * plot.width;
    ctx.globalAlpha = bg.opacity;
    ctx.drawImage(bitmap, 0, 0, w, (w * bitmap.height) / bitmap.width);
    ctx.restore();
  }
  ctx.save();
  if (poly.length) {
    path(ctx, poly);
    ctx.clip();
  }
  if (s.image) {
    ctx.globalAlpha = (bg?.visible ? 0.67 : 1) * (s.stale ? 0.45 : 1);
    ctx.drawImage(s.image, plot.x, plot.y, plot.width, plot.height);
  }
  ctx.restore();
  drawRoom(ctx, room, plot, null, s.grid, s.stage, false, true);
  if (poly.length) {
    path(ctx, poly);
    ctx.strokeStyle = '#f5fafc';
    ctx.lineWidth = 2;
    ctx.stroke();
    edges(poly).forEach(({ a, b }, i) => {
      dot(a, i === s.vertex);
      const m = mid(a, b);
      if (s.stage && m.y === plot.y) m.y -= 12;
      ctx.textAlign = 'center';
      ctx.font = '11px system-ui';
      ctx.fillStyle = '#081522';
      ctx.fillRect(m.x - 28, m.y - 8, 56, 16);
      ctx.fillStyle = 'white';
      ctx.fillText(
        distance(s.polygon[i], s.polygon[(i + 1) % poly.length]).toFixed(2) + ' m',
        m.x,
        m.y + 4,
        53,
      );
    });
  }
  s.objects.forEach((o, i) => {
    path(ctx, contour(o).map(pixel), o.kind !== 'wall');
    ctx.strokeStyle = i === s.object ? '#ffe486' : '#eef4ff';
    if (o.kind !== 'wall') {
      ctx.fillStyle = '#283341';
      ctx.fill();
      ctx.lineWidth = 2;
      ctx.stroke();
    } else {
      ctx.lineWidth = 7;
      ctx.stroke();
      ctx.lineWidth = 4;
      ctx.strokeStyle = '#273249';
      ctx.stroke();
    }
    if (i === s.object) {
      dot(pixel(o.a), true);
      dot(pixel(o.b), true);
    }
  });
  for (const p of s.speakers) {
    const angle = (p.azimuth * Math.PI) / 180,
      half = (p.beam * Math.PI) / 360;
    if (p.beam < 360 && s.cones && p.enabled) {
      ctx.beginPath();
      ctx.moveTo(p.x, p.y);
      ctx.arc(p.x, p.y, Math.min(plot.width, plot.height) * 0.36, angle - half, angle + half);
      ctx.closePath();
      ctx.fillStyle = '#ffffff2b';
      ctx.fill();
      ctx.strokeStyle = '#ffffffbc';
      ctx.lineWidth = 1.5;
      ctx.stroke();
    }
    if (p.index === s.selected || p.beam < 360) {
      const q = handle(p, p.azimuth);
      path(ctx, [p, q], false);
      ctx.strokeStyle = '#0e243d';
      ctx.lineWidth = 3;
      ctx.stroke();
      if (p.index === s.selected) dot(q, true);
      else dot(q);
    }
  }
  const active = s.speakers.find((p) => p.index === s.selected);
  if (active && s.trace) {
    ctx.save();
    ctx.strokeStyle = '#131d38';
    ctx.lineWidth = 2;
    if (s.trace.direct) {
      path(ctx, [active, pixel(s.listener)], false);
      ctx.stroke();
    }
    for (const b of s.trace.bounces) {
      path(ctx, [active, pixel(b), pixel(s.listener)], false);
      ctx.setLineDash([6, 4]);
      ctx.strokeStyle = '#101928';
      ctx.lineWidth = 4;
      ctx.stroke();
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 2;
      ctx.stroke();
    }
    ctx.setLineDash([]);
    for (const b of s.trace.bounces) dot(pixel(b), true);
    ctx.restore();
  }
  drawMarkers(ctx, plot, s.speakers, s.selected, pixel(s.listener), s.level);
  const draft = s.draft.map(pixel);
  path(ctx, draft, false);
  ctx.lineWidth = 2;
  ctx.strokeStyle = '#ffc14d';
  ctx.stroke();
  draft.forEach((p) => dot(p, true));
  if (active) dot(handle(active, active.azimuth), true);
}
