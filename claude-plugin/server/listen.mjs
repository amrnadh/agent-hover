#!/usr/bin/env node
import { createRequire as __createRequire } from 'node:module';
const require = __createRequire(import.meta.url);
import {
  discoverSession,
  isPidAlive
} from "./chunk-6YTDVH6B.mjs";
import "./chunk-R7PDBQJA.mjs";

// packages/mcp/src/listen.ts
import { resolve } from "path";
var POLL_SECONDS = 25;
var sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function look(session, client) {
  const get = async (path) => {
    const res = await fetch(`http://127.0.0.1:${session.port}${path}`, {
      headers: { Authorization: `Bearer ${session.token}` },
      signal: AbortSignal.timeout((POLL_SECONDS + 10) * 1e3)
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return res.json();
  };
  const who = `client=${encodeURIComponent(client)}`;
  if (((await get("/api/health")).api ?? 1) < 4) {
    const { tasks } = await get(`/api/agent/tasks?status=queued&${who}`);
    if (tasks?.length) return tasks[tasks.length - 1];
    await sleep(2e3);
    return null;
  }
  return (await get(`/api/agent/tasks/next?peek=1&wait=${POLL_SECONDS}&${who}`)).task;
}
function announce(task, projectRoot) {
  const text = (task.instruction || "").replace(/\s+/g, " ").trim();
  const short = text.length > 140 ? text.slice(0, 139) + "\u2026" : text;
  return `From the page: ${short || "a new task"}
Take it with wait_for_agent_task (project: ${JSON.stringify(projectRoot)}, timeoutSeconds: 1).`;
}
async function main() {
  const args = process.argv.slice(2);
  const value = (flag) => args.includes(flag) ? args[args.indexOf(flag) + 1] : void 0;
  const project = resolve(value("--project") || process.env.CLAUDE_PROJECT_DIR || process.cwd());
  const client = value("--client") || "claude-code";
  const parent = process.ppid;
  setInterval(() => {
    if (process.ppid !== parent || !isPidAlive(parent)) process.exit(0);
  }, 3e3).unref();
  for (; ; ) {
    try {
      const session = discoverSession(project, [], { nearby: true });
      if (session) {
        const task = await look(session, client);
        if (task) {
          console.log(announce(task, session.projectRoot));
          process.exit(0);
        }
        continue;
      }
    } catch {
    }
    await sleep(1500);
  }
}
if (process.env.NODE_ENV !== "test") main();
export {
  announce
};
