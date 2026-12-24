/* This launcher is CommonJS so it can be spawned directly on Windows. */
/* eslint-disable @typescript-eslint/no-require-imports */
const { spawn } = require("node:child_process");

const nextCli = require.resolve("next/dist/bin/next");
const port = process.env.DEP_E2E_PORT ?? "3100";
const host = process.env.DEP_E2E_HOST ?? "127.0.0.1";
const origin = `http://${host}:${port}`;
const apiOrigin = process.env.DEP_E2E_API_URL ?? origin;
const server = spawn(process.execPath, [nextCli, "dev", "--hostname", host, "--port", port], {
  cwd: process.cwd(),
  env: { ...process.env, DEP_E2E: "true", AUTH_API_URL: apiOrigin, NEXT_PUBLIC_AUTH_API_URL: apiOrigin },
  stdio: "inherit",
});

server.on("exit", (code, signal) => {
  if (signal) process.kill(process.pid, signal);
  else process.exit(code ?? 1);
});
