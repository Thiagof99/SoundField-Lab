import { SoundfieldApi, Trace } from '../../core/api/soundfield-api';
import { timer, switchMap } from 'rxjs';
import { DecimalPipe, PercentPipe } from '@angular/common';
import {
  afterNextRender,
  Component,
  computed,
  DestroyRef,
  effect,
  ElementRef,
  inject,
  input,
  model,
  output,
  signal,
  viewChild,
  HostListener,
  untracked,
} from '@angular/core';
import { FormControl, FormGroup, ReactiveFormsModule } from '@angular/forms';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { CoverageResponse, Room } from '../../core/api/contracts';
import { Icon } from '../../shared/icon';
import { LayoutValues, MAX_SOURCES } from '../layout-editor/layout-form';
import { clamp, fitRoom, measure, Point, toPixel, toRoom } from './geometry';
import { heatmap, palette } from './heatmap';
import { markers } from './render';
import { draw, handle } from './scene';
import { home, pan, pixelRatio, transform, zoomAt } from './viewport';
import { Tools, tools } from '../environment/tools';
import { distance, mid } from '../../project/geometry';
import { decode } from '../../project/image';
import { View3d } from '../view3d/view3d';

@Component({
  selector: 'app-floor-plan',
  imports: [DecimalPipe, PercentPipe, Icon, ReactiveFormsModule, View3d],
  templateUrl: './floor-plan.html',
  styleUrl: './floor-plan.scss',
  host: { '(window:resize)': 'resize()', '(keydown.escape)': 't.choose()' },
})
export class FloorPlan {
  readonly layout = input.required<LayoutValues>();
  readonly coverage = input.required<CoverageResponse | null>();
  readonly stale = input.required<boolean>();
  readonly listener = model.required<Point>();
  readonly selected = model<number | null>(null);
  readonly move = output<{ index: number; point: Point }>();
  readonly remove = output<number>();
  readonly t = inject(Tools);
  readonly w = this.t.w;
  readonly tools = tools;
  private readonly api = inject(SoundfieldApi);
  readonly expanded = signal(false);
  readonly paths = signal(false);
  readonly trace = signal<Trace | null>(null);
  readonly three = signal(false);
  private readonly canvas = viewChild.required<ElementRef<HTMLCanvasElement>>('plan');
  private readonly size = signal({ width: 0, height: 0, dpr: 1 });
  private readonly bitmap = signal<ImageBitmap | null>(null);
  private readonly asset = computed(() => this.w.background()?.data);
  readonly view = signal(home);
  readonly pointer = signal<Point | null>(null);
  private readonly fingers = new Map<number, Point>();
  private space = false;
  private pendingTap?: { p: Point; radius: number };
  private drag?: { kind: 'pan' | 'speaker' | 'listener' | 'edit'; offset: Point; index?: number };
  readonly axes = ['x', 'y'] as const;
  readonly bounds = new FormGroup({ low: new FormControl(70), high: new FormControl(90) });
  private readonly limits = signal(this.bounds.value, {
    equal: (a, b) => a.low === b.low && a.high === b.high,
  });
  readonly range = computed(() => {
    const { low, high } = this.limits();
    if (low == null || high == null || low < -2000 || high > 2000 || low >= high) return null;
    return { low, high, ticks: Array.from({ length: 5 }, (_, i) => low + ((high - low) * i) / 4) };
  });
  readonly gradient = 'linear-gradient(to right,' + palette.join(',') + ')';
  readonly room = computed<Room | null>(() => {
    const r = this.t.room();
    return r.widthM > 0 && r.depthM > 0 && r.widthM <= 1000 && r.depthM <= 1000 ? r : null;
  });
  private readonly plot = computed(() => {
    const { width, height } = this.size(),
      room = this.room();
    return room && width && height ? transform(fitRoom(room, width, height), this.view()) : null;
  });
  readonly level = computed(() => {
    const grid = this.coverage(),
      room = this.room();
    return grid && room && !this.stale() && this.t.allowed(this.listener())
      ? measure(grid, room, this.listener())
      : null;
  });
  private readonly heatEnabled = computed(() => this.w.prefs().heat);
  private readonly raster = computed(() => {
    const grid = this.coverage(),
      range = this.range();
    return grid && grid.minDb !== null && range ? heatmap(grid, range.low, range.high) : null;
  });
  readonly image = computed(() => (this.heatEnabled() ? this.raster() : null));
  private readonly drawing = computed(() => {
    const room = this.room(),
      plot = this.plot(),
      v = this.w.prefs();
    if (!room || !plot) return null;
    return {
      room,
      plot,
      polygon: this.t.vertices(),
      objects: this.t.objects(),
      speakers: markers(room, plot, this.layout().sources),
      selected: this.selected(),
      vertex: this.w.vertex(),
      object: this.w.object(),
      draft: this.t.draft(),
      listener: this.listener(),
      level: this.level(),
      grid: v.grid,
      stage: v.stage,
      cones: v.cones,
      image: this.image(),
      stale: this.stale(),
      bg: this.w.background(),
      bitmap: this.bitmap(),
      trace: this.trace(),
    };
  });
  constructor() {
    const destroy = inject(DestroyRef);
    effect((cleanup) => {
      this.trace.set(null);
      const i = this.selected();
      if (i === null || !this.paths() || this.three() || this.stale() || this.w.gesture()) return;
      const request = this.w.request(),
        listener = this.listener();
      if (!request || !this.t.allowed(listener)) return;
      const sub = timer(220)
        .pipe(switchMap(() => this.api.paths(request, listener, i)))
        .subscribe({
          next: (trace) => this.trace.set(trace),
          error: () =>
            this.w.message.set('Cannot trace paths. Check the API and selected speaker.'),
        });
      cleanup(() => sub.unsubscribe());
    });
    this.bounds.valueChanges.pipe(takeUntilDestroyed()).subscribe(({ low, high }) => {
      this.limits.set({ low, high });
      if (low != null && high != null && low >= -2000 && high <= 2000 && low < high)
        this.w.preference({ low, high });
    });
    effect(() => {
      this.w.session();
      untracked(() => {
        this.t.choose();
        this.bounds.patchValue(this.w.prefs(), { emitEvent: false });
        this.limits.set(this.bounds.value);
      });
    });
    effect(() => {
      this.w.viewReset();
      this.pointer.set(null);
      this.view.set(home);
    });
    effect((cleanup) => {
      const data = this.asset();
      this.bitmap.set(null);
      if (!data) return;
      let disposed = false,
        asset: ImageBitmap | undefined;
      cleanup(() => {
        disposed = true;
        asset?.close();
      });
      let raw: string;
      try {
        raw = atob(data.split(',')[1]);
      } catch {
        this.w.message.set('Invalid embedded image.');
        return;
      }
      const bytes = new Uint8Array(raw.length);
      for (let i = 0; i < raw.length; i++) bytes[i] = raw.charCodeAt(i);
      decode(new Blob([bytes]))
        .then((b) => {
          if (disposed) b.close();
          else {
            asset = b;
            this.bitmap.set(b);
          }
        })
        .catch(() => {
          if (!disposed) this.w.message.set('Missing or invalid background. Remove or replace it.');
        });
    });
    afterNextRender(() => {
      this.resize();
      if (typeof ResizeObserver !== 'undefined') {
        const observer = new ResizeObserver(() => this.resize());
        observer.observe(this.canvas().nativeElement);
        destroy.onDestroy(() => observer.disconnect());
      }
    });
    effect((cleanup) => {
      const size = this.size();
      if (this.three() || !size.width || !size.height) return;
      const scene = this.drawing();
      const frame = requestAnimationFrame(() => {
        const canvas = this.canvas().nativeElement;
        const w = Math.round(size.width * size.dpr),
          h = Math.round(size.height * size.dpr);
        if (canvas.width !== w) canvas.width = w;
        if (canvas.height !== h) canvas.height = h;
        const ctx = canvas.getContext('2d');
        if (!ctx) return;
        ctx.setTransform(w / size.width, 0, 0, h / size.height, 0, 0);
        ctx.clearRect(0, 0, size.width, size.height);
        if (scene) draw(ctx, scene);
      });
      cleanup(() => cancelAnimationFrame(frame));
    });
  }
  resize() {
    const { width, height } = this.canvas().nativeElement.getBoundingClientRect();
    this.size.set({ width, height, dpr: pixelRatio(width, height) });
  }
  position(axis: 'x' | 'y', field: HTMLInputElement) {
    const r = this.room();
    if (!r) return;
    if (Number.isFinite(field.valueAsNumber))
      this.listener.update((p) => ({
        ...p,
        [axis]: clamp(field.valueAsNumber, axis === 'x' ? r.widthM : r.depthM),
      }));
    field.value = String(this.listener()[axis]);
  }
  private local(event: MouseEvent) {
    const rect = this.canvas().nativeElement.getBoundingClientRect();
    return { x: event.clientX - rect.left, y: event.clientY - rect.top };
  }
  zoom(factor: number, event?: WheelEvent) {
    event?.preventDefault();
    const { width, height } = this.size();
    this.view.update((v) =>
      zoomAt(v, event ? this.local(event) : { x: width / 2, y: height / 2 }, factor),
    );
  }
  fit() {
    this.view.set(home);
  }
  @HostListener('window:keydown', ['$event'])
  @HostListener('window:keyup', ['$event'])
  key(e: KeyboardEvent) {
    if (
      e.code === 'Space' &&
      (e.type === 'keyup' || e.target === document.body || e.target === this.canvas().nativeElement)
    ) {
      this.space = e.type === 'keydown';
      if (this.space) e.preventDefault();
    }
    if (e.key === 'Escape') this.t.choose();
  }
  @HostListener('window:blur') cancel() {
    this.space = false;
    this.drag = undefined;
    this.fingers.clear();
    this.pendingTap = undefined;
    this.w.end();
  }
  private metres(p: Point) {
    const room = this.room()!,
      v = toRoom(p, room, this.plot()!);
    const round = (n: number, max: number) =>
      n === max || max < 1 ? n : clamp(Math.round(n * 100) / 100, max);
    return { x: round(v.x, room.widthM), y: round(v.y, room.depthM) };
  }
  start(event: PointerEvent) {
    const plot = this.plot(),
      room = this.room();
    if (!plot || !room || event.button > 1 || this.fingers.size >= 2) return;
    const p = this.local(event),
      q = this.metres(p),
      r = event.pointerType === 'touch' ? 23 : 16;
    const offset = { x: 0, y: 0 };
    this.canvas().nativeElement.setPointerCapture(event.pointerId);
    this.fingers.set(event.pointerId, p);
    if (this.fingers.size === 2 || this.space || event.button === 1 || this.t.tool() === 'Pan') {
      this.pendingTap = undefined;
      this.drag = { kind: 'pan', offset };
      return;
    }
    const inPlot =
      p.x >= plot.x && p.x <= plot.x + plot.width && p.y >= plot.y && p.y <= plot.y + plot.height;
    const tool = this.t.tool();
    if (tool === 'Image') {
      this.w.begin();
      this.t.begin(q, 'image');
      this.drag = { kind: 'edit', offset };
      return;
    }
    if (tool !== 'Select' && tool !== 'Listener') {
      if (inPlot && event.pointerType === 'touch') {
        this.pendingTap = { p: q, radius: (r * room.widthM) / plot.width };
        return;
      }
      if (inPlot) {
        this.w.begin();
        this.t.point(q, (r * room.widthM) / plot.width);
        this.w.end();
      }
      return;
    }
    const speakers = markers(room, plot, this.layout().sources);
    const active = speakers.find((s) => s.index === this.selected());
    if (tool === 'Select' && active && distance(handle(active, active.azimuth), p) < 12) {
      this.w.begin();
      this.t.begin(q, 'angle');
      this.drag = { kind: 'edit', offset };
      return;
    }
    const hit =
      tool === 'Select'
        ? speakers
            .filter((s) => distance(p, s) <= r)
            .sort(
              (a, b) =>
                distance(p, a) - distance(p, b) || Number(b === active) - Number(a === active),
            )[0]
        : undefined;
    if (!hit && tool === 'Select') {
      const h = this.t.hit(q, (Math.min(11, r) * room.widthM) / plot.width);
      if (h) {
        this.w.begin();
        this.t.begin(q, h);
        this.drag = { kind: 'edit', offset };
        return;
      }
    }
    const listener = toPixel(this.listener(), room, plot);
    const target = hit ?? (distance(listener, p) < r ? listener : null);
    if (!inPlot && !target) return;
    this.w.begin();
    this.w.select('speaker', hit?.index ?? null);
    this.drag = {
      kind: hit ? 'speaker' : 'listener',
      index: hit?.index,
      offset: target ? { x: p.x - target.x, y: p.y - target.y } : offset,
    };
    if (!target && event.pointerType !== 'touch') this.listener.set(q);
  }
  dragTo(event: PointerEvent) {
    if (!this.plot()) return;
    const p = this.local(event);
    const position = this.metres(p);
    if (this.pointer()?.x !== position.x || this.pointer()?.y !== position.y)
      this.pointer.set(position);
    const prev = this.fingers.get(event.pointerId);
    if (!prev || !this.drag) return;
    const old = [...this.fingers.values()];
    this.fingers.set(event.pointerId, p);
    if (old.length === 2) {
      const [a, b] = this.fingers.values(),
        m = mid(old[0], old[1]);
      this.view.update((v) =>
        pan(zoomAt(v, m, distance(a, b) / Math.max(1, distance(old[0], old[1]))), m, mid(a, b)),
      );
      return;
    }
    if (this.drag.kind === 'pan') {
      this.view.update((v) => pan(v, prev, p));
      return;
    }
    const { offset, index } = this.drag;
    const point = this.metres({ x: p.x - offset.x, y: p.y - offset.y });
    if (this.drag.kind === 'edit') this.t.drag(point);
    else if (index === undefined) this.listener.set(point);
    else if (this.t.allowed(point)) this.move.emit({ index, point });
  }
  end(event: PointerEvent) {
    if (!this.fingers.delete(event.pointerId)) return;
    if (this.pendingTap) {
      if (event.type === 'pointerup') {
        this.w.begin();
        this.t.point(this.pendingTap.p, this.pendingTap.radius);
        this.w.end();
      }
      this.pendingTap = undefined;
    }
    if (
      event.type === 'pointerup' &&
      event.pointerType === 'touch' &&
      this.drag?.kind === 'listener' &&
      this.plot()
    ) {
      const p = this.local(event),
        { offset } = this.drag;
      this.listener.set(this.metres({ x: p.x - offset.x, y: p.y - offset.y }));
    }
    if (!this.fingers.size) {
      this.drag = undefined;
      this.w.end();
    }
  }
  deleteSelected() {
    const i = this.selected();
    if (i !== null) this.remove.emit(i);
    else this.t.delete();
  }
}
