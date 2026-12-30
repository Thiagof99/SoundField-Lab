import { createLayout, example, MAX_SOURCES, requestFrom, sourceGroup } from './layout-form';

describe('Layout validation', () => {
  it('maps the reference layout with fractional positions intact', () => {
    expect(requestFrom(createLayout())).toEqual(example);
  });

  it.each([0, -1, 1000.1, null, Infinity, NaN])('rejects room dimension %s', (value) => {
    const form = createLayout();
    form.controls.sources.clear();
    for (const dimension of Object.values(form.controls.room.controls)) {
      dimension.setValue(value);
      expect(requestFrom(form)).toBeNull();
      dimension.setValue(1000);
      expect(form.valid).toBe(true);
    }
  });

  it.each([0, -5, 257, 2.5, null, Infinity, NaN])(
    'rejects grid count %s on either axis',
    (value) => {
      const form = createLayout();
      for (const control of [form.controls.columns, form.controls.rows]) {
        control.setValue(value);
        expect(requestFrom(form)).toBeNull();
        control.setValue(256);
        expect(form.valid).toBe(true);
      }
    },
  );

  it('accepts boundary coordinates and revalidates when only the room changes', () => {
    const form = createLayout();
    const source = form.controls.sources.at(0);
    source.patchValue({ xM: 6, yM: 2, referenceLevelDb: 120 });
    expect(form.valid).toBe(true);
    form.controls.room.patchValue({ widthM: 5.999 });
    expect(form.valid).toBe(false);
    source.patchValue({ xM: 0, referenceLevelDb: 0 });
    expect(form.valid).toBe(true);
    form.controls.room.patchValue({ depthM: 1.9 });
    expect(requestFrom(form)).toBeNull();
    source.patchValue({ yM: 0 });
    expect(form.valid).toBe(true);
  });

  it('rejects missing and invalid source values', () => {
    const form = createLayout();
    const controls = form.controls.sources.at(0).controls;
    controls.id.setValue('');
    expect(form.invalid).toBe(true);
    controls.id.setValue('a');
    for (const control of [controls.xM, controls.yM, controls.referenceLevelDb]) {
      for (const value of [null, -1, NaN, Infinity, 121]) {
        control.setValue(value);
        expect(requestFrom(form)).toBeNull();
      }
      control.setValue(0);
      expect(form.valid).toBe(true);
    }
  });

  it('allows zero through 32 sources and rejects duplicate IDs', () => {
    const form = createLayout();
    const sources = form.controls.sources;
    sources.clear();
    expect(requestFrom(form)?.sources).toEqual([]);
    for (let i = 0; i < MAX_SOURCES; i++) {
      sources.push(sourceGroup({ ...example.sources[0], id: String(i) }));
      expect(form.valid).toBe(true);
    }
    sources.push(sourceGroup({ ...example.sources[0], id: 'extra' }));
    expect(form.invalid).toBe(true);
    sources.removeAt(32);
    sources.at(31).controls.id.setValue('0');
    expect(form.invalid).toBe(true);
    sources.removeAt(0);
    expect(form.valid).toBe(true);
  });
});

it('matches the version 1 project identifier limit', () => {
  const form = createLayout();
  const id = form.controls.sources.at(0).controls.id;
  id.setValue('a'.repeat(256));
  expect(form.valid).toBe(true);
  id.setValue('a'.repeat(257));
  expect(requestFrom(form)).toBeNull();
});
