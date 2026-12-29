import { DecimalPipe } from '@angular/common';
import { Component, computed, input, linkedSignal } from '@angular/core';
import { CoverageResponse } from '../../core/api/contracts';
import { Icon } from '../../shared/icon';

const PAGE_ROWS = 6;
const PAGE_COLUMNS = 4;

function visibleIndices(start: number, limit: number, total: number) {
  return Array.from({ length: Math.min(limit, total - start) }, (_, i) => start + i);
}

@Component({
  selector: 'app-coverage-results',
  imports: [DecimalPipe, Icon],
  templateUrl: './coverage-results.html',
  styleUrl: './coverage-results.scss',
})
export class CoverageResults {
  readonly stale = input(false);
  readonly coverage = input.required<CoverageResponse>();
  readonly sourceCount = input.required<number>();
  // Each newly calculated grid starts at its top-left cell.
  protected readonly rowStart = linkedSignal({ source: this.coverage, computation: () => 0 });
  protected readonly colStart = linkedSignal({ source: this.coverage, computation: () => 0 });
  protected readonly columns = computed(() =>
    visibleIndices(this.colStart(), PAGE_COLUMNS, this.coverage().columns),
  );
  protected readonly rows = computed(() =>
    visibleIndices(this.rowStart(), PAGE_ROWS, this.coverage().rows),
  );
  protected readonly rowStep = PAGE_ROWS;
  protected readonly colStep = PAGE_COLUMNS;
}
