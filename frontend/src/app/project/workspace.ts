import { computed, Injectable, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { Subject } from 'rxjs';
import { CoverageRequest, Environment } from '../core/api/contracts';
import {
  createLayout,
  demo,
  requestFrom,
  sourceGroup,
} from '../features/layout-editor/layout-form';
import { Point, clamp } from '../features/floor-plan/geometry';
import { Project, scene, issue, Background } from './project';

export class History<T> {
  private past: T[] = [];
  private future: T[] = [];
  push(previous: T) {
    if (this.past.length >= 40) this.past.shift();
    this.past.push(previous);
    this.future = [];
  }
  undo(current: T) {
    const value = this.past.pop();
    if (value !== undefined) this.future.push(current);
    return value;
  }
  redo(current: T) {
    const value = this.future.pop();
    if (value !== undefined) this.past.push(current);
    return value;
  }
  get canUndo() {
    return !!this.past.length;
  }
  get canRedo() {
    return !!this.future.length;
  }
}

@Injectable({ providedIn: 'root' })
export class Workspace {
  readonly form = createLayout(demo);
  readonly revision = signal(0);
  readonly layout = computed(() => {
    this.revision();
    return this.form.getRawValue();
  });
  readonly selected = signal<number | null>(null);
  readonly object = signal<number | null>(null);
  readonly vertex = signal<number | null>(null);
  readonly listener = signal<Point>({ x: 10, y: 8 });
  readonly env = signal(scene().environment);
  readonly prefs = signal(scene().preferences);
  readonly background = signal<Background | null>(null);
  readonly name = signal('Standard hall');
  readonly message = signal('');
  readonly dirty = signal(false);
  readonly changes = new Subject<void>();
  readonly edits = new Subject<void>();
  readonly gesture = signal(false);
  readonly problem = computed(() => {
    this.revision();
    const layout = requestFrom(this.form);
    return layout ? issue(layout, this.env()) : '';
  });
  readonly canUndo = signal(false);
  readonly canRedo = signal(false);
  private history = new History<Project>();
  private current = scene();
  private pending = false;
  private acoustic = false;
  get editingSound() {
    return this.acoustic;
  }
  readonly session = signal(0);
  readonly viewReset = signal(0);
  readonly editId = signal(0);
  constructor() {
    this.form.valueChanges.pipe(takeUntilDestroyed()).subscribe(() => {
      const { widthM, depthM } = this.form.controls.room.getRawValue(),
        p = this.listener();
      if (widthM && depthM && this.form.controls.room.valid && (p.x > widthM || p.y > depthM))
        this.listener.set({ x: clamp(p.x, widthM), y: clamp(p.y, depthM) });
      this.changed(true);
    });
  }
  request(): CoverageRequest | null {
    const layout = requestFrom(this.form);
    if (!layout || this.problem()) return null;
    const env = this.env();
    return env.mode === 'free' && !env.polygon.length && !env.surfaces.length
      ? layout
      : { ...layout, environment: env };
  }
  snapshot(): Project | null {
    const layout = requestFrom(this.form);
    return layout
      ? {
          version: 1,
          name: this.name(),
          layout,
          environment: this.env(),
          listener: this.listener(),
          preferences: this.prefs(),
          background: this.background(),
        }
      : null;
  }
  select(type: 'speaker' | 'object' | 'vertex' | 'none', i: number | null = null) {
    this.selected.set(type === 'speaker' ? i : null);
    this.object.set(type === 'object' ? i : null);
    this.vertex.set(type === 'vertex' ? i : null);
  }
  begin() {
    this.gesture.set(true);
  }
  end() {
    this.gesture.set(false);
    if (this.pending) this.record();
    if (this.acoustic) this.changes.next();
    this.acoustic = false;
  }
  private changed(sound: boolean) {
    // A pending save must see even transient invalid inputs and unfinished gestures.
    this.editId.update((n) => n + 1);
    this.dirty.set(true);
    this.pending = true;
    if (sound) {
      this.revision.update((r) => r + 1);
      if (!this.gesture() || !this.acoustic) this.changes.next();
      this.acoustic = this.gesture();
    }
    if (!this.gesture()) this.record();
  }
  private record() {
    const p = this.snapshot();
    if (!p) return;
    this.pending = false;
    this.history.push(this.current);
    this.current = p;
    this.sync();
  }
  private sync() {
    this.canUndo.set(this.history.canUndo);
    this.canRedo.set(this.history.canRedo);
    this.edits.next();
  }
  environment(patch: Partial<Environment>) {
    this.env.update((e) => ({ ...e, ...patch }));
    this.changed(true);
  }
  preference(patch: Partial<Project['preferences']>) {
    this.prefs.update((v) => ({ ...v, ...patch }));
    this.changed(false);
  }
  listen(p: Point) {
    this.listener.set(p);
    this.changed(false);
  }
  image(value: Background | null) {
    // Pixels never enter the history. Replacing the underlying asset starts a new history.
    const replaced = this.background()?.data !== value?.data;
    this.background.set(value);
    if (replaced) {
      this.editId.update((n) => n + 1);
      this.history = new History();
      this.current = { ...this.current, background: value };
      this.dirty.set(true);
      this.sync();
    } else this.changed(false);
  }
  rename(name: string) {
    if (name.trim() && name.length <= 80) {
      this.name.set(name.trim());
      this.changed(false);
    }
  }
  replace(p: Project) {
    if (this.dirty() && this.background()) {
      if (!confirm('Replace unsaved layout and background?')) return;
      this.load(p);
    } else if (this.dirty()) {
      this.history.push(this.current);
      this.load(p, true);
    } else this.load(p);
  }
  travel(redo = false) {
    if (this.gesture()) return;
    const next = redo ? this.history.redo(this.current) : this.history.undo(this.current);
    if (next) this.load(next, true);
  }
  load(p: Project, restoring = false) {
    const sound =
      !restoring ||
      !this.form.valid ||
      JSON.stringify([this.current.layout, this.current.environment]) !==
        JSON.stringify([p.layout, p.environment]);
    this.end();
    this.pending = false;
    this.select('none');
    this.message.set('');
    if (!restoring) this.history = new History();
    this.current = p;
    this.name.set(p.name);
    this.listener.set(p.listener);
    this.env.set(p.environment);
    this.background.set(p.background);
    this.prefs.set(p.preferences);
    if (sound) {
      this.viewReset.update((n) => n + 1);
      const scene = p.layout,
        sources = this.form.controls.sources;
      while (sources.length > scene.sources.length)
        sources.removeAt(sources.length - 1, { emitEvent: false });
      for (const s of scene.sources.slice(sources.length))
        sources.push(sourceGroup(s), { emitEvent: false });
      this.form.reset(
        {
          ...scene,
          sources: scene.sources.map((s) => ({
            azimuth: 0,
            beam: 360,
            enabled: true,
            offAxis: 24,
            ...s,
          })),
        },
        { emitEvent: false },
      );
      this.revision.update((n) => n + 1);
      this.changes.next();
    }
    this.dirty.set(restoring);
    this.editId.update((n) => n + 1);
    this.session.update((n) => n + 1);
    this.sync();
  }
}
