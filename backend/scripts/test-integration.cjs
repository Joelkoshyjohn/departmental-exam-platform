const { spawn } = require("node:child_process");
const { testSchema } = require("./test-schema.cjs");

async function main() {
  const schema = await testSchema();
  try {
    const code = await new Promise((resolve, reject) => {
      const runner = spawn(process.execPath, ["--test", "--test-concurrency=1", ...process.argv.slice(2)], {
        env: { ...process.env, DATABASE_URL: schema.url },
        stdio: "inherit",
      });
      runner.once("error", reject);
      runner.once("exit", result => resolve(result ?? 1));
    });
    process.exitCode = code;
  } finally {
    await schema.close();
  }
}

main().catch(error => { console.error(error.message); process.exitCode = 1; });
