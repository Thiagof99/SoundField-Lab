import { Room } from '../../core/api/contracts';
import { LayoutValues } from '../layout-editor/layout-form';
import { Plot, Point, toPixel } from './geometry';

type Context = CanvasRenderingContext2D;
type Raw = LayoutValues['sources'][number];
type Sources = (Pick<Raw, 'xM' | 'yM' | 'id' | 'referenceLevelDb'> & Partial<Raw>)[];

export function markers(room: Room, plot: Plot, sources: Sources) {
  return sources.flatMap(({ xM, yM, id, referenceLevelDb, azimuth, beam, enabled }, index) => {
    if (xM === null || yM === null || xM < 0 || xM > room.widthM || yM < 0 || yM > room.depthM)
      return [];
    return [
      {
        ...toPixel({ x: xM, y: yM }, room, plot),
        id,
        referenceLevelDb,
        azimuth: azimuth ?? 0,
        beam: beam ?? 360,
        enabled: enabled ?? true,
        index,
      },
    ];
  });
}

export function drawRoom(
  ctx: Context,
  room: Room,
  plot: Plot,
  image: HTMLCanvasElement | null,
  grid: boolean,
  stage: boolean,
  stale: boolean,
  overlay = false,
) {
  const { x, y, width, height } = plot;
  if (!overlay) {
    ctx.fillStyle = '#131e2f';
    ctx.fillRect(x, y, width, height);
    if (image) {
      ctx.globalAlpha = stale ? 0.45 : 1;
      ctx.drawImage(image, x, y, width, height);
      ctx.globalAlpha = 1;
    }
  }
  ctx.lineWidth = 1;
  ctx.strokeStyle = '#71849e';
  ctx.strokeRect(x, y, width, height);
  if (grid) {
    axis(ctx, plot, room.widthM, true);
    axis(ctx, plot, room.depthM, false);
  }
  if (stage && width > 90 && height > 60) {
    const w = Math.max(80, width * 0.36);
    ctx.fillStyle = '#101927ed';
    ctx.beginPath();
    ctx.roundRect(x + (width - w) / 2, y, w, 21, [0, 0, 5, 5]);
    ctx.fill();
    ctx.fillStyle = '#e0eafa';
    ctx.font = '600 10px system-ui';
    ctx.textAlign = 'center';
    ctx.fillText('S T A G E', x + width / 2, y + 14);
  }
}

function axis(ctx: Context, plot: Plot, metres: number, horizontal: boolean) {
  const { x, y, width, height } = plot;
  const length = horizontal ? width : height;
  const target = Math.max(Number.MIN_VALUE, metres / Math.max(1, length / (horizontal ? 53 : 38)));
  const unit = 10 ** Math.floor(Math.log10(target));
  const step = [1, 2, 5, 10].map((n) => n * unit).find((n) => n >= target) ?? metres;
  ctx.textAlign = horizontal ? 'center' : 'right';
  ctx.fillStyle = '#aebed3';
  ctx.font = '11px system-ui';
  function label(n: number, offset: number) {
    const text = Number(n.toPrecision(4)) + (n === metres ? ' m' : '');
    if (horizontal)
      ctx.fillText(text, x + offset, Math.min(y + height + 20, ctx.canvas.clientHeight - 5), 43);
    else ctx.fillText(text, Math.max(29, x - 9), y + offset + 4, Math.max(32, x - 11));
  }
  if (length < 42) {
    label(metres, length);
    return;
  }
  label(0, 0);
  label(metres, length);
  for (let i = 1; i * step < metres; i++) {
    const offset = ((i * step) / metres) * length;
    ctx.beginPath();
    ctx.moveTo(horizontal ? x + offset : x, horizontal ? y : y + offset);
    ctx.lineTo(horizontal ? x + offset : x + width, horizontal ? y + height : y + offset);
    ctx.strokeStyle = 'rgba(230,245,255,0.27)';
    ctx.stroke();
    if (length - offset > 32) label(i * step, offset);
  }
}

