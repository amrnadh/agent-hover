<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/brand/logo/mark-light.svg">
    <img src="docs/brand/logo/mark-ink.svg" width="72" height="72" alt="">
  </picture>
</p>

<h1 align="center">Agent Hover</h1>

<p align="center">
  <strong>Can't describe it? Point at it.</strong><br>
  Click anything in your running React or Next.js app and say what to change.<br>
  Your coding agent gets the exact file, the line and how it looks now.
</p>

<p align="center">
  <a href="https://www.npmjs.com/package/@agent-hover/vite"><img src="https://img.shields.io/npm/v/@agent-hover/vite?label=npm&color=black" alt="npm version"></a>
  <a href="https://github.com/amrnadh/agent-hover/actions/workflows/ci.yml"><img src="https://github.com/amrnadh/agent-hover/actions/workflows/ci.yml/badge.svg" alt="CI"></a>
  <a href="LICENSE"><img src="https://img.shields.io/badge/license-Apache--2.0-black" alt="Apache-2.0"></a>
  <a href="#works-with"><img src="https://img.shields.io/badge/works%20with-Claude%20Code%20·%20Cursor%20·%20Codex%20·%20any%20MCP%20agent-black" alt="Works with Claude Code, Cursor, Codex and any MCP agent"></a>
</p>

<p align="center">
  <a href="https://amrnadh.github.io/agent-hover/"><strong>Website and live demo</strong></a> ·
  <a href="https://amrnadh.github.io/agent-hover/docs.html"><strong>Docs</strong></a> ·
  <a href="#quick-start"><strong>Quick start</strong></a> ·
  <a href="claude-plugin/README.md"><strong>Claude Code plugin</strong></a> ·
  <a href="CHANGELOG.md"><strong>Changelog</strong></a>
</p>

<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/media/readme/talk-and-point-dark.webp">
    <img src="docs/media/readme/talk-and-point-light.webp" width="860" alt="Talk and point: hold Space, say &quot;make this look like that one&quot;, and click the two buttons as you say it. One card shows the sentence with numbered chips for each element and its file and line, ready to send to your agent.">
  </picture>
</p>

<p align="center"><sub>Hold <kbd>Space</kbd>, talk, and click what you mean as you say it. Your agent gets the sentence and every element you pointed at.</sub></p>

<br>

You can see exactly what you want changed, but you don't know what it's called, and your agent can't tell which one you mean. With Agent Hover you point at it on the page instead. The task stays on the element while the agent works, and when it's done you check it right there: compare before and after, keep it, undo it in one click, or follow up.

