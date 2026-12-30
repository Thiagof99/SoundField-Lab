import {
  Component,
  afterNextRender,
  computed,
  DestroyRef,
  effect,
  ElementRef,
  inject,
  input,
  output,
  signal,
  viewChild,
} from '@angular/core';
import { Tools } from '../environment/tools';
import { initial, renderer } from './renderer';

@Component({
  selector: 'app-view3d',
  template: `
    <div>
      <button (click)="camera.set(initial)">Reset camera</button>
      <button (click)="pan.set(!pan())">{{ pan() ? 'Pan' : 'Orbit' }} · switch</button>
      <button aria-label="Zoom camera in" (click)="zoom(1.2)">+</button
      ><button aria-label="Zoom camera out" (click)="zoom(1 / 1.2)">−</button>
      <button
        [attr.aria-pressed]="t.w.prefs().heat"
        (click)="t.w.preference({ heat: !t.w.prefs().heat })"
      >
        Heatmap {{ t.w.prefs().heat ? 'on' : 'off' }}
      </button>
      <span>3D view · horizontal simulation</span>
    </div>
    <canvas
      #surface
      aria-label="3D view. Drag to orbit, Shift-drag to pan."
      (wheel)="$event.preventDefault(); zoom($event.deltaY < 0 ? 1.1 : 1 / 1.1)"
      (pointerdown)="start($event)"
      (pointermove)="move($event)"
      (lostpointercapture)="drag = null"
      (webglcontextlost)="fail()"
    ></canvas>
  `,
  styles: `
    canvas {
      width: 100%;
      height: clamp(280px, 55vh, 600px);
      display: block;
      touch-action: none;
    }
    div {
      display: flex;
      align-items: center;
      flex-wrap: wrap;
      padding: 12px;
      gap: 12px;
      color: var(--muted);
      font-size: 12px;
    }
    button {
      color: var(--accent);
      padding: 4px 8px;
      border: 1px solid #345;
    }
  `,
})
export class View3d {
  readonly image = input.required<HTMLCanvasElement | null>();
  readonly stale = input(false);
  readonly fallback = output<void>();
  readonly t = inject(Tools);
  readonly surface = viewChild.required<ElementRef<HTMLCanvasElement>>('surface');
  readonly camera = signal(initial);
  readonly initial = initial;
  readonly pan = signal(false);
  private readonly cones = computed(() => this.t.w.prefs().cones);
  readonly model = computed(() => ({
    layout: this.t.w.layout(),
    outline: this.t.outline(),
    objects: this.t.objects(),
    cones: this.cones(),
    listener: this.t.w.listener(),
  }));
  drag: { id: number; x: number; y: number; pan: boolean } | null = null;
  private gpu = signal<ReturnType<typeof renderer>>(null);
  private size = signal(0);
  constructor() {
    const destroy = inject(DestroyRef);
    afterNextRender(() => {
      const canvas = this.surface().nativeElement;
      const gpu = renderer(canvas);
      if (!gpu) {
        this.fail();
        return;
      }
      this.gpu.set(gpu);
      const observer = new ResizeObserver(() => this.size.update((n) => n + 1));
      observer.observe(canvas);
      destroy.onDestroy(() => {
        observer.disconnect();
        gpu.dispose();
      });
    });
    effect(() => {
      this.gpu()?.update(this.model());
    });
    const floor = computed(() => ({
      outline: this.t.outline(),
      layout: this.t.w.layout(),
      image: this.image(),
      stale: this.stale(),
    }));
    effect(() => {
      const f = floor();
      this.gpu()?.floor(f, f.image, f.stale);
    });
    effect((cleanup) => {
      const gpu = this.gpu(),
        camera = this.camera();
      this.model();
      floor();
      this.size();
      if (gpu) {
        const id = requestAnimationFrame(() => gpu.render(camera));
        cleanup(() => cancelAnimationFrame(id));
      }
    });
  }
  fail() {
    this.t.w.message.set('WebGL unavailable. Continue editing in 2D.');
    this.fallback.emit();
  }
  zoom(factor: number) {
    this.camera.update((c) => ({ ...c, zoom: Math.max(0.2, Math.min(8, c.zoom * factor)) }));
  }
  start(e: PointerEvent) {
    this.surface().nativeElement.setPointerCapture(e.pointerId);
    this.drag = {
      id: e.pointerId,
      x: e.clientX,
      y: e.clientY,
      pan: this.pan() || e.shiftKey || e.button === 1,
    };
  }
  move(e: PointerEvent) {
    const d = this.drag;
    if (!d || e.pointerId !== d.id) return;
    const dx = e.clientX - d.x,
      dy = e.clientY - d.y;
    d.x = e.clientX;
    d.y = e.clientY;
    this.camera.update((c) =>
      d.pan
        ? { ...c, x: c.x + dx, y: c.y + dy }
        : {
            ...c,
            yaw: c.yaw + dx * 0.01,
            tilt: Math.max(0.05, Math.min(1.48, c.tilt + dy * 0.01)),
          },
    );
  }
}
