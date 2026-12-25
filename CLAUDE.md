## Agent skills

### Issue tracker

Issues and specs live as local markdown files under `.scratch/<feature>/`. See `docs/agents/issue-tracker.md`.

### Triage labels

The five default labels, recorded as a `Status:` line in each issue file. See `docs/agents/triage-labels.md`.

### Domain docs

Single-context: one `GLOSSARY.md` and `docs/adr/` at the repo root. See `docs/agents/domain.md`.

## Completing tickets

After `implement`, a ticket waits for the user's review with its changes uncommitted and its status unchanged. This overrides the commit step in the `implement` skill. It is complete only when the user says the review has passed; an agent's `code-review` does not count. Then:

1. Commit all of the ticket's uncommitted changes.
2. Close the ticket in its tracker:
   - **Markdown file**: set its `Status:` to `done`, commit that change, then push the commits.
   - **GitHub Issues**: push the commits, then close the issue.

Write commit messages in English, in Conventional Commits format. Every ticket commit names its ticket: number and name for a Markdown ticket (`feat: add user registration (01-register)`), issue number for GitHub Issues (`feat: add user registration (#42)`).
