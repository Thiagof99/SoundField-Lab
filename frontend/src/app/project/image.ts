import { Background } from './project';
import { Point } from '../features/floor-plan/geometry';
import { distance } from './geometry';

export function dimensions(bytes: ArrayBuffer) {
  const d = new DataView(bytes);
  if (
    d.getUint32(0) === 0x89504e47 &&
    d.getUint32(4) === 0x0d0a1a0a &&
    d.getUint32(12) === 0x49484452
  )
    return { w: d.getUint32(16), h: d.getUint32(20) };
  if (d.getUint16(0) === 0xffd8) {
    let i = 2;
    while (i + 9 < d.byteLength && d.getUint8(i) === 255) {
      const marker = d.getUint8(i + 1);
      if ([192, 193, 194].includes(marker)) return { w: d.getUint16(i + 7), h: d.getUint16(i + 5) };
      const len = d.getUint16(i + 2);
      if (len < 2) break;
      i += len + 2;
    }
  }
  throw Error('Expected a PNG or JPEG image.');
}
export async function decode(blob: Blob, working = false) {
  if (blob.size > 5 * 1024 * 1024) throw Error('Choose an image under 5 MiB.');
  const { w, h } = dimensions(await blob.slice(0, 262144).arrayBuffer());
  if (!w || !h || w * h > 8000000 || Math.max(w, h) > 8192 || (working && Math.max(w, h) > 1536))
    throw Error('Image too large. Use at most 8 megapixels.');
  const scale = Math.min(1, 1536 / Math.max(w, h));
  return createImageBitmap(blob, {
    resizeWidth: Math.max(1, Math.round(w * scale)),
    resizeHeight: Math.max(1, Math.round(h * scale)),
  });
}
export async function importImage(file: File, width: number): Promise<Background> {
  const bitmap = await decode(file);
  try {
    const c = document.createElement('canvas');
    c.width = bitmap.width;
    c.height = bitmap.height;
    const ctx = c.getContext('2d')!;
    ctx.fillStyle = 'white';
    ctx.fillRect(0, 0, c.width, c.height);
    ctx.drawImage(bitmap, 0, 0);
    const data = c.toDataURL('image/jpeg', 0.87);
    c.width = c.height = 1;
    return { data, x: 0, y: 0, width, rotation: 0, opacity: 0.65, visible: true, locked: false };
  } finally {
    bitmap.close();
  }
}
export function calibrated(bg: Background, a: Point, b: Point, metres: number): Background {
  const k = metres / distance(a, b);
  if (
    !Number.isFinite(k) ||
    metres < 0.001 ||
    metres > 10000 ||
    bg.width * k < 0.001 ||
    bg.width * k > 10000
  )
    throw Error('Use two different points and a valid distance.');
  return {
    ...bg,
    x: a.x + (bg.x - a.x) * k,
    y: a.y + (bg.y - a.y) * k,
    width: bg.width * k,
    calibration: { a, b, metres },
  };
}
