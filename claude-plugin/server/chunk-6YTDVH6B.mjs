import { createRequire as __createRequire } from 'node:module';
const require = __createRequire(import.meta.url);

// packages/core/dist/brand.js
var BRAND = {
  name: "agent-hover",
  npmScope: "@agent-hover",
  mcpServerName: "agent-hover",
  cliName: "agent-hover",
  dataDir: ".agent-hover",
  envPrefix: "AGENT_HOVER"
};

// packages/core/dist/session.js
import { existsSync, readdirSync, readFileSync, unlinkSync } from "fs";
import os from "os";
import path from "path";
function userDataDir() {
  return process.env[`${BRAND.envPrefix}_HOME`] || path.join(os.homedir(), BRAND.dataDir);
}
function isPidAlive(pid) {
  try {
    process.kill(pid, 0);
    return true;
  } catch (err) {
    return err?.code === "EPERM";
  }
}
function readSession(file) {
  try {
    const session = JSON.parse(readFileSync(file, "utf-8"));
    return session && typeof session.port === "number" && isPidAlive(session.pid) ? session : null;
  } catch {
    return null;
  }
}
function sessionAbove(dir) {
  let current = path.resolve(dir);
  while (true) {
    const candidate = path.join(current, BRAND.dataDir, "session.json");
    if (existsSync(candidate) && path.join(current, BRAND.dataDir) !== userDataDir()) {
      const session = readSession(candidate);
      if (session)
        return session;
    }
    const parent = path.dirname(current);
    if (parent === current)
      return null;
    current = parent;
  }
}
function listRunningSessions() {
  const dir = path.join(userDataDir(), "bridges");
  let files = [];
  try {
    files = readdirSync(dir).filter((f) => f.endsWith(".json"));
  } catch {
    return [];
  }
  return files.map((f) => readSession(path.join(dir, f))).filter((s) => !!s).sort((a, b) => Date.parse(b.startedAt) - Date.parse(a.startedAt));
}
var inside = (child, parent) => {
  const rel = path.relative(path.resolve(parent), path.resolve(child));
  return rel === "" || !rel.startsWith("..") && !path.isAbsolute(rel);
};
function discoverSession(startDir = process.cwd(), roots = [], opts = {}) {
  const envPath = process.env[`${BRAND.envPrefix}_SESSION`];
  if (envPath && existsSync(envPath)) {
    try {
      const content = readFileSync(envPath, "utf-8");
      const session = JSON.parse(content);
      if (session && isPidAlive(session.pid)) {
        return session;
      }
    } catch {
    }
  }
  const here = sessionAbove(startDir);
  if (here)
    return here;
  for (const root of roots) {
    const session = sessionAbove(root);
    if (session)
      return session;
  }
  const running = listRunningSessions();
  const near = opts.nearby ? [startDir, ...roots] : roots;
  const match = running.find((s) => near.some((r) => inside(s.projectRoot, r) || inside(r, s.projectRoot)));
  return match || (opts.nearby ? null : running[0]) || null;
}

export {
  BRAND,
  isPidAlive,
  discoverSession
};
