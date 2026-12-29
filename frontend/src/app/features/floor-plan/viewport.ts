import { Plot, Point } from './geometry';

export interface View {
  zoom: number;
  offset: Point;
}
export const home: View = { zoom: 1, offset: { x: 0, y: 0 } };
export function transform(plot: Plot, { zoom, offset }: View): Plot {
  return {
    x: plot.x * zoom + offset.x,
    y: plot.y * zoom + offset.y,
    width: plot.width * zoom,
    height: plot.height * zoom,
  };
}
export function zoomAt(view: View, anchor: Point, factor: number): View {
  const zoom = Math.max(0.35, Math.min(16, view.zoom * factor)),
    k = zoom / view.zoom;
  return {
    zoom,
    offset: {
      x: anchor.x + (view.offset.x - anchor.x) * k,
      y: anchor.y + (view.offset.y - anchor.y) * k,
    },
  };
}
export function pan(view: View, a: Point, b: Point): View {
  return { ...view, offset: { x: view.offset.x + b.x - a.x, y: view.offset.y + b.y - a.y } };
}
export function pixelRatio(w: number, h: number) {
  return Math.min(
    window.devicePixelRatio || 1,
    2,
    Math.sqrt(2500000 / Math.max(1, w * h)),
    4096 / Math.max(1, w, h),
  );
}
