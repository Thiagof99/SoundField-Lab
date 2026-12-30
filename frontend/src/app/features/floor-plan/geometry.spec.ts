import { CoverageResponse } from '../../core/api/contracts';
import { demo } from '../layout-editor/layout-form';
import { fitRoom, measure, sample, toPixel, toRoom } from './geometry';
import { paintField } from './heatmap';
import { badgeTop, markers } from './render';

const grid: CoverageResponse = {
  columns: 3,
  rows: 2,
  valuesDb: [-10, 0, 10, 20, 30, 40],
  minDb: -10,
  maxDb: 40,
  model: 'free-field-incoherent-v1',
};
const room = { widthM: 6, depthM: 2 };

describe('Floor plan geometry', () => {
  it.each([
    [920, 600],
    [320, 220],
    [500, 950],
  ])('fits a proportional room into %i × %i CSS pixels', (w, h) => {
    const plot = fitRoom(room, w, h);
    expect(plot.width / plot.height).toBeCloseTo(3);
    expect(plot.x + plot.width).toBeLessThan(w);
    expect(plot.y + plot.height).toBeLessThan(h);
    const pixel = toPixel({ x: 1.25, y: 1.9 }, room, plot);
    const result = toRoom(pixel, room, plot);
    expect(result.x).toBeCloseTo(1.25);
    expect(result.y).toBeCloseTo(1.9);
  });

  it('clamps drag coordinates on every wall and maps y downwards', () => {
    const plot = { x: 12, y: 20, width: 600, height: 200 };
    expect(toRoom({ x: -13, y: 500 }, room, plot)).toEqual({ x: 0, y: 2 });
    expect(toRoom({ x: 680, y: -1 }, room, plot)).toEqual({ x: 6, y: 0 });
    expect(toRoom({ x: 112, y: 70 }, room, plot)).toEqual({ x: 1, y: 0.5 });
  });

  it('keeps the form index when a different source is temporarily outside the room', () => {
    const result = markers(demo.room, { x: 20, y: 15, width: 200, height: 120 }, [
      { ...demo.sources[0], xM: null },
      demo.sources[1],
    ]);
    expect(result).toEqual([expect.objectContaining({ index: 1, x: 170, y: 35, id: 'B' })]);
  });
});

describe('Grid display and measurement', () => {
  it('maps each cell centre with full row stride and preserves zero and negative levels', () => {
    const cells = [0.5, 1.5].flatMap((y) => [1, 3, 5].map((x) => measure(grid, room, { x, y })));
    expect(cells).toEqual(grid.valuesDb);
  });
  it('interpolates between four centres and clamps to the last centre at a wall', () => {
    expect(measure(grid, room, { x: 2, y: 1 })).toBe(10);
    expect(measure(grid, room, { x: 6, y: 2 })).toBe(40);
    expect(measure(grid, room, { x: 0, y: 1 })).toBe(5);
  });
  it('handles one row, one column and empty data', () => {
    const single = { ...grid, rows: 1, columns: 1, valuesDb: [0] };
    expect(sample(single, 1, 1)).toBe(0);
    expect(sample({ ...single, valuesDb: [null] }, 0.5, 0.5)).toBeNull();
    expect(sample({ ...grid, valuesDb: [null, 0, 10, 20, 30, 40] }, 1 / 3, 0.25)).toBeNull();
    expect(sample({ ...grid, valuesDb: [null, 0, 10, 20, 30, 40] }, 0.5, 0.25)).toBe(0);
  });
  it('colours a row-major raster, clips to manual bounds and never mutates values', () => {
    const valuesDb = [-10, null, 10, 20, 30, 40];
    const pixels = new Uint8ClampedArray(24);
    paintField(pixels, 3, 2, { ...grid, valuesDb }, 3, 37);
    expect(Array.from(pixels.slice(0, 4))).toEqual([16, 35, 109, 255]);
    expect(pixels[7]).toBe(0);
    expect(Array.from(pixels.slice(12, 16))).toEqual([57, 214, 129, 255]);
    expect(Array.from(pixels.slice(-4))).toEqual([239, 57, 69, 255]);
    expect(valuesDb).toEqual([-10, null, 10, 20, 30, 40]);
  });
});

it('places the badge away from downward rotation handles and keeps it on screen', () => {
  expect(badgeTop(120, 400, 70)).toBe(73);
  expect(badgeTop(120, 400, -250)).toBe(73);
  expect(badgeTop(120, 400, 0)).toBe(142);
  expect(badgeTop(30, 400, 70)).toBe(52);
  expect(badgeTop(380, 400)).toBe(333);
});
