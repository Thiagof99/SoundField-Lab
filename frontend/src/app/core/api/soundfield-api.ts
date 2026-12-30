import type { Point } from '../../features/floor-plan/geometry';
import { HttpClient, HttpErrorResponse } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { catchError, map, Observable, throwError } from 'rxjs';
import {
  CoverageRequest,
  CoverageResponse,
  HealthResponse,
  isApiError,
  isCoverage,
  isHealth,
} from './contracts';

export interface Trace {
  direct: boolean;
  bounces: Point[];
}

function point({ x, y }: Point): Point {
  return { x, y };
}

// Imported JSON can contain extra fields even after structural validation.
// Build the wire representation explicitly, including nested coordinates.
function payload({ room, columns, rows, sources, environment }: CoverageRequest): CoverageRequest {
  const request: CoverageRequest = {
    room: { widthM: room.widthM, depthM: room.depthM },
    columns,
    rows,
    sources: sources.map(({ id, xM, yM, referenceLevelDb, azimuth, beam, offAxis, enabled }) => ({
      id,
      xM,
      yM,
      referenceLevelDb,
      azimuth,
      beam,
      offAxis,
      enabled,
    })),
  };
  if (environment) {
    const { mode, boundaryLoss, polygon, surfaces } = environment;
    request.environment = {
      mode,
      boundaryLoss,
      polygon: polygon.map(point),
      surfaces: surfaces.map(({ kind, a, b, material, loss, reflection, reflect }) => ({
        kind,
        a: point(a),
        b: point(b),
        material,
        loss,
        reflection,
        reflect,
      })),
    };
  }
  return request;
}

export class ApiFailure extends Error {
  constructor(
    readonly kind: 'offline' | 'invalid-response' | 'rejected',
    message: string,
  ) {
    super(message);
  }
}

function handleFailure(error: unknown): Observable<never> {
  if (error instanceof HttpErrorResponse) {
    const body: unknown = error.error;
    if (isApiError(body) && ![502, 503, 504].includes(error.status)) {
      return throwError(() => new ApiFailure('rejected', body.error.message));
    }
    // A refused upstream connection can arrive as a dev-proxy 5xx.
    if (error.status === 0 || error.status >= 500) {
      return throwError(
        () =>
          new ApiFailure(
            'offline',
            'Cannot reach the calculation service. Wait a moment and retry.',
          ),
      );
    }
  }
  return throwError(
    () =>
      new ApiFailure(
        'invalid-response',
        'Unexpected API response. Check the backend version and retry.',
      ),
  );
}

@Injectable({ providedIn: 'root' })
export class SoundfieldApi {
  private readonly http = inject(HttpClient);

  paths(request: CoverageRequest, listener: Point, sourceIndex: number): Observable<Trace> {
    return this.http
      .post<unknown>(
        '/api/v1/paths',
        { ...payload(request), listener: point(listener), sourceIndex },
        { timeout: 5000 },
      )
      .pipe(
        map((raw) => {
          const data = raw as Partial<Trace> | null;
          if (
            !data ||
            typeof data.direct !== 'boolean' ||
            !Array.isArray(data.bounces) ||
            data.bounces.length > 56 ||
            !data.bounces.every(
              (p) =>
                p &&
                Number.isFinite(p.x) &&
                Number.isFinite(p.y) &&
                p.x >= 0 &&
                p.x <= request.room.widthM &&
                p.y >= 0 &&
                p.y <= request.room.depthM,
            )
          )
            throw Error('Invalid trace');
          return { direct: data.direct, bounces: data.bounces };
        }),
        catchError(handleFailure),
      );
  }

  health(): Observable<HealthResponse> {
    return this.http.get<unknown>('/api/v1/health', { timeout: 5000 }).pipe(
      map((value) => {
        if (!isHealth(value)) throw new Error('Invalid health response');
        return value;
      }),
      catchError(handleFailure),
    );
  }

  coverage(request: CoverageRequest): Observable<CoverageResponse> {
    return this.http.post<unknown>('/api/v1/coverage', payload(request), { timeout: 15000 }).pipe(
      map((value) => {
        if (!isCoverage(value, request)) throw new Error('Invalid coverage response');
        return value;
      }),
      catchError(handleFailure),
    );
  }
}
