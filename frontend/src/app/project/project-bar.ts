import { Component, HostListener, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { debounceTime } from 'rxjs';
import { Workspace } from './workspace';
import { fileLimit, parseProject, scene, scenes, Project } from './project';
import { ProjectStorage } from './storage';

@Component({
  selector: 'app-project-bar',
  templateUrl: './project-bar.html',
  styleUrl: './project-bar.scss',
})
export class ProjectBar {
  readonly w = inject(Workspace);
  private readonly storage = inject(ProjectStorage);
  readonly examples = scenes.slice(0, 5);
  readonly descriptions = [
    'Compare two omnidirectional speakers.',
    'Check six samples in a 6 × 2 m room.',
    'Rotate a narrow beam with the gold handle.',
    'Explore a concave outline, wall and obstacle.',
    'Select the speaker and turn on Paths.',
  ];
  private readId = 0;
  readonly keys = signal<string[]>([]);
  readonly status = signal('');
  constructor() {
    if (typeof indexedDB !== 'undefined') void this.refresh();
    this.w.edits.pipe(debounceTime(1400), takeUntilDestroyed()).subscribe(() => {
      if (this.w.dirty() && this.w.form.valid && !this.w.problem()) void this.save(true);
    });
  }
  @HostListener('window:keydown', ['$event'])
  shortcut(e: KeyboardEvent) {
    if (
      !(e.ctrlKey || e.metaKey) ||
      e.altKey ||
      (e.target as HTMLElement)?.closest?.('input,textarea,select,[contenteditable]')
    )
      return;
    const k = e.key.toLowerCase();
    if (k === 'y' || k === 'z') {
      e.preventDefault();
      this.w.travel(k === 'y' || e.shiftKey);
    }
  }
  @HostListener('window:beforeunload', ['$event'])
  guard(e: BeforeUnloadEvent) {
    if (this.w.dirty()) e.preventDefault();
  }
  async refresh() {
    const session = this.w.session();
    try {
      this.keys.set(await this.storage.list());
    } catch {
      if (session !== this.w.session()) return;
      this.status.set('Local storage unavailable. Use JSON export.');
    }
  }
  private switch(p: Project, dirty = false) {
    ++this.readId;
    if (this.w.dirty() && !confirm('Replace unsaved edits?')) return;
    this.w.load(p);
    this.w.dirty.set(dirty);
    this.status.set('');
  }
  example(i: number) {
    this.switch(scene(i));
  }
  async open(key: string) {
    const id = ++this.readId,
      session = this.w.session();
    try {
      const p = await this.storage.get(key);
      if (id === this.readId && session === this.w.session()) this.switch(p, key === '@draft');
    } catch {
      if (id !== this.readId || session !== this.w.session()) return;
      this.status.set('Cannot read project. Check the saved file or browser storage.');
    }
  }
  private checked() {
    const p = this.w.snapshot();
    if (!p || this.w.problem()) throw Error('Fix layout before saving.');
    return parseProject(JSON.stringify(p));
  }
  async save(draft = false, copy = false) {
    const session = this.w.session();
    try {
      const p = this.checked(),
        revision = this.w.editId();
      if (copy) {
        const name = prompt('Name of copy', p.name + ' copy')?.trim();
        if (!name || name === p.name) return;
        p.name = name;
      }
      if (
        !draft &&
        this.keys().includes('project:' + p.name) &&
        !confirm('Overwrite saved project “' + p.name + '”?')
      )
        return;
      await this.storage.save(p, draft);
      // The library is shared, but save feedback belongs to the originating project.
      if (session !== this.w.session()) {
        await this.refresh();
        return;
      }
      if (!draft && revision === this.w.editId()) {
        if (copy) this.w.rename(p.name);
        this.w.dirty.set(false);
      }
      if (draft || revision === this.w.editId() || !this.w.dirty())
        this.status.set(draft ? 'Draft saved locally' : 'Saved locally');
      else this.status.set('Earlier version saved. New changes are unsaved.');
      await this.refresh();
    } catch {
      if (session !== this.w.session()) return;
      this.status.set('Save failed. Check settings, project size and local storage quota.');
    }
  }
  async rename(key: string) {
    const name = prompt('Rename saved project', key.slice(8))?.trim();
    if (!name || name === key.slice(8)) return;
    try {
      await this.storage.rename(key, name);
      if (this.w.name() === key.slice(8)) this.w.rename(name);
      await this.refresh();
    } catch {
      this.status.set('Rename failed. Choose a unique name of up to 80 characters.');
    }
  }
  async remove(key: string) {
    if (!key || !confirm('Delete this saved project?')) return;
    try {
      await this.storage.delete(key);
      await this.refresh();
    } catch {
      this.status.set('Delete failed.');
    }
  }
  async upload(file: File | undefined) {
    if (!file) return;
    const id = ++this.readId,
      session = this.w.session();
    if (file.size > fileLimit) {
      this.status.set('Project exceeds 5 MiB.');
      return;
    }
    try {
      const text = await file.text();
      if (id === this.readId && session === this.w.session()) this.switch(parseProject(text), true);
    } catch (e) {
      if (id !== this.readId || session !== this.w.session()) return;
      this.status.set(e instanceof Error ? e.message : 'Invalid file');
    }
  }
  download() {
    try {
      const p = this.checked(),
        a = document.createElement('a');
      a.download = p.name + '.json';
      a.href = URL.createObjectURL(new Blob([JSON.stringify(p)], { type: 'application/json' }));
      a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 1000);
    } catch {
      this.status.set('Fix project data before exporting.');
    }
  }
}