export function badgeTop(y: number, bottom: number, azimuth?: number) {
  const handleBelow = azimuth !== undefined && Math.sin((azimuth * Math.PI) / 180) > 0.35;
  return y >= 50 && (handleBelow || y + 48 > bottom) ? y - 47 : y + 22;
}

function badge(
  ctx: Context,
  p: Point,
  text: string,
  plot: Plot,
  highlight = false,
  azimuth?: number,
) {
  ctx.font = '600 12px system-ui';
  const w = Math.min(ctx.measureText(text).width + 18, Math.max(72, plot.width * 0.47));
  const x = Math.max(3, Math.min(p.x - w / 2, plot.x + plot.width + 18 - w));
  const y = badgeTop(p.y, plot.y + plot.height, azimuth);
  ctx.beginPath();
  ctx.roundRect(x, y, w, 24, 6);
  ctx.fillStyle = '#091323ed';
  ctx.fill();
  if (highlight) {
    ctx.strokeStyle = '#8cecfe';
    ctx.lineWidth = 1.5;
    ctx.stroke();
  }
  ctx.fillStyle = '#ffffff';
  ctx.textAlign = 'center';
  ctx.fillText(text, x + w / 2, y + 16, w - 12);
}

export function drawMarkers(
  ctx: Context,
  plot: Plot,
  speakers: ReturnType<typeof markers>,
  selected: number | null,
  listener: Point,
  level: number | null,
) {
  // Draw the active marker last so it stays visible for coincident speakers.
  const ordered = speakers.sort(
    (a, b) => Number(a.index === selected) - Number(b.index === selected),
  );
  for (const speaker of ordered) {
    const { x, y, id, referenceLevelDb, index } = speaker;
    const active = index === selected;
    ctx.beginPath();
    ctx.arc(x, y, 15, 0, Math.PI * 2);
    ctx.fillStyle = active ? '#73e7ff' : '#101928';
    ctx.fill();
    ctx.lineWidth = 2;
    ctx.strokeStyle = active ? '#102336' : 'white';
    ctx.stroke();
    if (active) {
      ctx.beginPath();
      ctx.arc(x, y, 19, 0, Math.PI * 2);
      ctx.strokeStyle = 'white';
      ctx.stroke();
    }
    ctx.strokeStyle = active ? '#102336' : 'white';
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.roundRect(x - 6, y - 9, 12, 18, 2.5);
    ctx.stroke();
    for (const [dy, radius] of [
      [3, 3.3],
      [-4, 1],
    ]) {
      ctx.beginPath();
      ctx.arc(x, y + dy, radius, 0, Math.PI * 2);
      ctx.stroke();
    }
    const name = id.length > 14 ? id.slice(0, 12) + '…' : id;
    badge(
      ctx,
      speaker,
      (name || '?') + ' · ' + (speaker.enabled ? (referenceLevelDb ?? '—') + ' dB' : 'Muted'),
      plot,
      active,
      active || speaker.beam < 360 ? speaker.azimuth : undefined,
    );
  }
  const { x, y } = listener;
  ctx.beginPath();
  ctx.arc(x, y, 10, 0, 2 * Math.PI);
  for (const sign of [-1, 1]) {
    ctx.moveTo(x + sign * 6, y);
    ctx.lineTo(x + sign * 17, y);
    ctx.moveTo(x, y + sign * 6);
    ctx.lineTo(x, y + sign * 17);
  }
  ctx.lineWidth = 4;
  ctx.strokeStyle = '#0b1529';
  ctx.stroke();
  ctx.lineWidth = 2;
  ctx.strokeStyle = 'white';
  ctx.stroke();
  badge(ctx, listener, level === null ? 'Listener' : '≈ ' + level.toFixed(2) + ' dB', plot);
}
