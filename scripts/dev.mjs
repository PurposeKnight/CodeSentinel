import { spawn } from "node:child_process";
import { existsSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const demo = process.argv.includes("--demo");
const production = process.argv.includes("--production");
const python = path.join(root, ".venv", process.platform === "win32" ? "Scripts/python.exe" : "bin/python");
if (!existsSync(python) || !existsSync(path.join(root, "frontend/node_modules/next"))) {
  console.error("Install dependencies first. See the Quick start section in README.md.");
  process.exit(1);
}
const env = { ...process.env, API_URL: "http://127.0.0.1:8000" };
if (demo) Object.assign(env, {
  DEMO_MODE: "true", APP_ENV: "local", GITHUB_CLIENT_ID: "mock-client-id",
  FRONTEND_URL: "http://localhost:3000", SESSION_COOKIE_SECURE: "false",
});
const children = [];
let stopping = false;
function stop(code = 0) {
  if (stopping) return;
  stopping = true;
  for (const child of children) child.kill();
  process.exitCode = code;
}
for (const signal of ["SIGINT", "SIGTERM"]) process.on(signal, () => stop());
function start(command, args, cwd) {
  const child = spawn(command, args, { cwd, env, stdio: "inherit", windowsHide: true });
  children.push(child);
  child.on("error", (error) => { console.error(error.message); stop(1); });
  child.on("exit", (code) => { if (!stopping) stop(code || 0); });
}
console.log(`Starting CodeSentinel ${demo ? "demo" : "local"} at http://localhost:3000`);
start(python, ["-m", "uvicorn", "app.main:create_app", "--factory", "--host", "127.0.0.1", "--port", "8000"], path.join(root, "backend"));
start(process.execPath, [path.join(root, "frontend/node_modules/next/dist/bin/next"), production ? "start" : "dev", "--hostname", "127.0.0.1", "--port", "3000"], path.join(root, "frontend"));
