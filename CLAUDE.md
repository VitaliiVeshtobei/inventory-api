## Agent skills

### Issue tracker

Issues and specs live as local markdown files under `.scratch/<feature>/`. See `docs/agents/issue-tracker.md`.

### Triage labels

The five default labels, recorded as a `Status:` line in each issue file. See `docs/agents/triage-labels.md`.

### Domain docs

Single-context: one `GLOSSARY.md` and `docs/adr/` at the repo root. See `docs/agents/domain.md`.

## Finished specs

Treat the code, `GLOSSARY.md` and `docs/adr/` as the source of truth for finished work. Leave finished specs and tickets in `.scratch/` unopened unless the user asks for one or names it.

- A ticket is finished when its `Status:` is `done`.
- A spec is finished when all its tickets are `done`, whatever its own `Status:` says.

Check statuses with `grep -rn "Status:" .scratch` instead of opening the files.

## Completing tickets

After `implement`, a ticket waits for the user's review with its changes uncommitted and its status unchanged. This overrides the commit step in the `implement` skill. It is complete only when the user says the review has passed; an agent's `code-review` does not count. Then:

1. Commit all of the ticket's uncommitted changes.
2. Close the ticket in its tracker:
   - **Markdown file**: set its `Status:` to `done`, commit that change, then push the commits.
   - **GitHub Issues**: push the commits, then close the issue.

Write commit messages in English, in Conventional Commits format. Every ticket commit names its ticket: number and name for a Markdown ticket (`feat: add user registration (01-register)`), issue number for GitHub Issues (`feat: add user registration (#42)`).

### Exception: `implement-spec`

`implement-spec` commits before the user's review, but only on its integration branch and ticket branches:

- Each ticket gets at least one commit of its own that names the ticket, in the format above. Fixes from the final `code-review` go in separate commits.
- Ticket statuses stay unchanged, and nothing is merged into `main` or pushed, until the user says the review of the integration branch has passed. This overrides the ticket-closing step in the skill.
- After the review has passed, set every ticket's `Status:` to `done`, commit that change, merge the integration branch into `main`, then push.
