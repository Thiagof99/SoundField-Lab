import { FormControl, FormGroup, ReactiveFormsModule } from '@angular/forms';
import { toSignal } from '@angular/core/rxjs-interop';
import { DecimalPipe } from '@angular/common';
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
} from '@angular/core';
import { CoverageResponse, Room } from '../../core/api/contracts';
import { Icon } from '../../shared/icon';
import { LayoutValues, MAX_SOURCES } from '../layout-editor/layout-form';
import { clamp, fitRoom, measure, Point, toPixel, toRoom } from './geometry';
import { heatmap, palette } from './heatmap';
import { drawMarkers, drawRoom, markers } from './render';

@Component({
  selector: 'app-floor-plan',
  imports: [DecimalPipe, Icon, ReactiveFormsModule],
  templateUrl: './floor-plan.html',
  styleUrl: './floor-plan.scss',
  host: { '(window:resize)': 'resize()', '(keydown.escape)': 'placing.set(false)' },
})
export class FloorPlan {
  readonly layout = input.required<LayoutValues>();
  readonly coverage = input.required<CoverageResponse | null>();
  readonly stale = input.required<boolean>();
  readonly listener = model.required<Point>();
  readonly selected = model<number | null>(null);
  readonly move = output<{ index: number; point: Point }>();
  readonly place = output<Point>();
  readonly remove = output<number>();

  private readonly canvas = viewChild.required<ElementRef<HTMLCanvasElement>>('plan');
  private readonly size = signal({ width: 0, height: 0, dpr: 1 });
  private drag?: { pointer: number; index: number | null; offset: Point };
  private frame = 0;
  protected readonly axes = ['x', 'y'] as const;
  protected readonly placing = signal(false);
  protected readonly full = computed(() => this.layout().sources.length >= MAX_SOURCES);
  protected readonly heat = signal(true);
  protected readonly grid = signal(true);
  protected readonly stage = signal(true);
  protected readonly bounds = new FormGroup({
    low: new FormControl(70),
    high: new FormControl(90),
  });
  private readonly limits = toSignal(this.bounds.valueChanges, { initialValue: this.bounds.value });
  protected readonly range = computed(() => {
    const { low, high } = this.limits();
    if (low == null || high == null || !Number.isFinite(high - low) || high <= low) return null;
    return { low, high, ticks: Array.from({ length: 5 }, (_, i) => low + (high - low) * (i / 4)) };
  });
  protected readonly gradient = 'linear-gradient(to right,' + palette.join(',') + ')';
  protected readonly room = computed<Room | null>(() => {
    const { widthM, depthM } = this.layout().room;
    return widthM && depthM && widthM > 0 && depthM > 0 && widthM <= 1000 && depthM <= 1000
      ? { widthM, depthM }
      : null;
  });
  private readonly plot = computed(() => {
    const { width, height } = this.size();
    const room = this.room();
    return room && width && height ? fitRoom(room, width, height) : null;
  });
  protected readonly level = computed(() => {
    const grid = this.coverage(),
      room = this.room();
    return grid && room && !this.stale() ? measure(grid, room, this.listener()) : null;
  });
  private readonly image = computed(() => {
    const grid = this.coverage();
    const range = this.range();
    return grid && grid.minDb !== null && this.heat() && range
      ? heatmap(grid, range.low, range.high)
      : null;
  });

