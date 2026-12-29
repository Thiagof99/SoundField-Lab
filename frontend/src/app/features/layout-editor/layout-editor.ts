import {
  afterNextRender,
  ChangeDetectionStrategy,
  Component,
  computed,
  ElementRef,
  inject,
  Injector,
  input,
  model,
  viewChild,
  viewChildren,
} from '@angular/core';
import { ReactiveFormsModule } from '@angular/forms';
import { Icon } from '../../shared/icon';
import { LayoutForm, MAX_SOURCES, addSource, sourceIssues } from './layout-form';

@Component({
  selector: 'app-layout-editor',
  templateUrl: './layout-editor.html',
  styleUrl: './layout-editor.scss',
  imports: [ReactiveFormsModule, Icon],
  // The parent can reset this mutable FormGroup without changing its identity.
  changeDetection: ChangeDetectionStrategy.Eager,
})
export class LayoutEditor {
  private readonly injector = inject(Injector);
  private readonly idFields = viewChildren<ElementRef<HTMLInputElement>>('sourceId');
  private readonly addButton = viewChild.required<ElementRef<HTMLButtonElement>>('addButton');
  readonly selected = model<number | null>(null);
  readonly form = input.required<LayoutForm>();
  protected readonly maxSources = MAX_SOURCES;
  protected readonly issues = sourceIssues;
  protected readonly sources = computed(() => this.form().controls.sources);
  protected readonly roomFields = computed(() => {
    const { room, columns, rows } = this.form().controls;
    return [
      { name: 'widthM', label: 'Room width', control: room.controls.widthM, unit: 'm' },
      { name: 'depthM', label: 'Room depth', control: room.controls.depthM, unit: 'm' },
      { name: 'columns', label: 'Grid columns', control: columns, unit: '' },
      { name: 'rows', label: 'Grid rows', control: rows, unit: '' },
    ];
  });

  protected add() {
    const index = addSource(this.form(), 0, 0);
    if (index === null) return;
    this.selected.set(index);
    this.focusSource(index);
  }

  protected remove(index: number) {
    this.sources().removeAt(index);
    const next = Math.min(index, this.sources().length - 1);
    this.selected.set(next >= 0 ? next : null);
    this.focusSource(next);
  }

  // Wait for @for to reconcile its inputs before moving keyboard focus.
  private focusSource(index: number) {
    afterNextRender(
      () => {
        const field = this.idFields()[index];
        if (field) field.nativeElement.focus();
        else this.addButton().nativeElement.focus();
      },
      { injector: this.injector },
    );
  }
}
