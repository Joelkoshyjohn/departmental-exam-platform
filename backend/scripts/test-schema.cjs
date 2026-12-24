const { randomBytes } = require("node:crypto");
const { execFile } = require("node:child_process");
const { promisify } = require("node:util");
const path = require("node:path");
const { Client } = require("pg");
const dotenv = require("dotenv");

const root = path.resolve(__dirname, "..");
const exec = promisify(execFile);

async function testSchema() {
  const configured = process.env.DATABASE_URL ?? dotenv.config({ path: path.join(root, ".env"), quiet: true }).parsed?.DATABASE_URL;
  if (!configured) throw new Error("DATABASE_URL is required for PostgreSQL tests");
  const base = new URL(configured);
  if (base.hostname !== "127.0.0.1" || base.port !== "15432") throw new Error("PostgreSQL tests require the home-server tunnel on 127.0.0.1:15432");
  const schema = `dep_test_${randomBytes(8).toString("hex")}`;
  const scoped = new URL(base);
  scoped.searchParams.set("schema", schema);
  scoped.searchParams.set("options", `-csearch_path=${schema}`);
  async function execute(sql) {
    const db = new Client({ connectionString: base.toString(), connectionTimeoutMillis: 5_000, query_timeout: 15_000 });
    // A dropped SSH connection can emit an error between queries and socket cleanup.
    db.on("error", () => {});
    try {
      await db.connect();
      await db.query(sql);
    } finally {
      await db.end();
    }
  }
  async function close() {
    try {
      await execute(`DROP SCHEMA IF EXISTS "${schema}" CASCADE`);
    } catch (error) {
      throw new Error(`Could not clean up disposable test schema ${schema} (${error.code ?? "connection error"})`);
    }
  }
  await execute(`CREATE SCHEMA "${schema}"`);
  const url = scoped.toString();
  try {
    await exec(process.execPath, [require.resolve("prisma/build/index.js"), "migrate", "deploy"], {
      cwd: root, env: { ...process.env, DATABASE_URL: url }, timeout: 120_000,
    });
  } catch (error) {
    await close();
    const code = String(error.stderr ?? "").match(/\bP\d{4}\b/)?.[0] ?? error.code ?? "unknown error";
    throw new Error(`Failed to apply migrations to disposable PostgreSQL schema (${code})`);
  }
  return { url, close };
}

module.exports = { testSchema };
