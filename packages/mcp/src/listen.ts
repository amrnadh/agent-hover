#!/usr/bin/env node

/**
 * Background listener for the Claude Code plugin: waits until something is sent from the page, prints one line and
 * exits. Claude Code runs it in the background and wakes up when it exits, so the chat stays free in between.
 *
 *   node listen.mjs --project <the app's folder>
 *
 * It only looks: the task stays queued, and Claude takes it with wait_for_agent_task. While it waits, the page shows
 * Claude Code as listening. If the dev server isn't running (or stops), it keeps waiting for it to come back.
 */
import { discoverSession, isPidAlive, type BridgeSession } from "@agent-hover/core";
import { resolve } from "path";

const POLL_SECONDS = 25;
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

interface Waiting { id: string; instruction?: string }

/** Up to one long poll. Null when nothing is waiting. */
async function look(session: BridgeSession, client: string): Promise<Waiting | null> {
  const get = async (path: string) => {
    const res = await fetch(`http://127.0.0.1:${session.port}${path}`, {
      headers: { Authorization: `Bearer ${session.token}` },
      signal: AbortSignal.timeout((POLL_SECONDS + 10) * 1000),
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return res.json() as Promise<any>;
  };
  const who = `client=${encodeURIComponent(client)}`;
  // Before 0.3 the dev server would hand the task out instead of only showing it, so look at the list there.
  if (((await get("/api/health")).api ?? 1) < 4) {
    const { tasks } = await get(`/api/agent/tasks?status=queued&${who}`);
    if (tasks?.length) return tasks[tasks.length - 1];
    await sleep(2000);
    return null;
  }
  return (await get(`/api/agent/tasks/next?peek=1&wait=${POLL_SECONDS}&${who}`)).task;
}

export function announce(task: Waiting, projectRoot: string): string {
  const text = (task.instruction || "").replace(/\s+/g, " ").trim();
  const short = text.length > 140 ? text.slice(0, 139) + "…" : text;
  return `From the page: ${short || "a new task"}\nTake it with wait_for_agent_task (project: ${JSON.stringify(projectRoot)}, timeoutSeconds: 1).`;
}

async function main() {
  const args = process.argv.slice(2);
  const value = (flag: string) => (args.includes(flag) ? args[args.indexOf(flag) + 1] : undefined);
  const project = resolve(value("--project") || process.env.CLAUDE_PROJECT_DIR || process.cwd());
  const client = value("--client") || "claude-code";
  const parent = process.ppid;
  // Claude Code closed: stop, so nothing is left running that says "listening". (An orphan's parent becomes 1.)
  setInterval(() => {
    if (process.ppid !== parent || !isPidAlive(parent)) process.exit(0);
  }, 3000).unref();

  for (;;) {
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
      // Dev server stopped or restarting.
    }
    await sleep(1500);
  }
}

if (process.env.NODE_ENV !== "test") main();
