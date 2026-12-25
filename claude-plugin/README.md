# Agent Hover for Claude Code

Point at anything in your running app. Claude gets the exact file, line and styles.

Agent Hover adds a small dock to your React app while you develop. Click an element, say what should change, and Claude makes the change in the right file. You review it on the page and choose Keep or Undo. The chat stays free while Claude listens.

## Install

```
claude plugin install agent-hover --marketplace amrnadh/agent-hover
```

Or type the same inside Claude Code, starting with `/plugin install`. You do this once; it then works in every project.

In the Claude app: open **Plugins**, choose **Add**, then **Add marketplace**, and enter `amrnadh/agent-hover`. Then add **Agent Hover** from it and start a new Claude Code session. It works in Claude Code, not in regular chats: it needs your dev server.

## Use it

In your project, type:

```
/agent-hover:start
```

The first time, Claude shows what it will add to the project and asks. Then it starts your dev server and listens.

| Command | What it does |
| --- | --- |
| `/agent-hover:start` | Sets the project up if needed, starts the dev server if needed, then listens |
| `/agent-hover:status` | What is waiting, in progress, or ready for you to review |
| `/agent-hover:help` | A short guide, and a setup check when something isn't working |

Plain sentences work too:

- "Start Agent Hover and listen for what I send."
- "What did I send from the page?"
- "The dock isn't showing. What's wrong?"
- "Stop listening."

## Works with

React apps on Vite or Next.js 15 and later. Needs Node 20 or later, and Claude Code 2.1.292 or later for the one-line install.

## What it runs, and your data

- **Two small programs, both in this plugin:** a local server that connects Claude Code to your dev server, and a background command that waits for what you send. They talk only to your own computer (`127.0.0.1`).
- **Setting up a project** changes it, after showing you the changes and asking: it installs `@agent-hover/vite` or `@agent-hover/next` from npm as a dev dependency, adds it to your Vite or Next.js config (in Next.js also `instrumentation.ts` and the root layout), and adds `.agent-hover/` to `.gitignore`. It isn't in your production build.
- **Your data:** no telemetry, no account, and Agent Hover has no server. Tasks, screenshots and placed images stay in `.agent-hover/` in your project. What you send from the page goes to Claude, like anything you type in Claude Code.
- **Update check:** your dev server asks npm once a day whether a newer Agent Hover is out, with no project data. `AGENT_HOVER_NO_UPDATE_CHECK=1` turns it off.
- **Voice** is optional and uses your browser's speech recognition. When the browser can't do it on your computer, it sends the audio to its maker (Google, Microsoft or Apple). You are told before the first use, and Agent Hover never receives the audio.

[Privacy and security](https://amrnadh.github.io/agent-hover/docs.html#privacy)

## Already used `agent-hover init`?

That setup keeps working. With the plugin installed, Claude Code would be connected twice, so `/agent-hover:start` offers to remove the older entry from `.mcp.json`. It never does so without asking.

[Full documentation](https://github.com/amrnadh/agent-hover#readme) · [Report a problem](https://github.com/amrnadh/agent-hover/issues)
