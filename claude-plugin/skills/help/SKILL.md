---
description: How to use Agent Hover, and a setup check when something isn't working. Use when the user asks how Agent Hover works, or says the dock is missing, tasks aren't arriving, or it isn't connected.
argument-hint: "[what isn't working]"
allowed-tools:
  - Bash(node "${CLAUDE_PLUGIN_ROOT}/server/cli.mjs" *)
---

# Agent Hover help

What the user asked, if anything: $ARGUMENTS

**If something isn't working**, run `node "${CLAUDE_PLUGIN_ROOT}/server/cli.mjs" doctor` in the app's folder. Say what's wrong in one or two sentences and offer to fix it. Fix setup problems with the `agent-hover:start` skill, not the `init` command the output mentions.

**Otherwise**, show this guide as it is:

---

Open your app and use the dock at the bottom of the page.

- **Inspect**: click anything, then Ask, and say what to change.
- **Talk & point**: hold Space (or V), speak, and click what you mean as you say it.
- **Comment**: leave notes around the page, then send them together.
- **Place**: drop an image or video where it should go.
- **Animate**: drag something to where it should start from.
- **Like this, not that**: click a second element to use it as the example.

When a change is done, choose **Keep** or **Undo** on the page.

`/agent-hover:start` starts listening, `/agent-hover:status` shows what's waiting. To stop, just say "stop listening".
