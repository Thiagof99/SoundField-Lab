import { version } from '../../package.json';
import { Component, computed, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { ReactiveFormsModule } from '@angular/forms';
import { catchError, EMPTY, finalize, map, Subject, timer, switchMap, takeUntil } from 'rxjs';
import { CoverageRequest, CoverageResponse } from './core/api/contracts';
import { ApiFailure, SoundfieldApi } from './core/api/soundfield-api';
import { CoverageResults } from './features/coverage/coverage-results';
import { LayoutEditor } from './features/layout-editor/layout-editor';

import { Properties } from './features/environment/properties';
import { Workspace } from './project/workspace';
import { ProjectBar } from './project/project-bar';
import { scene } from './project/project';
import { FloorPlan } from './features/floor-plan/floor-plan';
import { Point } from './features/floor-plan/geometry';
import { Icon } from './shared/icon';

interface Calculation {
  room: CoverageRequest['room'];
  coverage: CoverageResponse;
  sourceCount: number;
  revision: number;
}

@Component({
  selector: 'app-root',
  imports: [
    ReactiveFormsModule,
    ProjectBar,
    Properties,
    Icon,
    FloorPlan,
    LayoutEditor,
    CoverageResults,
  ],
  templateUrl: './app.html',
  styleUrl: './app.scss',
})
export class App {
  protected readonly version = version;
  private readonly api = inject(SoundfieldApi);
  private readonly checks = new Subject<void>();
  private readonly calculations = new Subject<CoverageRequest>();
  protected readonly w = inject(Workspace);
  private readonly revision = this.w.revision;
  protected readonly form = this.w.form;
  protected readonly selected = this.w.selected;
  protected readonly listener = this.w.listener;
  protected readonly layout = this.w.layout;
  // Never stretch a previous calculation to fit a differently sized room.
  protected readonly field = computed(() => {
    const last = this.last(),
      { room, sources } = this.layout();
    return sources.length && last?.room.widthM === room.widthM && last.room.depthM === room.depthM
      ? last.coverage
      : null;
  });
  protected readonly invalid = computed(() => {
    this.revision();
    return !this.form.valid || !!this.w.problem();
  });
  protected readonly connection = signal<'Checking' | 'Online' | 'Offline' | 'Error'>('Checking');
  protected readonly error = signal('');
  protected readonly loading = signal(false);
  protected readonly last = signal<Calculation | null>(null);
  protected readonly stale = computed(() => {
    const result = this.last();
    return result !== null && result.revision !== this.revision();
  });

  constructor() {
    this.w.changes.pipe(takeUntilDestroyed()).subscribe(() => {
      if (this.connection() === 'Online') this.error.set('');
    });
    this.w.changes
      .pipe(
        switchMap(() => timer(350).pipe(takeUntil(this.calculations))),
        takeUntilDestroyed(),
      )
      .subscribe(() => {
        if (this.w.prefs().auto && !this.w.editingSound) this.calculate();
      });

    this.calculations
      .pipe(
        switchMap((request) => {
          this.loading.set(true);
          this.error.set('');
          const revision = this.revision();
          return this.api.coverage(request).pipe(
            takeUntil(this.w.changes),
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
    const request = this.w.request();
    if (request) this.calculations.next(request);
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
    this.w.replace(scene(reference ? 1 : 0));
  }

  private report(failure: ApiFailure) {
    this.connection.set(
      failure.kind === 'offline' ? 'Offline' : failure.kind === 'rejected' ? 'Online' : 'Error',
    );
    this.error.set(failure.message);
    return EMPTY;
  }
}
