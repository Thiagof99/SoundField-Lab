import { Component, computed, inject, signal } from '@angular/core';
import { takeUntilDestroyed, toSignal } from '@angular/core/rxjs-interop';
import { ReactiveFormsModule } from '@angular/forms';
import { catchError, EMPTY, finalize, map, Subject, timer, switchMap, takeUntil } from 'rxjs';
import { CoverageRequest, CoverageResponse } from './core/api/contracts';
import { ApiFailure, SoundfieldApi } from './core/api/soundfield-api';
import { CoverageResults } from './features/coverage/coverage-results';
import { LayoutEditor } from './features/layout-editor/layout-editor';
import {
  createLayout,
  addSource,
  demo,
  example,
  requestFrom,
  sourceGroup,
} from './features/layout-editor/layout-form';
import { FloorPlan } from './features/floor-plan/floor-plan';
import { clamp, Point } from './features/floor-plan/geometry';
import { Icon } from './shared/icon';

interface Calculation {
  room: CoverageRequest['room'];
  coverage: CoverageResponse;
  sourceCount: number;
  revision: number;
}

@Component({
  selector: 'app-root',
  imports: [ReactiveFormsModule, Icon, FloorPlan, LayoutEditor, CoverageResults],
  templateUrl: './app.html',
  styleUrl: './app.scss',
})
export class App {
  private readonly api = inject(SoundfieldApi);
  private readonly checks = new Subject<void>();
  private readonly calculations = new Subject<CoverageRequest>();
  private readonly revision = signal(0);

  protected readonly form = createLayout(demo);
  protected readonly selected = signal<number | null>(null);
  protected readonly listener = signal<Point>({ x: 10, y: 8 });
  protected readonly layout = computed(() => {
    this.revision();
    return this.form.getRawValue();
  });
  // Never stretch a previous calculation to fit a differently sized room.
  protected readonly field = computed(() => {
    const last = this.last(),
      { room, sources } = this.layout();
    return sources.length && last?.room.widthM === room.widthM && last.room.depthM === room.depthM
      ? last.coverage
      : null;
  });
  private readonly status = toSignal(this.form.statusChanges, { initialValue: this.form.status });
  protected readonly invalid = computed(() => this.status() !== 'VALID');
  protected readonly connection = signal<'Checking' | 'Online' | 'Offline' | 'Error'>('Checking');
  protected readonly error = signal('');
  protected readonly loading = signal(false);
  protected readonly last = signal<Calculation | null>(null);
  protected readonly stale = computed(() => {
    const result = this.last();
    return result !== null && result.revision !== this.revision();
  });

  constructor() {
    this.form.valueChanges.pipe(takeUntilDestroyed()).subscribe(() => {
      this.revision.update((n) => n + 1);
      const { widthM, depthM } = this.layout().room;
      if (this.form.controls.room.valid && widthM && depthM) {
        const p = this.listener();
        if (p.x > widthM || p.y > depthM)
          this.listener.set({ x: clamp(p.x, widthM), y: clamp(p.y, depthM) });
      }
      if (this.connection() === 'Online') this.error.set('');
    });

    // Every edit replaces the timer. Manual submission also cancels queued work.
    this.form.valueChanges
      .pipe(
        switchMap(() => timer(350).pipe(takeUntil(this.calculations))),
        takeUntilDestroyed(),
      )
      .subscribe(() => this.calculate());

    this.calculations
      .pipe(
        switchMap((request) => {
          this.loading.set(true);
          this.error.set('');
          const revision = this.revision();
          return this.api.coverage(request).pipe(
            takeUntil(this.form.valueChanges),
            map((coverage) => ({
              coverage,
              room: request.room,
              revision,
              sourceCount: request.sources.length,
            })),
            catchError((failure: ApiFailure) => this.report(failure)),
            finalize(() => this.loading.set(false)),
          );
        }),
        takeUntilDestroyed(),
      )
      .subscribe((result) => {
        this.connection.set('Online');
        this.last.set(result);
      });

    this.checks
      .pipe(
        switchMap(() =>
          this.api.health().pipe(
            takeUntil(this.calculations),
            catchError((failure: ApiFailure) => this.report(failure)),
          ),
        ),
        takeUntilDestroyed(),
      )
      .subscribe(() => {
        this.connection.set('Online');
        // Edits during startup already have a pending timer.
        if (this.revision() === 0 && !this.last()) this.calculate();
      });
    this.checkConnection();
  }

  protected checkConnection() {
    this.connection.set('Checking');
    this.error.set('');
    this.checks.next();
  }

  protected calculate() {
    const request = requestFrom(this.form);
    if (request) this.calculations.next(request);
  }

  protected place(point: Point) {
    this.selected.set(addSource(this.form, point.x, point.y));
  }

  protected move({ index, point }: { index: number; point: Point }) {
    const source = this.form.controls.sources.at(index);
    if (source && (source.controls.xM.value !== point.x || source.controls.yM.value !== point.y)) {
      source.patchValue({ xM: point.x, yM: point.y });
    }
  }

  protected remove(index: number) {
    this.form.controls.sources.removeAt(index);
    this.selected.set(null);
  }

  protected reset(reference = false) {
    const scene = reference ? example : demo;
    this.selected.set(null);
    this.listener.set(reference ? { x: 3, y: 1 } : { x: 10, y: 8 });
    const sources = this.form.controls.sources;
    // Retain matching controls so @for can reuse the existing source inputs.
    while (sources.length > scene.sources.length) {
      sources.removeAt(sources.length - 1, { emitEvent: false });
    }
    for (const source of scene.sources.slice(sources.length)) {
      sources.push(sourceGroup(source), { emitEvent: false });
    }
    this.form.reset(scene);
  }

  private report(failure: ApiFailure) {
    this.connection.set(
      failure.kind === 'offline' ? 'Offline' : failure.kind === 'rejected' ? 'Online' : 'Error',
    );
    this.error.set(failure.message);
    return EMPTY;
  }
}
