---
description: Start Agent Hover in this project. Sets it up if needed, starts the dev server if needed, then listens in the background for what the user points at in their running app. Use when the user asks to start or set up Agent Hover, to listen for Agent Hover tasks, or to stop listening.
argument-hint: "[app folder]"
allowed-tools:
  - Bash(node "${CLAUDE_PLUGIN_ROOT}/server/cli.mjs" *)
  - Bash(node "${CLAUDE_PLUGIN_ROOT}/server/listen.mjs" *)
  - mcp__plugin_agent-hover_agent-hover__wait_for_agent_task
  - mcp__plugin_agent-hover_agent-hover__complete_agent_task
  - mcp__plugin_agent-hover_agent-hover__list_agent_tasks
---

# Start Agent Hover

Agent Hover puts a small dock in the user's running app. They click something there and say what to change; you get the file, line and styles as a task. Get from here to "Listening" with as few questions as possible, and keep what you say in the chat short.

App folder, if the user gave one: $ARGUMENTS

If the user asked you to stop listening, skip to "Stop".

## 1. Set up the project, if it isn't yet

In the app's folder run:

```
node "${CLAUDE_PLUGIN_ROOT}/server/cli.mjs" init --agent none --dry-run
```

- **Every line is already done**: go to step 2 without mentioning setup.
- **There are changes to make**: list them in plain words, add that you'll then start the dev server and listen, and ask "OK?" once. Change nothing before the user agrees. If they do, run the same command with `--yes` instead of `--dry-run`. Do any line marked `!` by hand; it says what to add.
- **No package.json, or no Vite or Next.js app found here**: look for apps in subfolders (a `vite.config.*` or `next.config.*` next to a `package.json` that uses React). With one, use it. With several, list them and ask which. Run every command in this skill from that folder.
- **Not a React app on Vite or Next.js 15+**: say Agent Hover doesn't support it yet, change nothing, and stop.

## 2. Make sure the dev server is running

Run `node "${CLAUDE_PLUGIN_ROOT}/server/cli.mjs" doctor` in the app's folder.

- **"Bridge running"**: use that server. If it says to restart the dev server, tell the user, or restart it yourself if you started it.
- **Not running**: start the project's own dev script (usually `dev`) with its package manager as a background command, and read the address it prints. If the user prefers to run it themselves, go on to step 3; listening waits for it.
- **A Next.js server that was already running when you set the project up**: it needs one restart.
- **"Connected twice"**: once, offer to remove the older `agent-hover` entry from `.mcp.json`. Mention that teammates without the plugin may use it. Never remove it without a yes.

## 3. Listen

1. Call `wait_for_agent_task` with `timeoutSeconds: 1` and `project` set to the app's folder (absolute path). It returns anything already waiting. If it returns a task, do step 4 first.
2. When nothing is waiting, start this as a **background** command (`run_in_background`):

   ```
   node "${CLAUDE_PLUGIN_ROOT}/server/listen.mjs" --project "<app folder>"
   ```

   It waits without using anything, and finishes the moment something is sent from the page. Run only one at a time, and don't poll it.
3. The first time, tell the user in this shape, with the real address:

   > **Listening.** Open http://localhost:5173, click anything and say what to change. You can keep chatting with me here.
   >
   > New to it? /agent-hover:help

If you can't run background commands here, call `wait_for_agent_task` again and again instead, without `timeoutSeconds`.

## 4. When something arrives

The background command finishes and prints what was sent. If you are in the middle of something for the user, finish that first.

1. Call `wait_for_agent_task` with the `project` it printed and `timeoutSeconds: 1`. That claims the task and returns the details. If it says nothing is waiting, another session took it: go back to step 3.
2. Follow the `agent-hover:guide` skill (read it once per session) and make the change.
3. Call `complete_agent_task` with the task id, a summary of one or two plain sentences, and the files you changed. If you couldn't do it, use status `failed` and say why.
4. In the chat, one line: what changed, and that they can review it on the page.
5. Go back to step 3 and keep listening, without asking.

## Stop

When the user asks you to stop, stop the background command and say you've stopped. Leave the dev server running unless they want that stopped too.
