/* This launcher is CommonJS so it can be spawned directly on Windows. */
/* eslint-disable @typescript-eslint/no-require-imports */
const { spawn } = require("node:child_process");

const nextCli = require.resolve("next/dist/bin/next");
const server = spawn(process.execPath, [nextCli, "dev", "--hostname", "127.0.0.1", "--port", "3100"], {
  cwd: process.cwd(),
  env: { ...process.env, DEP_E2E: "true", AUTH_API_URL: "http://127.0.0.1:3100", NEXT_PUBLIC_AUTH_API_URL: "http://127.0.0.1:3100" },
  stdio: "inherit",
});

server.on("exit", (code, signal) => {
  if (signal) process.kill(process.pid, signal);
  else process.exit(code ?? 1);
});
