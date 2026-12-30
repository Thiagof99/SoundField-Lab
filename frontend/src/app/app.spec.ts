import { version } from '../../package.json';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { vi } from 'vitest';
import { Workspace } from './project/workspace';
import { App } from './app';
import { demo, example } from './features/layout-editor/layout-form';

const result = {
  columns: 3,
  rows: 2,
  valuesDb: [90, 83.9794, 77.9588, 90, 83.0103, 77.69551078621726],
  minDb: 77.69551078621726,
  maxDb: 90,
  model: 'free-field-incoherent-v1',
};
const endpoint = '/api/v1/coverage';

describe('Coverage planner', () => {
  let fixture: ComponentFixture<App>;
  let http: HttpTestingController;
  let root: HTMLElement;

  beforeEach(() => {
    TestBed.configureTestingModule({
      imports: [App],
      providers: [provideHttpClient(), provideHttpClientTesting()],
    });
    http = TestBed.inject(HttpTestingController);
    fixture = TestBed.createComponent(App);
    root = fixture.nativeElement;
    fixture.detectChanges();
  });
  afterEach(() => http.verify());

  function connected() {
    // Exercise the original reference fixture via the example control.
    click('.secondary');
    http.expectOne('/api/v1/health').flush({ status: 'ok' });
    fixture.detectChanges();
    click('.primary');
    return http.expectOne(endpoint);
  }
  function ready() {
    connected().flush(result);
    fixture.detectChanges();
  }
  function click(selector: string) {
    root.querySelector<HTMLButtonElement>(selector)!.click();
    fixture.detectChanges();
  }
  function edit(id: string, value: string) {
    const control = root.querySelector<HTMLInputElement>('#' + id)!;
    control.value = value;
    control.dispatchEvent(new Event('input', { bubbles: true }));
    fixture.detectChanges();
  }
  function text(selector: string) {
    return root.querySelector(selector)?.textContent?.trim();
  }

  it('loads the example, shows loading and rounds only for display', () => {
    const pending = connected();
    expect(pending.request.body).toEqual(example);
    expect(text('.primary')).toContain('Calculating');
    pending.flush(result);
    fixture.detectChanges();
    expect(text('.metric:first-child .reading')).toContain('77.70');
    expect(text('.metric:last-child .reading')).toContain('90.00');
    expect(Array.from(root.querySelectorAll('td'), (cell) => cell.textContent.trim())).toEqual([
      '90.00',
      '83.98',
      '77.96',
      '90.00',
      '83.01',
      '77.70',
    ]);
    expect(text('code')).toBe(result.model);
  });

  it('adds and removes sources, flags duplicates and retains the last snapshot', () => {
    ready();
    click('.add');
    expect(root.querySelectorAll('fieldset')).toHaveLength(2);
    expect(text('.state')).toContain('Out of date');
    expect(text('.table-title')).toContain('1 source');
    edit('id-1', 'main');
    expect(root.querySelectorAll('small')).toHaveLength(2);
    expect(root.querySelector<HTMLButtonElement>('.primary')!.disabled).toBe(true);
    click('[aria-label="Remove source 2"]');
    expect(root.querySelectorAll('small')).toHaveLength(0);
    http.expectNone(endpoint);
  });

  it('keeps keyboard focus in the source editor and uses the next unused ID', async () => {
    ready();
    edit('id-0', 'source-2');
    click('.add');
    await fixture.whenStable();
    const added = root.querySelector<HTMLInputElement>('#id-1')!;
    expect(added.value).toBe('source-3');
    expect(document.activeElement).toBe(added);
    click('.remove');
    click('.remove');
    await fixture.whenStable();
    expect(document.activeElement).toBe(root.querySelector('.add'));
  });

  it('retains stale output and edits on a lost coverage connection', () => {
    ready();
    edit('rows', '7');
    click('.primary');
    http.expectOne(endpoint).error(new ProgressEvent('error'));
    fixture.detectChanges();
    expect(text('.status')).toContain('offline');
    expect(text('.state')).toContain('Out of date');
    expect(text('td')).toBe('90.00');
    expect(root.querySelector<HTMLInputElement>('#rows')!.value).toBe('7');
    expect(root.querySelector<HTMLButtonElement>('.primary')!.disabled).toBe(false);
  });

  it('blocks invalid requests, including a room resized around an existing source', () => {
    ready();
    const originalField = root.querySelector('#id-0');
    edit('widthM', '0.5');
    expect(text('#x-error-0')).toContain('width');
    edit('columns', '3.5');
    expect(text('#columns-error')).toContain('whole number');
    click('.primary');
    http.expectNone(endpoint);
    click('.secondary');
    expect(root.querySelector('#id-0')).toBe(originalField);
    expect(root.querySelectorAll('small')).toHaveLength(0);
    click('.primary');
    const reset = http.expectOne(endpoint);
    expect(reset.request.body).toEqual(example);
    reset.flush(result);
  });

  it('cancels a pending calculation on edit and ignores its outdated response', () => {
    ready();
    click('.primary');
    const pending = http.expectOne(endpoint);
    edit('level-0', '91');
    expect(pending.cancelled).toBe(true);
    expect(text('.state')).toContain('Out of date');
    expect(text('.metric:last-child')).toContain('90.00');
    click('.primary');
    const current = http.expectOne(endpoint);
    expect(current.request.body.sources[0].referenceLevelDb).toBe(91);
    current.flush({ ...result, maxDb: 91, valuesDb: [91, ...result.valuesDb.slice(1)] });
    fixture.detectChanges();
    expect(text('.state')).toContain('Calculated');
    expect(text('.metric:last-child')).toContain('91.00');
  });

  it('does not auto-submit an edit made during the initial health check', () => {
    edit('rows', '5');
    http.expectOne('/api/v1/health').flush({ status: 'ok' });
    http.expectNone(endpoint);
  });

  it('renders a valid empty field as dashes', () => {
    ready();
    click('.remove');
    click('.primary');
    const empty = http.expectOne(endpoint);
    expect(empty.request.body.sources).toEqual([]);
    empty.flush({ ...result, valuesDb: Array(6).fill(null), minDb: null, maxDb: null });
    fixture.detectChanges();
    expect(text('.table-title')).toContain('0 sources');
    expect(text('.reading')).toContain('—');
    expect(
      Array.from(root.querySelectorAll('td')).every((td) => td.textContent.trim() === '—'),
    ).toBe(true);
  });

  it('pages across the original row stride and resets the preview after a new result', () => {
    ready();
    edit('columns', '256');
    edit('rows', '256');
    click('.primary');
    const valuesDb = Array.from({ length: 65536 }, (_, i) => i / 1000);
    http
      .expectOne(endpoint)
      .flush({ ...result, columns: 256, rows: 256, valuesDb, minDb: 0, maxDb: 65.535 });
    fixture.detectChanges();
    expect(root.querySelectorAll('td')).toHaveLength(24);
    expect(text('td')).toBe('0.00');
    const firstCell = root.querySelector('td');
    click('[aria-label="Next rows"]');
    click('[aria-label="Next columns"]');
    expect(root.querySelector('td')).toBe(firstCell);
    expect(text('td')).toBe('1.54');
    click('.secondary');
    click('.primary');
    http.expectOne(endpoint).flush(result);
    fixture.detectChanges();
    expect(text('td')).toBe('90.00');
    expect(root.querySelectorAll('td')).toHaveLength(6);
  });

  it('shows an offline status and recovers after a retry', () => {
    http.expectOne('/api/v1/health').error(new ProgressEvent('error'));
    fixture.detectChanges();
    expect(text('.status')).toContain('offline');
    expect(text('.alert')).toContain('Wait a moment and retry');
    click('.alert button');
    ready();
    expect(text('.status')).toContain('online');
    expect(root.querySelector('.alert')).toBeNull();
  });

  it('keeps the last good result and layout after errors, then accepts another submission', () => {
    ready();
    edit('id-0', 'front');
    click('.primary');
    http
      .expectOne(endpoint)
      .flush(
        { error: { code: 'INVALID_INPUT', message: 'Invalid layout.' } },
        { status: 400, statusText: 'Bad Request' },
      );
    fixture.detectChanges();
    expect(text('.alert')).toContain('Invalid layout.');
    expect(text('td')).toBe('90.00');
    click('.primary');
    http.expectOne(endpoint).flush({ valuesDb: [] });
    fixture.detectChanges();
    expect(text('.alert')).toContain('Unexpected API response');
    click('.primary');
    const retry = http.expectOne(endpoint);
    expect(retry.request.body.sources[0].id).toBe('front');
    retry.flush(result);
    fixture.detectChanges();
    expect(text('.state')).toContain('Calculated');
  });

  it('unsubscribes when destroyed', () => {
    const pending = connected();
    fixture.destroy();
    expect(pending.cancelled).toBe(true);
  });

  it('automatically calculates the demonstration scene and interpolates the listener', () => {
    http.expectOne('/api/v1/health').flush({ status: 'ok' });
    const initial = http.expectOne(endpoint);
    expect(initial.request.body).toEqual(demo);
    const valuesDb = Array<number>(160 * 96).fill(60);
    for (const i of [63 * 160 + 79, 63 * 160 + 80, 64 * 160 + 79, 64 * 160 + 80]) valuesDb[i] = 80;
    initial.flush({ ...result, columns: 160, rows: 96, valuesDb, minDb: 60, maxDb: 80 });
    fixture.detectChanges();
    expect(text('.listener strong')).toContain('80.00');
    const x = root.querySelector<HTMLInputElement>('.listener input')!;
    expect(x.value).toBe('10');
    x.value = '33';
    x.dispatchEvent(new Event('change'));
    fixture.detectChanges();
    expect(x.value).toBe('20');
    expect(text('.listener strong')).toContain('60.00');
    expect(root.querySelector('details')!.open).toBe(false);
    http.expectNone(endpoint);
  });

  it('keeps colour limits independent of the layout and handles incomplete ranges', () => {
    ready();
    const control = root.querySelector<HTMLInputElement>('.legend input')!;
    for (const value of ['', '95', '-5']) {
      control.value = value;
      control.dispatchEvent(new Event('input'));
      fixture.detectChanges();
      expect(Boolean(root.querySelector('.legend [role=alert]'))).toBe(value !== '-5');
    }
    expect(text('.ticks span')).toBe('-5');
    expect(text('.state')).toContain('Calculated');
    http.expectNone(endpoint);
  });

  it('coalesces edits, cancels pending work and lets manual calculation replace the timer', () => {
    ready();
    vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval'] });
    try {
      edit('level-0', '80');
      vi.advanceTimersByTime(300);
      edit('level-0', '81');
      vi.advanceTimersByTime(349);
      http.expectNone(endpoint);
      expect(text('.listener strong')).toContain('—');
      vi.advanceTimersByTime(1);
      const pending = http.expectOne(endpoint);
      expect(pending.request.body.sources[0].referenceLevelDb).toBe(81);
      edit('columns', '0');
      expect(pending.cancelled).toBe(true);
      vi.advanceTimersByTime(400);
      http.expectNone(endpoint);
      edit('columns', '3');
      click('.primary');
      http.expectOne(endpoint).flush(result);
      vi.advanceTimersByTime(500);
      http.expectNone(endpoint);
    } finally {
      vi.useRealTimers();
    }
  });

  it('synchronizes placement, selection, captured drags, deletion and listener clicks with the editor', () => {
    ready();
    const canvas = root.querySelector('canvas')!;
    // 600 × 200 room, with a 45 px left and 24 px top margin.
    vi.spyOn(canvas, 'getBoundingClientRect').mockReturnValue(new DOMRect(10, 20, 667, 256));
    canvas.setPointerCapture = vi.fn();
    window.dispatchEvent(new Event('resize'));
    fixture.detectChanges();
    const pointer = (type: string, x: number, y: number) => {
      canvas.dispatchEvent(
        new PointerEvent(type, { pointerId: 3, clientX: 55 + x, clientY: 44 + y }),
      );
      fixture.detectChanges();
    };
    const value = (id: string) => root.querySelector<HTMLInputElement>(id)!.value;
    click('.place');
    pointer('pointerdown', 350, 100);
    expect(value('#x-1')).toBe('3.5');
    expect(value('#y-1')).toBe('1');
    expect(root.querySelectorAll('fieldset')[1].classList.contains('selected')).toBe(true);
    edit('x-1', '4');
    pointer('pointerdown', 400, 100);
    expect(canvas.setPointerCapture).toHaveBeenCalledWith(3);
    pointer('pointermove', 670, -80);
    pointer('pointerup', 670, -80);
    expect(value('#x-1')).toBe('6');
    expect(value('#y-1')).toBe('0');
    click('.delete');
    expect(root.querySelectorAll('fieldset')).toHaveLength(1);
    pointer('pointerdown', 200, 150);
    expect(value('.listener input')).toBe('2');
    pointer('pointermove', -10, 300);
    pointer('pointercancel', -10, 300);
    pointer('pointermove', 300, 100);
    expect(value('.listener input')).toBe('0');
    expect(value('.listener label:last-child input')).toBe('2');
  });

  it('keeps the automatic timer quiet in manual mode and cancels coverage on model changes', () => {
    ready();
    const w = TestBed.inject(Workspace);
    vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval'] });
    try {
      w.preference({ auto: false });
      edit('columns', '4');
      vi.advanceTimersByTime(700);
      http.expectNone(endpoint);
      click('.primary');
      const pending = http.expectOne(endpoint);
      w.environment({ mode: 'direct' });
      fixture.detectChanges();
      expect(pending.cancelled).toBe(true);
      vi.advanceTimersByTime(700);
      http.expectNone(endpoint);
      click('.primary');
      const direct = http.expectOne(endpoint);
      expect(direct.request.body.environment.mode).toBe('direct');
      direct.flush({
        ...result,
        columns: 4,
        model: 'direct-v1',
        valuesDb: [...result.valuesDb, 80, 80],
      });
    } finally {
      vi.useRealTimers();
    }
  });
  it('requests paths only for the selected speaker and releases an obsolete trace', () => {
    ready();
    const w = TestBed.inject(Workspace);
    vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval'] });
    try {
      w.select('speaker', 0);
      fixture.detectChanges();
      click('[title^="Select a speaker"]');
      vi.advanceTimersByTime(225);
      const trace = http.expectOne('/api/v1/paths');
      expect(trace.request.body.sourceIndex).toEqual(0);
      w.listen({ x: 1, y: 1 });
      fixture.detectChanges();
      expect(trace.cancelled).toBe(true);
      vi.advanceTimersByTime(225);
      http.expectOne('/api/v1/paths').flush({ direct: true, bounces: [] });
      http.expectNone(endpoint);
    } finally {
      vi.useRealTimers();
    }
  });
});

it('shows the package version and safe authorship links', () => {
  TestBed.configureTestingModule({
    imports: [App],
    providers: [provideHttpClient(), provideHttpClientTesting()],
  });
  const fixture = TestBed.createComponent(App);
  fixture.detectChanges();
  const root: HTMLElement = fixture.nativeElement;
  expect(root.querySelector('footer')?.textContent).toContain('v' + version);
  expect(root.querySelector('footer')?.textContent).toContain('Thiago Oliveira');
  expect(
    Array.from(
      root.querySelectorAll<HTMLAnchorElement>(
        'footer a[target="_blank"][rel~="noopener"][rel~="noreferrer"]',
      ),
      (a) => a.href,
    ),
  ).toEqual(['https://github.com/Thiagof99', 'https://github.com/Thiagof99/SoundField-Lab']);
  TestBed.inject(HttpTestingController).expectOne('/api/v1/health').flush({ status: 'ok' });
  TestBed.inject(HttpTestingController).expectOne('/api/v1/coverage');
});
