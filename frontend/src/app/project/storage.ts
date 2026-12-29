import { Injectable } from '@angular/core';
import { Project, parseProject } from './project';

const autosave = '@draft';
@Injectable({ providedIn: 'root' })
export class ProjectStorage {
  private async transaction<T>(
    mode: IDBTransactionMode,
    action: (store: IDBObjectStore) => IDBRequest<T>,
  ) {
    const db = await new Promise<IDBDatabase>((resolve, reject) => {
      const open = indexedDB.open('soundfield-lab', 1);
      open.onupgradeneeded = () => open.result.createObjectStore('projects');
      open.onerror = () => reject(open.error);
      open.onsuccess = () => resolve(open.result);
    });
    try {
      return await new Promise<T>((resolve, reject) => {
        const tx = db.transaction('projects', mode);
        const request = action(tx.objectStore('projects'));
        tx.oncomplete = () => resolve(request.result);
        tx.onabort = () => reject(tx.error);
      });
    } finally {
      db.close();
    }
  }
  async list() {
    return (await this.transaction('readonly', (s) => s.getAllKeys())).map(String);
  }
  async get(key = autosave) {
    const text = await this.transaction('readonly', (s) => s.get(key));
    return parseProject(text);
  }
  async save(p: Project, draft = false) {
    const text = JSON.stringify(p);
    parseProject(text);
    await this.transaction('readwrite', (s) => s.put(text, draft ? autosave : 'project:' + p.name));
  }
  async rename(key: string, name: string) {
    const project = await this.get(key);
    const text = JSON.stringify({ ...project, name });
    parseProject(text);
    await this.transaction('readwrite', (store) => {
      store.add(text, 'project:' + name);
      return store.delete(key);
    });
  }
  async delete(key: string) {
    await this.transaction('readwrite', (s) => s.delete(key));
  }
}
