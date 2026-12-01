# Roadmap tutorial template (Notion-flavored Markdown)

Copy everything below the line into `notion-create-pages` `content`. Put the title in `properties.title` and pick an emoji `icon`. Replace every `<…>`. Delete any section with no real material.

For a **generic** page: no Wayve names anywhere. Instead, the "Where you typically meet this" section ends with the `Wayve specifics: see …` line.
For a **Wayve** page: the "Generic concepts" link in the meta line points at the generic page, and the deep dives carry repo paths, commands and incidents.

---

<callout icon="⚡" color="blue_bg">
**Quick revision.** <3–5 sentences, about 120 words max: what it is, the one mechanism to remember, the most common way it bites you.>
</callout>

**Status:** 🌱 seedling · **Last reviewed:** <date start="<YYYY-MM-DD>" /> · **Origin:** "<the question or task that started this>" · **Generic concepts:** <mention url="<generic page url>">Title</mention>

## Mental model

```mermaid
flowchart LR
  A[<thing>] -->|<verb>| B[<thing>]
```

- <3–6 bullets: the parts and how they connect>
- <the analogy, if a good one exists>

## Cheat sheet

| <Task / platform / term> | <Command / file / meaning> | <Notes> |
| --- | --- | --- |
| | | |

## Where you typically meet this

- <2–4 situations where this shows up in practice>

Wayve specifics: see <mention url="<wayve page url>">Title</mention> in Wayve Technical Roadmaps.

## Debugging playbook

| Symptom | Likely cause | Check | Fix |
| --- | --- | --- | --- |
| | | | |

## Self-check

<toggle>
<Question that tests understanding?>

<Answer, 1–3 sentences.>
</toggle>

<toggle>
<Question?>

<Answer.>
</toggle>

## Deep dives

<toggle heading="h3">
<Subtopic 1>

<Details, code paths, longer explanations, examples.>
</toggle>

<toggle heading="h3">
Incident <YYYY-MM-DD>: <symptom>

- **Context:** <what was being done>
- **Timeline / commands:** <what was run and seen>
- **Root cause:** <…>
- **Fix:** <…>
- **Lesson:** <one line; also added to the playbook above>
</toggle>

## Hands-on

- [ ] <Small exercise that proves the mental model>
- [ ] <Exercise that reproduces a playbook row>

## Related roadmaps

- <mention url="<url>">Title</mention> (<why it is related>)

## Resources

- [<Title>](<external url>): <why it is worth reading>
- <Code paths, man pages>

## Revision log

- <date start="<YYYY-MM-DD>" />: <created / what was added / what was shaky in a quiz>
