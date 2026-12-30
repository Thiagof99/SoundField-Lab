import { scene } from '../../project/project';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { firstValueFrom } from 'rxjs';
import { CoverageRequest, CoverageResponse } from './contracts';
import { SoundfieldApi } from './soundfield-api';

const request: CoverageRequest = {
  room: { widthM: 5, depthM: 2 },
  columns: 2,
  rows: 1,
  sources: [{ id: 'a', xM: 1, yM: 1, referenceLevelDb: 0 }],
};
const valid: CoverageResponse = {
  columns: 2,
  rows: 1,
  model: 'free-field-incoherent-v1',
  valuesDb: [0, -7.19587242],
  minDb: -7.19587242,
  maxDb: 0,
};

describe('SoundfieldApi', () => {
  let http: HttpTestingController;
  let api: SoundfieldApi;
  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [provideHttpClient(), provideHttpClientTesting()],
    });
    http = TestBed.inject(HttpTestingController);
    api = TestBed.inject(SoundfieldApi);
  });
  afterEach(() => http.verify());

  it('keeps imported extension fields local even on nested points', () => {
    const p = scene(3);
    const extra = { notes: 'private' };
    Object.assign(p.environment, extra);
    Object.assign(p.environment.surfaces[0].a, extra);
    Object.assign(p.listener, extra);
    Object.assign(p.layout.sources[0], extra);
    const layout = { ...p.layout, environment: p.environment };
    const coverage = api.coverage(layout).subscribe();
    const trace = api.paths(layout, p.listener, 0).subscribe();
    for (const route of ['coverage', 'paths']) {
      const body = http.expectOne('/api/v1/' + route).request.body;
      expect(JSON.stringify(body)).not.toContain('private');
      expect(body.environment).toEqual(scene(3).environment);
    }
    coverage.unsubscribe();
    trace.unsubscribe();
  });

  it('makes a relative GET and checks status', async () => {
    const result = firstValueFrom(api.health());
    http.expectOne({ method: 'GET', url: '/api/v1/health' }).flush({ status: 'ok' });
    await expect(result).resolves.toEqual({ status: 'ok' });
  });

  it('rejects an unexpected health response', async () => {
    const result = firstValueFrom(api.health());
    http.expectOne('/api/v1/health').flush({ status: 'error' });
    await expect(result).rejects.toMatchObject({ kind: 'invalid-response' });
  });

  it('POSTs the unmodified request and preserves zero, negative levels and precision', async () => {
    const result = firstValueFrom(api.coverage(request));
    const post = http.expectOne({ method: 'POST', url: '/api/v1/coverage' });
    expect(post.request.body).toEqual(request);
    post.flush(valid);
    await expect(result).resolves.toEqual(valid);
  });

  it('accepts absent levels for an empty room', async () => {
    const empty = { ...valid, valuesDb: [null, null], minDb: null, maxDb: null };
    const result = firstValueFrom(api.coverage({ ...request, sources: [] }));
    http.expectOne('/api/v1/coverage').flush(empty);
    await expect(result).resolves.toEqual(empty);
  });

  it.each([
    { valuesDb: [0] },
    { valuesDb: [0, null] },
    { valuesDb: ['0', -7.19587242] },
    { minDb: null },
    { maxDb: 10 },
    { columns: 1, rows: 2 },
    { model: 'other' },
    { valuesDb: [NaN, 0] },
  ])('rejects an inconsistent response %j', async (patch) => {
    const result = firstValueFrom(api.coverage(request));
    http.expectOne('/api/v1/coverage').flush({ ...valid, ...patch });
    await expect(result).rejects.toMatchObject({ kind: 'invalid-response' });
  });

  it('rejects fabricated zeroes for a room with no sources', async () => {
    const result = firstValueFrom(api.coverage({ ...request, sources: [] }));
    http.expectOne('/api/v1/coverage').flush({ ...valid, valuesDb: [0, 0], minDb: 0 });
    await expect(result).rejects.toMatchObject({ kind: 'invalid-response' });
  });

  it.each([400, 413, 500])('keeps a structured backend error for HTTP %i', async (status) => {
    const result = firstValueFrom(api.coverage(request));
    http
      .expectOne('/api/v1/coverage')
      .flush(
        { error: { code: 'ERROR', message: 'Request rejected.' } },
        { status, statusText: 'Error' },
      );
    await expect(result).rejects.toMatchObject({ kind: 'rejected', message: 'Request rejected.' });
  });

  it.each([502, 503, 504])('offers a retry after a gateway error (%i)', async (status) => {
    const result = firstValueFrom(api.health());
    http
      .expectOne('/api/v1/health')
      .flush(
        { error: { code: 'GATEWAY', message: 'Unavailable.' } },
        { status, statusText: 'Unavailable' },
      );
    await expect(result).rejects.toMatchObject({ kind: 'offline' });
  });

  it('handles network errors and a proxy with no upstream', async () => {
    const offline = firstValueFrom(api.health());
    http.expectOne('/api/v1/health').error(new ProgressEvent('error'));
    await expect(offline).rejects.toMatchObject({ kind: 'offline' });
    const proxy = firstValueFrom(api.health());
    http
      .expectOne('/api/v1/health')
      .flush('proxy failure', { status: 502, statusText: 'Bad Gateway' });
    await expect(proxy).rejects.toMatchObject({ kind: 'offline' });
  });
});
