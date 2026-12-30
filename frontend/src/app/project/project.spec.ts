import { ProjectBar } from './project-bar';
import { ProjectStorage } from './storage';
import { TestBed } from '@angular/core/testing';
import { vi } from 'vitest';
import { isCoverage } from '../core/api/contracts';
import { fitRoom, toPixel, toRoom } from '../features/floor-plan/geometry';
import { home, pan, transform, zoomAt } from '../features/floor-plan/viewport';
import { Tools } from '../features/environment/tools';
import { renderer } from '../features/view3d/renderer';
import { mesh } from '../features/view3d/mesh';
import { View3d } from '../features/view3d/view3d';
import { History, Workspace } from './workspace';
import { inside, metrics, validPolygon, fits } from './geometry';
import { calibrated, dimensions } from './image';
import { fileLimit, parseProject, scene, scenes } from './project';

describe('Viewport in CSS pixels', () => {
  it('keeps the cursor anchored after panning and zooming', () => {
    const r = { widthM: 10, depthM: 5 },
      fit = fitRoom(r, 777, 540);
    const p = { x: 3.41, y: 1.28 },
      v = pan(home, { x: 23, y: 41 }, { x: 80, y: 39 });
    const cursor = toPixel(p, r, transform(fit, v));
    const next = transform(fit, zoomAt(v, cursor, 3.5));
    expect(toPixel(p, r, next).x).toBeCloseTo(cursor.x, 9);
    expect(toRoom(cursor, r, next).y).toBeCloseTo(p.y, 9);
    expect(zoomAt(v, cursor, 100).zoom).toBe(16);
    expect(home.offset).toEqual({ x: 0, y: 0 });
  });
});

