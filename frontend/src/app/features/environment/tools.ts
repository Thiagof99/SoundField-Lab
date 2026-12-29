import { computed, inject, Injectable, signal } from '@angular/core';
import { Workspace } from '../../project/workspace';
import {
  boundary,
  distance,
  edges,
  inside,
  metrics,
  mid,
  occupied,
  Surface,
  azimuth,
} from '../../project/geometry';
import { environmentIssue, surface, materials } from '../../project/project';
import { calibrated, importImage } from '../../project/image';
import { Point, clamp } from '../floor-plan/geometry';
import { addSource } from '../layout-editor/layout-form';
export const tools = [
  'Select',
  'Pan',
  'Speaker',
  'Listener',
  'Room',
  'Wall',
  'Box',
  'Column',
  'Measure',
  'Calibrate',
  'Image',
] as const;
export type Tool = (typeof tools)[number];
export type Handle = 'a' | 'b' | 'body' | 'vertex' | 'angle' | 'image';
export function projectSegment(p: Point, a: Point, b: Point) {
  const dx = b.x - a.x,
    dy = b.y - a.y;
  const t = clamp(((p.x - a.x) * dx + (p.y - a.y) * dy) / (dx * dx + dy * dy || 1), 1);
  return { x: a.x + t * dx, y: a.y + t * dy };
}
@Injectable({ providedIn: 'root' })
export class Tools {
  readonly w = inject(Workspace);
  readonly tool = signal<Tool>('Select');
  readonly draft = signal<Point[]>([]);
  readonly vertices = computed(() => this.w.env().polygon);
  readonly objects = computed(() => this.w.env().surfaces);
  readonly room = computed(() => {
    const r = this.w.layout().room;
    return { widthM: r.widthM ?? 0, depthM: r.depthM ?? 0 };
  });
  readonly outline = computed(() => boundary(this.room(), this.vertices()));
  readonly stats = computed(() => metrics(this.outline()));
  readonly sides = computed(() => edges(this.outline()));
  readonly active = computed(() => this.objects()[this.w.object() ?? -1]);
  readonly vertex = computed(() => this.vertices()[this.w.vertex() ?? -1]);
  readonly speaker = computed(() => {
    this.w.revision();
    const i = this.w.selected();
    return i === null ? undefined : this.w.form.controls.sources.at(i);
  });
  readonly metres = signal(1);
  readonly measurement = computed(() =>
    this.draft().length === 2 ? distance(this.draft()[0], this.draft()[1]) : 0,
  );
  private origin?: { point: Point; handle: Handle; object?: Surface; image?: Point };
  private importing = false;
  choose(tool: Tool = 'Select') {
    this.draft.set([]);
    this.tool.set(tool);
    this.w.message.set('');
    if (tool !== 'Select') this.w.select('none');
  }
  snap(p: Point) {
    const step = this.w.prefs().snap;
    if (!step) return p;
    const align = (n: number, max: number) =>
      clamp(Number((Math.round(n / step) * step).toFixed(6)), max);
    return { x: align(p.x, this.room().widthM), y: align(p.y, this.room().depthM) };
  }
  private geometry(polygon: Point[], surfaces: Surface[]) {
    const e = { ...this.w.env(), polygon, surfaces };
    const message = environmentIssue(this.room(), e);
    this.w.message.set(message);
    if (message) return false;
    this.w.environment(e);
    return true;
  }
  rectangle() {
    this.geometry([], this.objects());
    this.choose();
    this.w.select('none');
  }
  close() {
    if (this.draft().length < 3) {
      this.w.message.set('Add at least three vertices.');
      return;
    }
    if (this.geometry(this.draft(), this.objects())) this.choose();
  }
  setVertex(i: number, p: Point) {
    const v = this.vertices().slice();
    v[i] = p;
    this.geometry(v, this.objects());
  }
  insert(i: number, p = mid(this.sides()[i].a, this.sides()[i].b)) {
    const v = this.outline().slice();
    v.splice(i + 1, 0, p);
    if (this.geometry(v, this.objects())) this.w.select('vertex', i + 1);
  }
  delete() {
    const i = this.w.vertex(),
      j = this.w.object();
    if (i !== null)
      this.geometry(
        this.vertices().filter((_, n) => n !== i),
        this.objects(),
      );
    if (j !== null)
      this.geometry(
        this.vertices(),
        this.objects().filter((_, n) => n !== j),
      );
    this.w.select('none');
  }
  patch(patch: Partial<Surface>) {
    const current = this.active();
    if (!current) return;
    const list = this.objects().slice();
    list[this.w.object()!] = { ...current, ...patch };
    this.geometry(this.vertices(), list);
  }
  material(name: string) {
    const [loss, reflection] = materials[name];
    this.patch({ material: name, loss, reflection });
  }
  preset(beam: number) {
    this.w.begin();
    this.speaker()?.patchValue({ beam, offAxis: 24 });
    if (beam < 360 && this.w.env().mode === 'free') this.w.environment({ mode: 'direct' });
    this.w.end();
  }
  allowed(p: Point) {
    return inside(this.outline(), p) && !this.objects().some((s) => occupied(s, p));
  }
  point(p: Point, radius: number) {
    const tool = this.tool();
    if (tool === 'Speaker') {
      if (!this.allowed(p)) {
        this.w.message.set('Place the speaker on open floor.');
        return;
      }
      const i = addSource(this.w.form, p.x, p.y);
      this.choose();
      this.w.select('speaker', i);
      if (i === null) this.w.message.set('Maximum 32 speakers.');
      return;
    }
    if (tool === 'Listener') {
      this.w.listen(p);
      return;
    }
    if (tool === 'Room' || tool === 'Wall' || tool === 'Box' || tool === 'Column') p = this.snap(p);
    const draft = this.draft(),
      first = draft[0];
    if (tool === 'Room') {
      if (draft.length >= 3 && distance(p, first) < radius) {
        this.close();
        return;
      }
      if (draft.length >= 32) {
        this.w.message.set('Maximum 32 vertices.');
        return;
      }
      if (first && distance(draft[draft.length - 1], p) < 0.001) {
        this.w.message.set('Choose a different vertex.');
        return;
      }
      this.draft.set([...draft, p]);
      return;
    }
    if (!first || draft.length === 2) {
      this.draft.set([p]);
      return;
    }
    if (tool === 'Calibrate' || tool === 'Measure') {
      this.draft.set([first, p]);
      return;
    }
    const kind = tool === 'Wall' ? 'wall' : tool === 'Column' ? 'column' : 'box';
    const objects = [...this.objects(), surface(kind, first, p)];
    if (this.geometry(this.vertices(), objects)) {
      if (this.w.env().mode === 'free') this.w.environment({ mode: 'direct' });
      this.choose();
      this.w.select('object', objects.length - 1);
    }
  }
  begin(p: Point, handle: Handle) {
    const bg = this.w.background();
    this.origin = {
      point: p,
      handle,
      object: this.active(),
      image: bg ? { x: bg.x, y: bg.y } : undefined,
    };
  }
  hit(p: Point, r: number): Handle | null {
    const vertex = this.vertices().findIndex((v) => distance(p, v) < r);
    if (vertex >= 0) {
      this.w.select('vertex', vertex);
      return 'vertex';
    }
    for (let i = this.objects().length - 1; i >= 0; i--) {
      const s = this.objects()[i];
      const h =
        distance(s.a, p) < r
          ? 'a'
          : distance(s.b, p) < r
            ? 'b'
            : occupied(s, p) || (s.kind === 'wall' && distance(p, projectSegment(p, s.a, s.b)) < r)
              ? 'body'
              : null;
      if (h) {
        this.w.select('object', i);
        return h;
      }
    }
    return null;
  }
  drag(p: Point) {
    if (!this.origin) return;
    const { point, handle, object: s, image } = this.origin;
    const translate = (a: Point) => ({ x: a.x + p.x - point.x, y: a.y + p.y - point.y });
    if (handle === 'image' && image) {
      const bg = this.w.background();
      if (bg && !bg.locked) this.w.image({ ...bg, ...translate(image) });
    }
    if (handle === 'vertex') this.setVertex(this.w.vertex()!, this.snap(p));
    if (handle === 'angle') {
      const speaker = this.speaker(),
        v = speaker?.getRawValue();
      if (speaker && v && v.xM !== null && v.yM !== null)
        speaker.controls.azimuth.setValue(Math.round(azimuth({ x: v.xM, y: v.yM }, p)));
    }
    if (s && handle === 'body') this.patch({ a: translate(s.a), b: translate(s.b) });
    if (s && (handle === 'a' || handle === 'b')) this.patch({ [handle]: this.snap(p) });
  }
  async import(file?: File) {
    if (!file || this.importing) return;
    this.importing = true;
    const session = this.w.session();
    try {
      const bg = await importImage(file, this.room().widthM);
      if (this.w.session() === session) {
        this.w.image(bg);
        this.w.preference({ heat: false });
        this.choose('Calibrate');
      }
    } catch {
      this.w.message.set('Cannot open image. Use PNG/JPEG up to 5 MiB and 8 megapixels.');
    } finally {
      this.importing = false;
    }
  }
  calibrate() {
    const bg = this.w.background();
    if (!bg || bg.locked) return;
    try {
      this.w.image(calibrated(bg, this.draft()[0], this.draft()[1], this.metres()));
      this.choose();
    } catch {
      this.w.message.set('Choose two distinct points and enter a valid distance.');
    }
  }
}
