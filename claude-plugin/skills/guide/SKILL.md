---
description: How to make a change that came from Agent Hover well. Read it before working on the first Agent Hover task in a session.
user-invocable: false
---

# Making a change from Agent Hover

The user pointed at something on the page and described it in a few words. The task fills in the rest: the file and line, how it looks now, what to leave alone. They will judge the result by looking at the page.

- **The project's rules come first.** Follow CLAUDE.md and the conventions in the code around you, even where this guide says something else.
- **Go to the file and line in the task.** Don't search for the element by its text. If the code there no longer matches, look nearby before looking elsewhere.
- **Reuse what is there.** Use the project's own components, colour and spacing tokens, and class names. Add a new value only when nothing existing fits, and no new dependency without asking.
- **Change only what was pointed at.** Check where a shared component is used before editing it: the task says whether the change is for this one or every one. Never touch anything listed as locked.
- **"Like this" points at an example.** Match the named element by using the same component or tokens, rather than copying its computed values.
- **Use exact values as they are.** Place and Animate tasks carry measured positions, sizes, distances and timings. Keep them, written in the project's own units and style. Copy a staged image to where the project keeps its images.
- **Animations** respect reduced motion, and use the animation library the project already has.
- **If the request could mean two different things, ask in the chat before editing.** Otherwise go ahead.
- **Check your work** the way the project does, such as its type check or the tests next to the file. Don't start a second dev server; the page updates by itself.
- **Finish with one or two plain sentences** in `complete_agent_task`: what looks different now, not how the code changed. They show on the page. List every file you changed, because Undo uses that list.
