---
description: Show Agent Hover tasks that are waiting, in progress, or ready to review on the page. Use when the user asks what Agent Hover is doing or what was sent from the page.
allowed-tools:
  - mcp__plugin_agent-hover_agent-hover__list_agent_tasks
---

# Agent Hover status

Call the agent-hover `list_agent_tasks` tool. Don't start any of the tasks.

Answer in a few short lines, leaving out empty groups:

- **Waiting**: what each asks for.
- **In progress**: what each asks for.
- **Ready to review**: finished changes the user hasn't kept or undone yet. They do that on the page.

Then say whether you are listening (a background `listen.mjs` command is running in this session). If you aren't, end with: "Type /agent-hover:start and I'll pick them up."

If no dev server is running, say so and offer to start it with `/agent-hover:start`.