  constructor() {
    const destroy = inject(DestroyRef);
    afterNextRender(() => {
      const canvas = this.canvas().nativeElement;
      this.resize();
      if (typeof ResizeObserver !== 'undefined') {
        const observer = new ResizeObserver(() => this.resize());
        observer.observe(canvas);
        destroy.onDestroy(() => observer.disconnect());
      }
    });
    effect(() => {
      const size = this.size(),
        room = this.room(),
        plot = this.plot(),
        image = this.image();
      const grid = this.grid(),
        stage = this.stage(),
        stale = this.stale();
      const sources = this.layout().sources,
        selected = this.selected(),
        listener = this.listener(),
        level = this.level();
      if (!size.width || !size.height) return;
      cancelAnimationFrame(this.frame);
      this.frame = requestAnimationFrame(() => {
        const canvas = this.canvas().nativeElement;
        const w = Math.round(size.width * size.dpr),
          h = Math.round(size.height * size.dpr);
        if (canvas.width !== w) canvas.width = w;
        if (canvas.height !== h) canvas.height = h;
        const ctx = canvas.getContext('2d');
        if (!ctx) return;
        ctx.setTransform(w / size.width, 0, 0, h / size.height, 0, 0);
        ctx.clearRect(0, 0, size.width, size.height);
        if (!room || !plot) return;
        drawRoom(ctx, room, plot, image, grid, stage, stale);
        drawMarkers(
          ctx,
          plot,
          markers(room, plot, sources),
          selected,
          toPixel(listener, room, plot),
          level,
        );
      });
    });
    destroy.onDestroy(() => {
      if (this.frame) cancelAnimationFrame(this.frame);
    });
  }

  protected resize() {
    const { width, height } = this.canvas().nativeElement.getBoundingClientRect();
    this.size.set({ width, height, dpr: window.devicePixelRatio || 1 });
  }

  protected position(axis: 'x' | 'y', field: HTMLInputElement) {
    const room = this.room();
    if (!room) return;
    if (Number.isFinite(field.valueAsNumber)) {
      this.listener.update((p) => ({
        ...p,
        [axis]: clamp(field.valueAsNumber, axis === 'x' ? room.widthM : room.depthM),
      }));
    }
    field.value = String(this.listener()[axis]);
  }

  private local(event: PointerEvent): Point {
    const rect = this.canvas().nativeElement.getBoundingClientRect();
    return { x: event.clientX - rect.left, y: event.clientY - rect.top };
  }

  protected start(event: PointerEvent) {
    const plot = this.plot(),
      room = this.room();
    if (!plot || !room || this.drag || event.button !== 0) return;
    const p = this.local(event);
    const inside =
      p.x >= plot.x && p.x <= plot.x + plot.width && p.y >= plot.y && p.y <= plot.y + plot.height;
    if (this.placing() && !this.full()) {
      if (inside) {
        this.place.emit(this.metres(p));
        this.placing.set(false);
      }
      return;
    }
    const distance = (q: Point) => Math.hypot(p.x - q.x, p.y - q.y);
    const radius = event.pointerType === 'touch' ? 24 : 18;
    const speaker = markers(room, plot, this.layout().sources)
      .filter((s) => distance(s) <= radius)
      .sort(
        (a, b) =>
          distance(a) - distance(b) ||
          Number(b.index === this.selected()) - Number(a.index === this.selected()),
      )[0];
    const listener = toPixel(this.listener(), room, plot);
    const target = speaker ?? (distance(listener) <= radius ? listener : null);
    if (!inside && !target) return;
    this.canvas().nativeElement.setPointerCapture(event.pointerId);
    this.selected.set(speaker?.index ?? null);
    this.drag = {
      pointer: event.pointerId,
      index: speaker?.index ?? null,
      offset: target ? { x: p.x - target.x, y: p.y - target.y } : { x: 0, y: 0 },
    };
    if (!target) this.listener.set(this.metres(p));
  }

  private metres(p: Point) {
    const room = this.room()!;
    const { x, y } = toRoom(p, room, this.plot()!);
    // Use centimetres in typical rooms without snapping tiny layouts to zero.
    const round = (n: number, max: number) =>
      n === max || max < 1 ? n : clamp(Math.round(n * 100) / 100, max);
    return { x: round(x, room.widthM), y: round(y, room.depthM) };
  }

  protected dragTo(event: PointerEvent) {
    if (!this.drag || this.drag.pointer !== event.pointerId || !this.plot()) return;
    const { index, offset } = this.drag;
    const p = this.local(event);
    const point = this.metres({ x: p.x - offset.x, y: p.y - offset.y });
    if (index === null) this.listener.set(point);
    else this.move.emit({ index, point });
  }

  protected end(event: PointerEvent) {
    if (this.drag?.pointer === event.pointerId) this.drag = undefined;
  }

  protected deleteSelected() {
    const index = this.selected();
    if (index !== null) this.remove.emit(index);
  }
}
