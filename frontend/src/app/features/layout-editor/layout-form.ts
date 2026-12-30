import { FormArray, FormControl, FormGroup, ValidatorFn, Validators } from '@angular/forms';
import { CoverageRequest, SoundSource } from '../../core/api/contracts';

export const MAX_SOURCES = 32;
export const demo: CoverageRequest = {
  room: { widthM: 20, depthM: 12 },
  columns: 160,
  rows: 96,
  sources: [
    { id: 'A', xM: 5, yM: 2, referenceLevelDb: 90 },
    { id: 'B', xM: 15, yM: 2, referenceLevelDb: 90 },
  ],
};

export const example: CoverageRequest = {
  room: { widthM: 6, depthM: 2 },
  columns: 3,
  rows: 2,
  sources: [{ id: 'main', xM: 1, yM: 0.5, referenceLevelDb: 90 }],
};

// Angular number inputs write null on clear, even during a transient edit.
function numeric(value: number, min: number, max: number, whole = false) {
  const range: ValidatorFn = (control) =>
    Number.isFinite(control.value) &&
    control.value >= min &&
    control.value <= max &&
    (!whole || Number.isInteger(control.value))
      ? null
      : { range: true };
  return new FormControl<number | null>(value, [Validators.required, range]);
}

export function sourceGroup(source: SoundSource) {
  return new FormGroup({
    azimuth: numeric(source.azimuth ?? 0, -36000, 36000),
    beam: numeric(source.beam ?? 360, 1, 360),
    offAxis: numeric(source.offAxis ?? 24, 0, 60),
    enabled: new FormControl(source.enabled ?? true, { nonNullable: true }),
    id: new FormControl(source.id, {
      nonNullable: true,
      validators: [Validators.required, Validators.maxLength(256)],
    }),
    xM: numeric(source.xM, 0, 1000),
    yM: numeric(source.yM, 0, 1000),
    referenceLevelDb: numeric(source.referenceLevelDb, 0, 120),
  });
}

function buildControls(initial: CoverageRequest) {
  return new FormGroup({
    room: new FormGroup({
      widthM: numeric(initial.room.widthM, Number.MIN_VALUE, 1000),
      depthM: numeric(initial.room.depthM, Number.MIN_VALUE, 1000),
    }),
    columns: numeric(initial.columns, 1, 256, true),
    rows: numeric(initial.rows, 1, 256, true),
    sources: new FormArray(initial.sources.map(sourceGroup), Validators.maxLength(MAX_SOURCES)),
  });
}

export type LayoutForm = ReturnType<typeof buildControls>;

// Parent-level checks run on edits to either the room or any source.
export function sourceIssues(form: LayoutForm, index: number) {
  const { room, sources } = form.controls;
  const { id, xM, yM } = sources.at(index).getRawValue();
  const { widthM, depthM } = room.getRawValue();
  return {
    duplicate:
      id.length > 0 && sources.controls.some((s, i) => i !== index && s.controls.id.value === id),
    xOutside: xM !== null && widthM !== null && xM > widthM,
    yOutside: yM !== null && depthM !== null && yM > depthM,
  };
}

export function createLayout(initial = example): LayoutForm {
  const form = buildControls(initial);
  form.addValidators(() => {
    const invalid = form.controls.sources.controls.some((_, index) => {
      const issues = sourceIssues(form, index);
      return issues.duplicate || issues.xOutside || issues.yOutside;
    });
    return invalid ? { sourceConflict: true } : null;
  });
  form.updateValueAndValidity();
  return form;
}

export function requestFrom(form: LayoutForm): CoverageRequest | null {
  if (!form.valid) return null;
  // Every numeric control is required. Only this boundary narrows away the
  // temporary nulls a user can produce by clearing an input.
  const { room, columns, rows, sources } = form.getRawValue();
  return {
    room: { widthM: room.widthM!, depthM: room.depthM! },
    columns: columns!,
    rows: rows!,
    sources: sources.map((s) => ({
      ...(s.azimuth === 0 && s.beam === 360 && s.offAxis === 24 && s.enabled
        ? {}
        : { azimuth: s.azimuth!, beam: s.beam!, offAxis: s.offAxis!, enabled: s.enabled }),
      id: s.id,
      xM: s.xM!,
      yM: s.yM!,
      referenceLevelDb: s.referenceLevelDb!,
    })),
  };
}

export type LayoutValues = ReturnType<LayoutForm['getRawValue']>;

export function addSource(form: LayoutForm, xM: number, yM: number) {
  const sources = form.controls.sources;
  if (sources.length >= MAX_SOURCES) return null;
  const ids = new Set(sources.controls.map((s) => s.controls.id.value));
  let number = sources.length + 1;
  while (ids.has('source-' + number)) number++;
  sources.push(sourceGroup({ id: 'source-' + number, xM, yM, referenceLevelDb: 90 }));
  return sources.length - 1;
}
