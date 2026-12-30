// Local process integration only. Never direct this check at a remote service.
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { once } from "node:events";
import { request } from "node:http";
import { resolve } from "node:path";
import { setTimeout as sleep } from "node:timers/promises";

const port = 12000;
const base = "http://127.0.0.1:" + port;
const gateway = spawn(
  process.execPath,
  [resolve("deploy/server.mjs"), "--local"],
  {
    cwd: process.argv[2],
    env: { ...process.env, PORT: String(port) },
    stdio: ["ignore", "pipe", "inherit"],
  },
);
const exit = once(gateway, "exit");
const field = JSON.stringify({
  room: { widthM: 6, depthM: 2 },
  columns: 3,
  rows: 2,
  sources: [],
});

async function holdRequest() {
  const req = request(base + "/api/v1/coverage", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "Content-Length": Buffer.byteLength(field),
      Expect: "100-continue",
      Connection: "close",
    },
  });
  const ready = once(req, "continue");
  req.write(field.slice(0, 1));
  await ready;
  return req;
}

try {
  await Promise.race([
    new Promise((resolve) => {
      let output = "";
      gateway.stdout.on("data", (chunk) => {
        output += chunk;
        if (output.includes("SoundField Lab listening on")) resolve();
      });
    }),
    exit.then(() => {
      throw Error("Gateway stopped before startup");
    }),
    sleep(15000, undefined, { ref: false }).then(() => {
      throw Error("Startup timed out");
    }),
  ]);
  const pending = [];
  for (let i = 0; i < 3; i++) pending.push(await holdRequest());
  const busy = await fetch(base + "/api/v1/coverage", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: field,
  });
  assert.equal(busy.status, 429);
  assert.equal(busy.headers.get("retry-after"), "1");
  assert.equal((await busy.json()).error.code, "GATEWAY_429");
  const health = await fetch(base + "/api/v1/health");
  assert.equal((await health.json()).status, "ok");
  gateway.kill("SIGTERM");
  await sleep(100);
  for (const req of pending) {
    const response = once(req, "response");
    req.end(field.slice(1));
    const [res] = await response;
    assert.equal(res.statusCode, 200);
    let text = "";
    for await (const part of res) text += part;
    assert.deepEqual(JSON.parse(text).valuesDb, Array(6).fill(null));
  }
  assert.deepEqual(await exit, [0, null]);
  console.log(
    "OK · three admitted, fourth busy, health available, outstanding requests drained",
  );
} finally {
  if (gateway.exitCode === null) gateway.kill("SIGTERM");
}
