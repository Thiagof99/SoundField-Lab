import assert from 'node:assert/strict';
import { setTimeout as sleep } from 'node:timers/promises';

const base = new URL(process.argv[2] || 'http://127.0.0.1:10000');
const url = path => new URL(path, base);
const request = (path, options) => fetch(url(path), { signal: AbortSignal.timeout(10000), ...options });
let ready = false;
for (let i = 0; i < 45 && !ready; ++i) {
  try {
    const response = await request('/api/v1/health');
    ready = response.ok && (await response.json()).status === 'ok';
  } catch { /* Service may be starting. */ }
  if (!ready) await sleep(1500);
}
assert.ok(ready, 'Health check did not pass');
const page = await request('/');
assert.equal(page.status, 200);
const html = await page.text();
assert.match(html, /<app-root[ >]/);
const main = html.match(/src="([^"]*main[^"]*\.js)"/)?.[1];
assert.ok(main && url(main).origin === base.origin, 'Missing same-origin Angular bundle');
const bundle = await request(main);
assert.equal(bundle.status, 200);
assert.match(bundle.headers.get('content-type'), /javascript/);
assert.ok((await bundle.arrayBuffer()).byteLength > 0);
const post = (body, type='application/json') => request('/api/v1/coverage', {
  method:'POST', headers:{'Content-Type':type}, body
});
const reference = {
  room:{widthM:6, depthM:2}, columns:3, rows:2,
  sources:[{id:'main', xM:1, yM:0.5, referenceLevelDb:90}]
};
const response = await post(JSON.stringify(reference));
assert.equal(response.status, 200);
const field = await response.json();
assert.deepEqual(field.valuesDb.map(x => x.toFixed(2)), ['90.00','83.98','77.96','90.00','83.01','77.70']);
assert.equal(field.minDb.toFixed(2),'77.70');
assert.equal(field.maxDb.toFixed(2),'90.00');
const scene = {
  ...reference,
  environment: { mode:'reflections', polygon:[], boundaryLoss:5, surfaces:[] },
  listener:{x:1.5, y:1}, sourceIndex:0
};
const reflection = await post(JSON.stringify(scene));
assert.equal(reflection.status, 200);
assert.equal((await reflection.json()).model, 'reflections-v1');
const trace = await request('/api/v1/paths', {
  method:'POST', headers:{'Content-Type':'application/json'}, body:JSON.stringify(scene)
});
assert.equal(trace.status, 200);
const rays = await trace.json();
assert.equal(rays.direct, true);
assert.ok(rays.bounces.length > 0);
assert.equal((await post('{')).status, 400);
assert.equal((await post('{}','text/plain')).status, 415);
assert.equal((await post(' '.repeat(65537))).status, 413);
assert.equal((await request('/.env')).status, 404);
assert.equal((await request('/server.mjs')).status, 404);
assert.equal((await request('/api/unknown')).status, 404);
console.log('OK • health, Angular, reflections, paths, six reference cells, range 77.70–90.00 dB, error cases and public file boundary');