> [!NOTE]
> **New in 0.3:** Next.js support, a [Claude Code plugin](#using-claude-code-install-the-plugin-instead), and three new ways to show what you mean: [talk while you point](#talk-while-you-point), [place images on the page](#place) and [show how something should move](#animate). The page now also says whether your agent is listening. [All changes](CHANGELOG.md#030---2026-12-25)

## Quick start

In your Vite + React or Next.js project:

```bash
npx agent-hover init
```

It installs `@agent-hover/vite` (or `@agent-hover/next` in a Next.js app) and adds it to your app, connects your agent (MCP config and a short rules note), and keeps local data out of git. It shows every change and asks first; `--dry-run` only shows them.

Then:

1. Start your dev server (`npm run dev`) and open the app.
2. Press **Alt** (or the pointer in the dock) and click anything.
3. Press **Ask**, type what to change, press **⌘/Ctrl + Enter**.
4. Run **`/agent-hover`** in your agent (**`$agent-hover`** in Codex), or tell it **"Listen for agent-hover tasks."** It picks up each task you send, does it, reports back, and waits for the next one. **`/agent-hover-status`** shows what is waiting.

### Using Claude Code? Install the plugin instead

Once per computer:

```bash
claude plugin install agent-hover --marketplace amrnadh/agent-hover
```

Or in the Claude app: **Plugins** › **Add** › **Add marketplace**, and enter `amrnadh/agent-hover`.

Then, in any project, type **`/agent-hover:start`** in Claude Code. It sets the project up if needed (it shows the changes and asks once), starts your dev server, and listens in the background, so the chat stays free. **`/agent-hover:status`** shows what is waiting, **`/agent-hover:help`** is a short guide. The one-line install needs Claude Code 2.1.292 or later. [More about the plugin](claude-plugin/README.md)

Something not working? `npx agent-hover doctor` checks the plugin, the dev server, the token and the agent connection, and tells you what to fix.

<details>
<summary>Manual setup: Vite</summary>

```bash
npm install -D @agent-hover/vite
```

```ts
// vite.config.ts
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import agentHover from '@agent-hover/vite';

export default defineConfig({
  plugins: [react(), agentHover()],
});
```

Register the MCP server with your agent. For Claude Code:

```bash
claude mcp add agent-hover -- npx -y @agent-hover/mcp
```

`npx agent-hover mcp <agent>` prints the config for `cursor`, `codex`, `opencode`, `windsurf`, `antigravity` and `claude-desktop`.
</details>

<details>
<summary>Manual setup: Next.js</summary>

```bash
npm install -D @agent-hover/next
```

Three small additions. `init` makes all of them.

```ts
// next.config.ts
import { withAgentHover } from '@agent-hover/next';

export default withAgentHover(nextConfig);
```

```ts
// instrumentation.ts (src/instrumentation.ts if your app is in src/)
export async function register() {
  if (process.env.NEXT_RUNTIME === 'nodejs' && process.env.NODE_ENV === 'development') {
    await (await import('@agent-hover/next/register')).register();
  }
}
```

```tsx
// app/layout.tsx: at the end of <body>
import { AgentHover } from '@agent-hover/next/script';

<body>
  {children}
  <AgentHover />
</body>
```

With the Pages Router, put it in `pages/_document.tsx` after `<NextScript />`, imported from `@agent-hover/next/document`.

`withAgentHover` and `<AgentHover />` only do something under `next dev`; production builds stay as they were. Then register the MCP server with your agent, as above.
</details>

## At a glance

<table>
  <tr>
    <td width="50%" valign="top">
      <img src="docs/media/readme/ask.png" alt="An element selected on the page, with the action pill above it: its name, file and line, Ask, Comment, Place, Batch, Copy and more">
      <h3>Point and ask</h3>
      Click the thing you mean. Your agent gets its file, line, styles and what it must not touch.
    </td>
    <td width="50%" valign="top">
      <img src="docs/media/readme/review.png" alt="A finished task card on its element: the agent's summary, the changed file, a before and after slider, and Follow up, Undo and Keep">
      <h3>Review it where it happened</h3>
      Compare before and after on the element. Keep it, undo it in one click, or follow up.
    </td>
  </tr>
  <tr>
    <td width="50%" valign="top">
      <img src="docs/media/readme/place.png" alt="A logo placed on the page over the customers row, with a tag saying exactly where it sits, and the Place panel with versions, Behind, Opacity and Animate">
      <h3>Place</h3>
      Can't describe the image you want? Drop it on the page where it goes, like in a design tool.
    </td>
    <td width="50%" valign="top">
      <img src="docs/media/readme/animate.png" alt="A button dragged to its starting point, with a dashed route into place, and the Animate panel with presets, when it plays and how it feels">
      <h3>Animate</h3>
      Can't describe how it should move? Drag it to where it starts and bend the route.
    </td>
  </tr>
  <tr>
    <td width="50%" valign="top">
      <img src="docs/media/readme/tasks.png" alt="The Tasks tab: changes that need your review first, then what's in progress, then history">
      <h3>Every task in one place</h3>
      Sorted by what needs you: changes to review and failures first, then what's running.
    </td>
    <td width="50%" valign="top">
      <img src="docs/media/readme/lock.png" alt="A task card warning that the agent changed a locked component, with Undo next to it">
      <h3>Lock what's finished</h3>
      Keep agents off a component. If one changes it anyway, Agent Hover tells you.
    </td>
  </tr>
</table>

## How it works

**The dock** sits on your running app, in development only. It shows whether your agent is listening (green) or needs you to start it (amber, with what to type), starts everything below, and its Tasks dot tells you when something needs you.

<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/screenshots/v0.2/00-dock-dark.png">
    <img src="docs/screenshots/v0.2/00-dock.png" width="760" alt="The dock: agent status, Inspect, Comment, Place, Animate, Tasks and More">
  </picture>
</p>

**Ask.** Press **Alt** (or the pointer in the dock) and click an element. A small pill offers Ask, Comment, Place, add to Batch, Copy, and more (open in editor, screenshot, lock from agents, parent/child, details). Describe the change (or click the mic and say it); it goes to your connected agent, or to the clipboard when none is connected (or when you prefer Copy). With several agents connected, pick which one gets it. When the element is one of several made by the same component, choose this one or all of them.

**Track.** A marker on the element follows the task: Sent → Seen → Working → Done. Open it for the agent's summary and the files it changed. Markers come back after a reload.

**Review.** A finished change waits on its element until you decide. **Compare** shows the element before and after. **Keep** settles it. **Undo** restores exactly the files that changed, after showing you the list: when the agent picks up a task, Agent Hover takes a git checkpoint of your work tree (including uncommitted and untracked files, without touching them). **Follow up** asks again about the same element, and the new prompt carries the earlier request and what the agent did, so it builds on the change instead of starting over.

**Tasks.** The Tasks tab (**T**, or the dock) sorts everything by what it needs from you: changes to review and failures first, then what's running, then History. Keep and Undo work from here too, a task nobody picked up can be sent again, and a failed one tried again.

**Lock.** "Don't let agents change this" on a component puts it in every prompt as off limits. If a finished task changed its file anyway, its marker turns amber and the card says which locked component changed, with Undo right there.

<a id="talk-while-you-point"></a>**Talk while you point.** With Inspect on, hold **Space**, talk, and click what you mean as you say it ("make this [1] look like that [2]"). One card above the dock shows what it hears, and a label at the pointer says what a click will do; let go and the same card becomes a box to edit and send as one task with every element's context. Without a mic (Firefox), Space opens the same card for typing.

<a id="place"></a>**Place.** Can't describe the image you want? Put it there. Open Place in the dock (**P**), then add, drop or paste an image, SVG, GIF or video: it lands anywhere on your page, like in a design tool. Drag it (it snaps to what's around it), resize, rotate, align, put it behind the text, set its opacity, try versions, place several, remove any with **Delete**. Send, and your agent gets each file and exactly where it sits; Compare shows your mock next to what it built.

