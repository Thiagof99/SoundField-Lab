// Same-origin production entry point. Only files in the Angular build are public.
import { spawn } from 'node:child_process';
import { readFileSync, readdirSync } from 'node:fs';
import { createServer } from 'node:http';
import { join } from 'node:path';

const port = Number(process.env.PORT ?? 10000);
if (!Number.isInteger(port) || port < 1 || port > 65535) throw Error('Invalid PORT');
const internal = port === 8080 ? 8081 : 8080;
const origin = 'http://127.0.0.1:' + internal;
const root = join(process.cwd(), 'public');
const mime = {
  html: 'text/html; charset=utf-8', js: 'text/javascript; charset=utf-8',
  mjs: 'text/javascript; charset=utf-8', css: 'text/css; charset=utf-8',
  json: 'application/json', svg: 'image/svg+xml', ico: 'image/x-icon',
  webp: 'image/webp', png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg',
  avif: 'image/avif', woff2: 'font/woff2', woff: 'font/woff', ttf: 'font/ttf',
  webmanifest: 'application/manifest+json', wasm: 'application/wasm'
};
const assets = new Map();
for (const entry of readdirSync(root, { recursive: true, withFileTypes: true })) {
  if (!entry.isFile()) continue;
  const path = join(entry.parentPath, entry.name);
  const name = path.slice(root.length);
  const ext = entry.name.split('.').pop();
  if (!Object.hasOwn(mime, ext) || name.includes('/.')) continue;
  assets.set(name, { type: mime[ext], data: readFileSync(path) });
}
if (!assets.has('/index.html')) throw Error('Angular index.html missing');

function problem(res, status, message) {
  if (res.destroyed || res.headersSent) return;
  res.writeHead(status, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' });
  res.end(JSON.stringify({ error: { code: 'GATEWAY_' + status, message } }));
}

// A shared ceiling protects the small instance without trusting forwarded IPs.
// Reserve independent capacity for platform health checks.
let active = 0;
let tokens = 16;
let previous = performance.now();
async function proxy(req, res, path) {
  const health = path === '/api/v1/health';
  if (health ? !['GET', 'HEAD'].includes(req.method) : req.method !== 'POST')
    return problem(res, 405, 'Method not allowed.');
  const headers = {};
  const limit = 65536;
  let body;
  if (!health) {
    const type = req.headers['content-type']?.split(';')[0].trim().toLowerCase();
    if (type !== 'application/json') return problem(res, 415, 'Send application/json.');
    if (Number(req.headers['content-length']) > limit) return problem(res, 413, 'Request too large.');
    const now = performance.now();
    tokens = Math.min(16, tokens + (now - previous) / 125);
    previous = now;
    if (active >= 3 || tokens < 1) {
      res.setHeader('Retry-After', '1');
      return problem(res, 429, 'Busy. Retry in a moment.');
    }
    tokens--;
    active++;
  }

  const controller = new AbortController();
  const abort = () => controller.abort();
  res.once('close', abort);
  try {
    if (!health) {
      const chunks = [];
      let total = 0;
      for await (const part of req) {
        total += part.length;
        if (total > limit) return problem(res, 413, 'Request too large.');
        chunks.push(part);
      }
      body = Buffer.concat(chunks);
      headers['Content-Type'] = 'application/json';
    }
    const upstream = await fetch(origin + path, {
      method: health ? 'GET' : 'POST', body, headers, redirect: 'error',
      signal: AbortSignal.any([controller.signal, AbortSignal.timeout(15000)])
    });
    const data = Buffer.from(await upstream.arrayBuffer());
    res.writeHead(upstream.status, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' });
    res.end(data);
  } catch {
    problem(res, 502, 'Calculation service unavailable.');
  } finally {
    res.off('close', abort);
    if (!health) active--;
  }
}

const server = createServer({ requestTimeout: 20000, headersTimeout: 10000 }, (req, res) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'no-referrer');
  res.setHeader('X-Frame-Options', 'DENY');
  const path = req.url.split('?')[0];
  if (path.startsWith('/api/')) {
    if (!['/api/v1/health', '/api/v1/paths', '/api/v1/coverage'].includes(path)) return problem(res, 404, 'Unknown route.');
    return void proxy(req, res, path);
  }
  if (!['GET', 'HEAD'].includes(req.method)) return problem(res, 405, 'Method not allowed.');
  const asset = assets.get(path === '/' ? '/index.html' : path);
  if (!asset) return problem(res, 404, 'Not found.');
  res.writeHead(200, { 'Content-Type': asset.type, 'Content-Length': asset.data.length,
    'Cache-Control': /-[A-Z0-9]{8}\.(js|css)$/.test(path) ? 'public, max-age=31536000, immutable' : 'no-cache' });
  res.end(asset.data);
});
server.maxConnections = 96;
server.setTimeout(25000);
const backend = spawn('./soundfield_server', ['--port', String(internal)], { stdio: 'inherit' });
let stopping = false;
function stop(code) {
  if (stopping) return;
  stopping = true;
  process.exitCode = code;
  // Keep loopback alive until accepted requests finish. Bound drain time
  // even for clients still uploading when the platform sends SIGTERM.
  server.close(() => backend.kill('SIGTERM'));
  setTimeout(() => {
    server.closeAllConnections();
    backend.kill('SIGTERM');
  }, 3500).unref();
  setTimeout(() => process.exit(code), 4000).unref();
}
process.once('SIGTERM', () => stop(0));
process.once('SIGINT', () => stop(0));
backend.once('error', e => { console.error(e.message); stop(1); });
backend.once('exit', () => stop(1));
server.once('error', e => { console.error(e.message); stop(1); });
for (let i = 0; i < 80 && !stopping; i++) {
  try {
    const r = await fetch(origin + '/api/v1/health', { signal: AbortSignal.timeout(500) });
    if (r.ok && (await r.json()).status === 'ok') {
      server.listen(port, process.argv.includes('--local') ? '127.0.0.1' : '0.0.0.0', () => console.log('SoundField Lab listening on', port));
      break;
    }
  } catch { /* Cold start. */ }
  await new Promise(resolve => setTimeout(resolve, 125));
  if (i === 79) stop(1);
}
