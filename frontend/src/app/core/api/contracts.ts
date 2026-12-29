import type { Point } from '../../features/floor-plan/geometry';
import type { Surface } from '../../project/geometry';
export type Mode = 'free' | 'direct' | 'reflections';
export interface Environment {
  polygon: Point[];
  surfaces: Surface[];
  mode: Mode;
  boundaryLoss: number;
}
export interface Room {
  widthM: number;
  depthM: number;
}

export interface SoundSource {
  id: string;
  azimuth?: number;
  beam?: number;
  offAxis?: number;
  enabled?: boolean;
  xM: number;
  yM: number;
  referenceLevelDb: number;
}

export interface CoverageRequest {
  room: Room;
  environment?: Environment;
  columns: number;
  rows: number;
  sources: SoundSource[];
}

export interface CoverageResponse {
  columns: number;
  rows: number;
  valuesDb: (number | null)[];
  minDb: number | null;
  maxDb: number | null;
  model: 'free-field-incoherent-v1' | 'direct-v1' | 'reflections-v1';
}

export interface HealthResponse {
  status: 'ok';
}

export interface ApiError {
  error: { code: string; message: string };
}

function record(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

export function isHealth(value: unknown): value is HealthResponse {
  return record(value) && value['status'] === 'ok';
}

export function isApiError(value: unknown): value is ApiError {
  if (!record(value)) return false;
  const error = value['error'];
  return (
    record(error) &&
    typeof error['code'] === 'string' &&
    typeof error['message'] === 'string' &&
    error['message'].length > 0
  );
}

// Check the response against its request before the table indexes into it.
export function isCoverage(value: unknown, request: CoverageRequest): value is CoverageResponse {
  if (
    !record(value) ||
    value['model'] !==
      { free: 'free-field-incoherent-v1', direct: 'direct-v1', reflections: 'reflections-v1' }[
        request.environment?.mode ?? 'free'
      ] ||
    value['columns'] !== request.columns ||
    value['rows'] !== request.rows
  )
    return false;

  const cells: unknown = value['valuesDb'];
  if (!Array.isArray(cells) || cells.length !== request.columns * request.rows) return false;
  if (request.sources.every((s) => s.enabled === false)) {
    return (
      value['minDb'] === null && value['maxDb'] === null && cells.every((cell) => cell === null)
    );
  }

  let min = Infinity;
  let max = -Infinity;
  for (const cell of cells) {
    if (
      cell === null &&
      request.environment &&
      (request.environment.polygon.length ||
        request.environment.surfaces.some((s) => s.kind !== 'wall'))
    )
      continue;
    if (typeof cell !== 'number' || !Number.isFinite(cell)) return false;
    min = Math.min(min, cell);
    max = Math.max(max, cell);
  }
  if (min === Infinity) return value['minDb'] === null && value['maxDb'] === null;
  return value['minDb'] === min && value['maxDb'] === max;
}
