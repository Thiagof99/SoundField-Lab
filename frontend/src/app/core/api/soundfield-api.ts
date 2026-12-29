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
    if (isApiError(body)) {
      return throwError(() => new ApiFailure('rejected', body.error.message));
    }
    // A refused upstream connection can arrive as a dev-proxy 5xx.
    if (error.status === 0 || error.status >= 500) {
      return throwError(
        () =>
          new ApiFailure(
            'offline',
            'Cannot reach the backend. Start the C++ server on port 8080 and retry.',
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
    return this.http.post<unknown>('/api/v1/coverage', request, { timeout: 15000 }).pipe(
      map((value) => {
        if (!isCoverage(value, request)) throw new Error('Invalid coverage response');
        return value;
      }),
      catchError(handleFailure),
    );
  }
}