describe('Project files', () => {
  it('rejects an object spanning the notch between two interior endpoints', () => {
    const poly = scene(3).environment.polygon;
    expect(
      fits(poly, {
        kind: 'wall',
        a: { x: 19, y: 5 },
        b: { x: 10, y: 11 },
        reflect: true,
        loss: 4,
        reflection: 4,
        material: 'Glass',
      }),
    ).toBe(false);
  });

  it.each(scenes)('round trips %s', (name) => {
    const p = scene(scenes.indexOf(name));
    const text = JSON.stringify(p);
    expect(parseProject(text)).toEqual(p);
    expect(text).not.toContain('valuesDb');
  });
  it('rejects malformed, oversized and unsafe snapshots', () => {
    for (const text of ['{', '{"version":3}', 'x'.repeat(fileLimit + 1)])
      expect(() => parseProject(text)).toThrow();
    for (const change of [
      { preferences: {} },
      { background: { data: 'http://localhost' } },
      { layout: { ...scene().layout, columns: 5.5 } },
      { listener: { x: 0, y: -2 } },
      { environment: { ...scene().environment, polygon: [{ x: 1, y: 2 }] } },
    ]) {
      expect(() => parseProject(JSON.stringify({ ...scene(), ...change }))).toThrow();
    }
  });
  it('reads dimensions before decoding and anchors calibration at the first point', () => {
    const buffer = new ArrayBuffer(24),
      view = new DataView(buffer);
    [0x89504e47, 0x0d0a1a0a, 13, 0x49484452, 1000, 400].forEach((v, i) => view.setUint32(i * 4, v));
    expect(dimensions(buffer)).toEqual({ w: 1000, h: 400 });
    expect(() => dimensions(new ArrayBuffer(16))).toThrow();
    const bg = {
      x: 1,
      y: 2,
      width: 10,
      visible: true,
      locked: false,
      rotation: 15,
      opacity: 0.5,
      data: 'data:image/jpeg;base64,YQ==',
    };
    const a = { x: 2, y: 4 },
      b = { x: 5, y: 8 };
    const adjusted = calibrated(bg, a, b, 10);
    expect(adjusted).toMatchObject({ x: 0, y: 0, width: 20, rotation: 15 });
    expect(parseProject(JSON.stringify({ ...scene(), background: adjusted })).background).toEqual(
      adjusted,
    );
    expect(() => calibrated(bg, a, a, 3)).toThrow();
  });
  it('permits masked cells with geometry but rejects them on plain free-field grids', () => {
    const p = scene(3);
    const request = { ...p.layout, environment: p.environment, columns: 2, rows: 1 };
    const grid = {
      model: 'direct-v1',
      columns: 2,
      rows: 1,
      valuesDb: [null, 0],
      minDb: 0,
      maxDb: 0,
    };
    expect(isCoverage(grid, request)).toBe(true);
    expect(
      isCoverage(
        { ...grid, model: 'free-field-incoherent-v1' },
        { ...request, environment: undefined },
      ),
    ).toBe(false);
  });
});
describe('Workspace and editing tools', () => {
  it('keeps only 40 snapshots and drops a redo branch', () => {
    const h = new History<number>();
    for (let i = 0; i < 50; i++) h.push(i);
    for (let i = 50; i > 10; i--) expect(h.undo(i)).toBe(i - 1);
    expect(h.canUndo).toBe(false);
    expect(h.redo(10)).toBe(11);
    h.push(11);
    expect(h.canRedo).toBe(false);
  });
  it('coalesces speaker rotation and movement without capturing display buffers', () => {
    const t = TestBed.inject(Tools),
      w = t.w;
    w.select('speaker', 0);
    w.begin();
    t.begin({ x: 6, y: 2 }, 'angle');
    t.drag({ x: 6, y: 3 });
    t.drag({ x: 5, y: 5 });
    t.speaker()?.patchValue({ xM: 4 });
    w.end();
    expect(w.request()?.sources[0]).toMatchObject({ xM: 4, azimuth: 90 });
    w.travel();
    expect(w.request()).toEqual(scene().layout);
    expect(w.canUndo()).toBe(false);
    w.travel(true);
    expect(w.request()?.sources[0].azimuth).toBe(90);
    w.listen({ x: 2, y: 1 });
    expect(w.canRedo()).toBe(false);
  });
  it('does not recalculate on listener, colours, name, camera or preference history', () => {
    const w = TestBed.inject(Workspace),
      start = w.revision();
    w.listen({ x: 2, y: 1 });
    w.preference({ high: 94 });
    w.rename('South');
    w.travel();
    w.travel();
    w.travel();
    expect(w.listener()).toEqual({ x: 10, y: 8 });
    expect(w.prefs().high).toBe(90);
    expect(w.revision()).toBe(start);
  });
  it('draws an L, snaps points, checks area and selects, edits and deletes vertices', () => {
    const t = TestBed.inject(Tools);
    t.w.preference({ snap: 1 });
    t.choose('Room');
    for (const p of scene(3).environment.polygon) t.point({ ...p, x: p.x + 0.1 }, 0.05);
    t.close();
    expect(t.stats()).toEqual({ area: 192, perimeter: 64 });
    expect(inside(t.vertices(), { x: 19, y: 11 })).toBe(false);
    expect(inside(t.vertices(), { x: 12, y: 10 })).toBe(true);
    t.insert(0);
    expect(t.vertex()).toEqual({ x: 10, y: 0 });
    t.delete();
    expect(t.vertices()).toHaveLength(6);
    t.rectangle();
    expect(t.stats().area).toBe(240);
    expect(
      validPolygon([
        { x: 1, y: 0 },
        { x: 0, y: 1 },
        { x: 0, y: 0 },
        { x: 1, y: 1 },
      ]),
    ).toBe(false);
  });
  it('rejects degenerate drawings and supports material and handle edits', () => {
    const t = TestBed.inject(Tools);
    t.choose('Box');
    t.point({ x: 1, y: 1 }, 0.1);
    t.point({ x: 1, y: 3 }, 0.1);
    expect(t.objects()).toHaveLength(0);
    t.point({ x: 2, y: 3 }, 0.1);
    expect(t.hit({ x: 1.4, y: 2 }, 0.1)).toBe('body');
    t.begin({ x: 2, y: 3 }, 'b');
    t.drag({ x: 4, y: 5 });
    t.material('Concrete');
    expect(t.active()).toMatchObject({ loss: 25, b: { x: 4, y: 5 } });
    t.delete();
    expect(t.objects()).toHaveLength(0);
  });
  it('builds scene geometry independent of grid density, sharing current listener and speakers', () => {
    const t = TestBed.inject(Tools);
    const make = () =>
      mesh({
        outline: t.outline(),
        layout: t.w.layout(),
        listener: t.w.listener(),
        cones: true,
        objects: t.objects(),
      });
    const first = make();
    t.w.form.patchValue({ columns: 256, rows: 256 });
    expect(make()).toEqual(first);
    t.w.listen({ x: 2, y: 1 });
    expect(make()).not.toEqual(first);
    t.w.load(scene(3));
    expect(make().length).toBeGreaterThan(first.length);
  });
  it('returns to the editor when WebGL is unavailable', () => {
    const fixture = TestBed.createComponent(View3d);
    const fallback = vi.fn();
    fixture.componentInstance.fallback.subscribe(fallback);
    fixture.componentRef.setInput('image', null);
    const spy = vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null);
    try {
      fixture.detectChanges();
      expect(fallback).toHaveBeenCalledOnce();
    } finally {
      spy.mockRestore();
      fixture.destroy();
    }
  });
  it('releases GL buffers, texture, shaders and program when initialization fails', () => {
    const gl = {
      createProgram: () => 1,
      createTexture: () => 2,
      createBuffer: () => 3,
      createShader: () => 4,
      shaderSource: vi.fn(),
      compileShader: vi.fn(),
      attachShader: vi.fn(),
      deleteShader: vi.fn(),
      linkProgram: vi.fn(),
      getProgramParameter: () => false,
      deleteTexture: vi.fn(),
      deleteBuffer: vi.fn(),
      deleteProgram: vi.fn(),
      useProgram: vi.fn(),
      getExtension: () => null,
    };
    expect(renderer({ getContext: () => gl } as unknown as HTMLCanvasElement)).toBeNull();
    expect(gl.deleteProgram).toHaveBeenCalledWith(1);
    expect(gl.deleteTexture).toHaveBeenCalledWith(2);
    expect(gl.deleteBuffer).toHaveBeenCalledWith(3);
    expect(gl.deleteShader).toHaveBeenCalledTimes(2);
  });
});

