import { distance } from '../../project/geometry';
import { Component, inject } from '@angular/core';
import { ReactiveFormsModule } from '@angular/forms';
import { DecimalPipe } from '@angular/common';
import { Tools } from './tools';
import { materials } from '../../project/project';
@Component({
  selector: 'app-properties',
  imports: [ReactiveFormsModule, DecimalPipe],
  templateUrl: './properties.html',
  styleUrl: './properties.scss',
})
export class Properties {
  setMode(mode: string) {
    if (mode === 'free' || mode === 'direct' || mode === 'reflections')
      this.w.environment({ mode });
  }
  readonly length = distance;
  editEnd(end: 'a' | 'b', axis: 'x' | 'y', field: HTMLInputElement) {
    const obj = this.t.active()!;
    this.t.patch({ [end]: { ...obj[end], [axis]: field.valueAsNumber } });
    field.value = String(this.t.active()![end][axis]);
  }
  imageField(key: 'x' | 'y' | 'rotation' | 'width' | 'opacity', n: HTMLInputElement) {
    const bg = this.w.background()!;
    this.w.image({
      ...bg,
      [key]: this.number(
        n,
        key === 'opacity' ? 0 : key === 'width' ? 0.001 : -10000,
        key === 'opacity' ? 1 : 10000,
        bg[key],
      ),
    });
  }
  readonly t = inject(Tools);
  readonly w = this.t.w;
  readonly names = Object.keys(materials);
  readonly presets = [
    ['Omnidirectional', 360],
    ['Wide', 120],
    ['Medium', 75],
    ['Narrow', 40],
  ] as const;
  readonly axes = ['x', 'y'] as const;
  readonly ends = ['a', 'b'] as const;
  readonly imageFields = ['x', 'y', 'width', 'rotation', 'opacity'] as const;
  number(field: HTMLInputElement, min: number, max: number, old: number) {
    const v = field.valueAsNumber;
    const n = Number.isFinite(v) && v >= min && v <= max ? v : old;
    field.value = String(n);
    return n;
  }
}