<a id="animate"></a>**Animate.** Can't describe how it should move? Show it. Turn on Animate in the dock (**M**), click an element and drag it to where it starts: a dashed line shows its route into place, which you can bend, and the corner sets its starting size. Or pick a preset (Fade, Rise, Slide, Scale, Pop). Then choose when it plays (on load, in view, on hover) and how it feels (Gentle, Quick, Bouncy, Slow). **Shift-click** adds more elements, together or one by one, and **Play** shows it all as the page would. Placed images can move too. One Send covers everything, and your agent gets exact values (and a reminder about reduced motion) instead of "make it slide in nicely".

**Comment and Batch.** Press **C** to drop numbered notes anywhere and send them one at a time or all at once. Press **B** (or click elements while the Batch tab is open) to collect several elements into one task, each marked Change, Reference or Don't touch ("make these three cards consistent").

**Inspect.** The sidebar shows the component, a clickable breadcrumb, live props (secrets redacted), hooks, text, box model and key styles, and the source, with the token count of what would be sent.

## What your agent receives

A short, ordered brief instead of a vague description. Real output for "Make this button larger with a subtle arrow icon":

```md
# Change request: <button> “Book a demo” in <Hero />

## What to do
Make this button larger with a subtle arrow icon

## Where
- Element: `button#hero-primary-cta` with text “Book a demo”
- Rendered by: `<Hero />` in `src/components/Hero.tsx`, lines 14–80
- In the source, the element is around line 55
- It is rendered through `<Button>` (line 54), a shared component: change this usage
  (className or props) rather than `<Button>` itself, unless the request is about every Button.

## The element now
- Rendered: 135×44px · font 14px/500 · color #ffffff on #17181a · padding 0px 24px · radius full · flex row, gap 8px

## Constraints
- Change this element only; keep the rest of <Hero /> as it is.
- Follow the existing styling approach (Tailwind utility classes in this file).

