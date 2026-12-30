import { Component, input } from '@angular/core';

const paths = {
  repository:
    'M6 8v8m0-8a3 3 0 1 0 0-6 3 3 0 0 0 0 6m0 8a3 3 0 1 0 0 6 3 3 0 0 0 0-6m12-8a3 3 0 1 0 0-6 3 3 0 0 0 0 6m0 0c0 7-12 2-12 8',
  target: 'M2 12h6m8 0h6M12 2v6m0 8v6M20 12a8 8 0 1 1-16 0 8 8 0 1 1 16 0',
  room: 'M3 7l9-5 9 5v10l-9 5-9-5z M3 7l9 5 9-5 M12 12v10',
  speaker:
    'M7 2h10q3 0 3 3v14q0 3-3 3H7q-3 0-3-3V5q0-3 3-3Z M16 14a4 4 0 1 1-8 0 4 4 0 1 1 8 0 M13 6a1 1 0 1 1-2 0 1 1 0 1 1 2 0',
  wave: 'M2 12h3l3-8 4 16 4-13 2 5h4',
  plus: 'M5 12h14M12 5v14',
  remove: 'M3 6h18M9 6V3h6v3M6 6l1 15h10l1-15M10 10v7m4-7v7',
  reset: 'M3 5v5h5M3.5 10a8.6 8.6 0 1 1 1 7',
  refresh: 'M21 4v6h-6M3 20v-6h6M4 9a8.5 8.5 0 0 1 16-1l1 2M3 14l1 2a8.5 8.5 0 0 0 16-1',
  play: 'M6 4.6a1 1 0 0 1 1.5-.9l12.2 7.4a1 1 0 0 1 0 1.8L7.5 20.3a1 1 0 0 1-1.5-.9Z',
  info: 'M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0 M12 11v5M12 7.6v.3',
  grid: 'M3 3h18v18H3z M3 9h18M3 15h18M9 3v18M15 3v18',
  help: 'M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0 M9 9a3 3 0 1 1 4 2.83q-1 .3-1 1.7 M12 16.8v.2',
  close: 'M6 6l12 12M18 6 6 18',
  down: 'M12 4v16m-7-7 7 7 7-7',
  up: 'M12 20V4m-7 7 7-7 7 7',
  check: 'M4 12l5 5L20 6',
  left: 'M15 5l-7 7 7 7',
  right: 'M9 5l7 7-7 7',
  layers: 'M2 7l10-5 10 5-10 5zM2 12l10 5 10-5M2 17l10 5 10-5',
};

@Component({
  selector: 'app-icon',
  host: { 'aria-hidden': 'true' },
  template: `<svg
    viewBox="0 0 24 24"
    width="100%"
    height="100%"
    stroke="currentColor"
    [attr.fill]="name() === 'play' ? 'currentColor' : 'none'"
    stroke-width="1.8"
    stroke-linecap="round"
    stroke-linejoin="round"
  >
    <path [attr.d]="paths[name()]" />
  </svg>`,
})
export class Icon {
  readonly name = input.required<keyof typeof paths>();
  protected readonly paths = paths;
}
