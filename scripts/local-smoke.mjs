import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { once } from "node:events";
import { setTimeout as delay } from "node:timers/promises";
import { fileURLToPath } from "node:url";
import { resolve } from "node:path";

const root = fileURLToPath(new URL("../", import.meta.url));
const port = Number(process.env.VIRTUALSCOPE_LOCAL_PORT || 8799);
const baseUrl = `http://127.0.0.1:${port}`;
const wranglerCli = resolve(root, "node_modules/wrangler/bin/wrangler.js");
const childEnv = { ...process.env, NO_COLOR: "1", WRANGLER_SEND_METRICS: "false" };

function runNodeScript(path, env) {
  return new Promise((resolvePromise, rejectPromise) => {
    const child = spawn(process.execPath, [path], {
      cwd: root,
      env,
      stdio: "inherit",
    });
    const timer = setTimeout(() => {
      child.kill("SIGTERM");
      rejectPromise(new Error(`${path} timed out`));
    }, 180_000);
    child.once("error", (error) => {
      clearTimeout(timer);
      rejectPromise(error);
    });
    child.once("exit", (code, signal) => {
      clearTimeout(timer);
      if (code === 0) resolvePromise();
      else rejectPromise(new Error(`${path} exited with code ${code}, signal ${signal}`));
    });
  });
}

const worker = spawn(process.execPath, [
  wranglerCli,
  "dev",
  "--local",
  "--ip",
  "127.0.0.1",
  "--port",
  String(port),
  "--log-level",
  "error",
], {
  cwd: root,
  env: childEnv,
  stdio: ["ignore", "pipe", "pipe"],
});

let workerLogs = "";
for (const stream of [worker.stdout, worker.stderr]) {
  stream?.on("data", (chunk) => {
    workerLogs = (workerLogs + chunk.toString()).slice(-16_000);
  });
}

try {
  let ready = false;
  const deadline = Date.now() + 45_000;
  while (Date.now() < deadline) {
    if (worker.exitCode !== null) {
      throw new Error(`Wrangler exited before ready.\\n${workerLogs}`);
    }
    try {
      const response = await fetch(`${baseUrl}/health`, { signal: AbortSignal.timeout(1_000) });
      if (response.ok) {
        const body = await response.json();
        assert.equal(body.version, process.env.EXPECTED_RELEASE_VERSION || "1.4.0");
        ready = true;
        break;
      }
    } catch {
      // The local runtime is still starting.
    }
    await delay(350);
  }

  assert.ok(ready, `Wrangler did not become ready at ${baseUrl}.\\n${workerLogs}`);
  console.log(`PASS modular Worker started locally at ${baseUrl}`);

  const env = { ...childEnv, VIRTUALSCOPE_BASE_URL: baseUrl };
  await runNodeScript(resolve(root, "scripts/smoke-test.mjs"), env);
  try {
    await runNodeScript(resolve(root, "scripts/mcp-smoke-test.mjs"), env);
  } catch (error) {
    throw new Error(`${error instanceof Error ? error.message : String(error)}\\nLocal Wrangler logs:\\n${workerLogs}`);
  }
  console.log("PASS modular Worker local REST and MCP runtime checks");
} finally {
  if (worker.exitCode === null) {
    worker.kill("SIGTERM");
    await Promise.race([once(worker, "exit"), delay(3_000)]);
    if (worker.exitCode === null) worker.kill("SIGKILL");
  }
}