## Source: src/components/Hero.tsx (lines 14–80)
…
```

Long components send only the ~90 lines around the element by default (Settings › Context detail: Compact, Standard or Deep). Console errors and failed requests from the page go in too, so your agent can see what went wrong.

## Works with

| Tool | How |
|------|-----|
| Claude Code | The [plugin](claude-plugin/README.md), or MCP in the project's `.mcp.json` (set up by `init`) |
| Cursor | MCP, project `.cursor/mcp.json` (set up by `init`) |
| Codex | MCP, project `.codex/config.toml` (set up by `init`) |
| OpenCode | MCP, project `opencode.json` (set up by `init`) |
| Windsurf, Antigravity | MCP, global config in your home folder (set up by `init`, after asking) |
| Claude Desktop | MCP, global config (`npx agent-hover mcp claude-desktop` prints it) |
| ChatGPT, Claude.ai, v0, Lovable, Bolt, anything else | Copy: every prompt is self-contained |

## Requirements

- Node 20 or newer, and React 18 or 19 with Vite 5 or newer (tested up to Vite 8), or Next.js 15 or newer with React 19 (App Router or Pages Router, Turbopack or webpack).
- macOS, Linux and Windows 10/11.
- Chrome, Edge, Firefox and Safari.
- Dev only: it runs with `vite dev` or `next dev` and adds nothing to production builds.
- Compare and Undo need a git repository; everything else works without one.
- Next.js: clicking an element gives the exact file and line in Client Components and Server Components. An element whose line can't be read from the dev build is found by its component's name.

<details>
<summary><strong>Keyboard shortcuts</strong></summary>

| Key | Action |
|-----|--------|
| Alt | Inspect on / off |
| Enter | Ask about the selection |
| C | Comment mode (or comment on the selection) |
| B | Add the selection to the batch |
| P | Place: images and video anywhere on the page |
| M | Animate: show how something should move (R plays it) |
| Hold Space (in Inspect) | Talk while you point |
| Delete | Remove the selected placed image, or the chosen element's animation |
| ⌘/Ctrl + C | Copy the selection's context |
| O | Open in your editor |
| ↑ / ↓ | Select parent / child |
| Hold ⌘/Ctrl | Show distances |
| Hold Shift | Click through to the page (in Animate, ⇧-click adds an element) |
| T | Tasks |
| ⌘/Ctrl + Shift + X | Hide / show the dock |
| Esc | Close the innermost thing |

Letter shortcuts only work while Agent Hover is in use, so they never take over your app's own shortcuts.
</details>

<details>
<summary><strong>Privacy and security</strong></summary>

- Everything runs on your machine. The bridge listens on `127.0.0.1` only, checks the page's origin, and requires a per-session token (stored in `.agent-hover/session.json`, which `init` adds to `.gitignore`).
- No telemetry. The only outbound request is a once-a-day update check to the npm registry, with no project data; turn it off with `AGENT_HOVER_NO_UPDATE_CHECK=1` (or the usual `NO_UPDATE_NOTIFIER=1`).
- Page errors (console errors and failed requests since the page loaded) go into prompts so your agent can see what went wrong. Tokens in URLs are hidden. Turn it off in Settings › When you press Send.
- Place sends the file you drop only to your own dev server, which keeps it in `.agent-hover/place/` until your agent copies it into the project.
- Voice uses your browser's speech recognition: on the device when the browser can, otherwise Chrome and Edge send the audio to Google or Microsoft and Safari to Apple (you are told once, before the first use). Agent Hover never receives or stores audio. Turn the mic off in Settings › Voice.
- Undo never runs `git reset`, `clean` or `checkout`; it restores the listed files one by one from the checkpoint.

Details: [SECURITY.md](SECURITY.md) and the [bridge API](docs/bridge-api.md).
</details>

<details>
<summary><strong>Packages</strong></summary>

| Package | |
|---------|--|
| [`agent-hover`](packages/cli) | `npx agent-hover`: init, doctor, MCP config per agent |
| [`claude-plugin`](claude-plugin) | The Claude Code plugin: commands, guides and the bundled server |
| [`@agent-hover/vite`](packages/vite) | Vite plugin |
| [`@agent-hover/next`](packages/next) | Next.js: config wrapper, instrumentation hook, `<AgentHover />` |
| [`@agent-hover/bridge`](packages/bridge) | The local bridge both use (task queue, checkpoints, source lookup) |
| [`@agent-hover/mcp`](packages/mcp) | MCP server your agent talks to |
| [`@agent-hover/overlay`](packages/overlay) | The in-page UI (shadow DOM) |
| [`@agent-hover/core`](packages/core) | Context engine: source parsing, prompt formatting, token counts |
</details>

## Contributing

See [CONTRIBUTING.md](CONTRIBUTING.md). Changes are listed in the [CHANGELOG](CHANGELOG.md).

## License

Apache License 2.0. Copyright 2026 Amarnadh P B. See [LICENSE](LICENSE) and [NOTICE](NOTICE).

Versions 0.2.1 and earlier were released under the MIT License.