describe('Project persistence ordering', () => {
  it('keeps new edits dirty while a save is completing', async () => {
    const bar = TestBed.createComponent(ProjectBar).componentInstance;
    const store = TestBed.inject(ProjectStorage);
    vi.spyOn(store, 'save').mockResolvedValue(undefined);
    vi.spyOn(store, 'list').mockResolvedValue([]);
    const saving = bar.save();
    bar.w.form.controls.rows.setValue(null);
    await saving;
    expect(bar.w.dirty()).toBe(true);
    expect(bar.status()).toContain('unsaved');
    bar.w.form.controls.rows.setValue(48);
    const second = bar.save();
    bar.w.begin();
    bar.w.listen({ x: 2, y: 3 });
    await second;
    expect(bar.w.dirty()).toBe(true);
    bar.w.end();
  });

  it('ignores a slow read after choosing a different example', async () => {
    const bar = TestBed.createComponent(ProjectBar).componentInstance;
    vi.spyOn(TestBed.inject(ProjectStorage), 'get').mockResolvedValue(scene(1));
    const pending = bar.open('old');
    bar.example(3);
    await pending;
    expect(bar.w.name()).toEqual(scene(3).name);
  });

  it('keeps the camera when undoing a presentation change', () => {
    const w = TestBed.inject(Workspace);
    w.listen({ x: 5, y: 4 });
    w.travel();
    expect(w.viewReset()).toBe(0);
    w.load(scene(1));
    expect(w.viewReset()).toBe(1);
  });
});

describe('Project notifications after switching layouts', () => {
  it('does not label a fresh example as saved when the previous save resolves', async () => {
    const bar = TestBed.createComponent(ProjectBar).componentInstance;
    const store = TestBed.inject(ProjectStorage);
    vi.spyOn(store, 'save').mockResolvedValue(undefined);
    vi.spyOn(store, 'list').mockResolvedValue(['project:' + bar.w.name()]);
    const pending = bar.save();
    bar.example(3);
    await pending;
    expect(bar.w.name()).toBe(scene(3).name);
    expect(bar.status()).toBe('');
    expect(bar.keys()).toContain('project:' + scene(0).name);
  });

  it('ignores a delayed draft save failure from the previous project', async () => {
    const bar = TestBed.createComponent(ProjectBar).componentInstance;
    vi.spyOn(TestBed.inject(ProjectStorage), 'save').mockRejectedValue(new Error('Quota exceeded'));
    const pending = bar.save(true);
    bar.example(3);
    await pending;
    expect(bar.w.name()).toBe(scene(3).name);
    expect(bar.status()).toBe('');
  });

  it('ignores a stale file read error after opening a valid example', async () => {
    const bar = TestBed.createComponent(ProjectBar).componentInstance;
    const file = new File(['{}'], 'old.json');
    Object.defineProperty(file, 'text', {
      value: async () => {
        throw Error('Old file read failed');
      },
    });
    const pending = bar.upload(file);
    bar.example(3);
    await pending;
    expect(bar.w.name()).toBe(scene(3).name);
    expect(bar.status()).toBe('');
  });
});
