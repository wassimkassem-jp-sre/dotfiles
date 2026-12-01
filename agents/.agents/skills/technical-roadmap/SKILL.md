---
name: technical-roadmap
description: Turn something I just explored (a concept, a system, a debugging session) into a Notion "technical roadmap" tutorial in my personal growth and debugging knowledge base, or revise one I already wrote. Use when I say "add this to my roadmaps", "write a roadmap/tutorial for X", "save what we learned", "make a knowledge-base page", "quiz me on X" or "revise X", or after a long explanation of an unfamiliar topic when I ask to keep it.
---

# Technical roadmap tutorials

A personal knowledge base in Notion, split in two:

| Hub | Notion page | What goes there |
| --- | --- | --- |
| Technical Roadmaps (generic) | `41003da5d69a810d9d2bd32aaac3c7b7` | Concepts true at any company: shells, Kubernetes, migrations, Yocto, networking |
| Wayve Technical Roadmaps (private) | `41e03da5d69a8171be80c7300348498b` | Wayve systems, repo paths, clusters, services, vehicles, internal names, incidents |

**The rule for splitting:** if a sentence would still be true at another company, it goes on the generic page. If it names a Wayve repo path, cluster, service, vehicle, ECU, team, channel, PR or incident, it goes on the Wayve page. Most explorations produce **both**: a generic concept page and a Wayve page that applies it. They link to each other.

Each page is for two uses:
1. **Quick revision**: everything above "Deep dives" can be reread in about two minutes.
2. **Debugging later**: a symptom-first playbook, plus the code paths and commands to check.

Deep detail goes in collapsible `<toggle heading="h3">` blocks, or in subpages when it is long.

## Workflow: adding a tutorial

1. **Gather material from the conversation.** Collect the question that started it, the explanations given, the code paths and commands that were actually read or run, any misconceptions that were corrected, and the errors hit with their fixes. Write down only what was verified. Mark anything inferred as such, or verify it first (read the code, run the command). Never invent internal names, paths or URLs.
2. **Check for existing pages.** Fetch both hubs and scan their child pages. If a page on the topic exists, **update it** (add sections, rows, toggles, a revision-log entry) instead of creating a duplicate. Notion search is a useful second check.
3. **Read the Notion markdown spec** (`notion-fetch` with `notion://docs/notion-flavored-markdown-spec`) if it has not been loaded this session.
4. **Draft from `template.md`** (next to this file). Fill every section that has real material. Delete a section rather than pad it. Keep the Quick revision callout to about 120 words.
5. **Create the generic page first**, under the generic hub, if one is needed. Then create the Wayve page under the Wayve hub, linking to the generic page with a `<mention url="...">`. Then edit the generic page to add a one-line `Wayve specifics: see <mention ...>` pointer in its "Where you typically meet this" section.
6. **Update the hub index.** Child pages are appended to the bottom of their hub automatically.
   - **Generic hub:** add the new page to the "Suggested reading order" list if it belongs in that sequence.
   - **Wayve hub:** tutorials are grouped under `### Vehicles` and `### Cloud services` headings (add a new heading if neither fits). Fetch the hub, then use `update_content` to move the new `<page url=...>` tag under the right heading. Keep every existing `<page>` tag, or the child page is deleted.
7. **Verify.** Fetch each new page once. Check that the toggles rendered, the code blocks are intact, and the mentions resolved. Notion's markdown parser sometimes rewrites text inside code, for example `+ ` becoming a bullet.
8. **Report** the page links and which hub each one went to, plus anything left unverified.

## Workflow: revising a topic ("quiz me on X")

1. Find and fetch the page.
2. Show the Quick revision callout. Then ask the Self-check questions **one at a time**, without revealing the answer, and wait for each reply. Grade briefly and give the answer from the toggle.
3. Afterwards, update the page: set **Last reviewed** to today (date mention), add a revision-log line (what was shaky), and adjust **Status**:
   - 🌱 seedling: first notes
   - 🌿 growing: explained and checked once
   - 🌳 solid: self-check answered cleanly twice
4. If a question exposed a gap, add the missing explanation to the page as well.

## Workflow: logging a debugging session

When something was debugged with my help, and the cause or fix is worth keeping:

- Add a row to the page's **Debugging playbook** table (Symptom | Likely cause | Check | Fix).
- Add an incident toggle under **Deep dives**, titled `Incident <YYYY-MM-DD>: <symptom>`, with the timeline, the commands run, and the root cause. Incidents are almost always Wayve-specific, so they go on the Wayve page.
- If the lesson generalises, add a generic row to the generic page's playbook too.

## Writing rules

- Lead with the mechanism, not the history. Explain the "why" in one sentence before the details.
- Prefer tables for cheat sheets and playbooks, and mermaid `flowchart` blocks for mental models.
- Self-check: 3–6 questions that test understanding, not recall of trivia. Put each question as the toggle title and the answer inside: `<toggle>\nQuestion?\n\nAnswer.\n</toggle>`.
- Put a deep dive in a subpage instead of a toggle when it runs past about 600 words, or has its own diagrams and exercises.
- Use `<mention url="...">` for links to other Notion pages, and `<date start="YYYY-MM-DD" />` for dates. (`<mention-page>` is legacy.)
- Use plain Markdown links for external resources only.
- Keep the generic hub free of Wayve names. Wayve pages are private; do not move them under a shared parent unless asked.
- The house style is plain, active voice; no "Note:" or "Important:" labels; tables over prose for comparisons.
