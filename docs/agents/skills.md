# Agent skills

The agent skills this repo relies on are committed in `.agents/skills/`, so every contributor and every agent uses the same version. They come from [`mattpocock/skills`](https://github.com/mattpocock/skills), installed in full: the workflow skills that `AGENTS.md` and `docs/agents/*` assume.

## Tooling

The [`skills`](https://github.com/vercel-labs/skills) CLI, pinned in `devDependencies`, manages them and records each skill's source, commit and content hash in `skills-lock.json`.

Claude Code reads `.claude/skills/` instead, so `skills install` and `skills add` link each skill there (junctions on Windows, symlinks elsewhere). The links are local and gitignored. `skills.config.yaml` limits both commands to these two folders.

Don't edit files in `.agents/skills/` by hand: the next update overwrites them, and their hash stops matching the lock.

## Commands

| Command                              | Does                                                                                              |
| ------------------------------------ | ------------------------------------------------------------------------------------------------- |
| `npm run skills:install`             | Restores the skills from `skills-lock.json` and links them for Claude Code. Run it after cloning. |
| `npm run skills:list`                | Lists the installed skills and their sources.                                                     |
| `npm run skills:check`               | Exits 1 when a skill has an update or was changed locally.                                        |
| `npm run skills:update`              | Updates every installed skill and rewrites the lock. Skills new in the source need `skills:add`.  |
| `npm run skills:add -- <owner/repo>` | Installs every skill from a new source and links it.                                              |
| `npm run skills -- <args>`           | Runs any other `skills` command, such as `remove`.                                                |

## The plugin that duplicates the skills

The `mattpocock-skills` Claude plugin carries the same skills. `.claude/settings.json` turns it off in this repo, under each marketplace it comes from, so Claude lists only the repo's copy, even when the plugin has a skill the copy lacks. An ID that isn't installed on your machine is ignored. Other plugins stay on. If you add a source that a plugin also ships, turn that plugin off too.

## Updates

`.github/workflows/sync-skills.yml` runs `npm run skills:update` every Monday and opens a pull request when anything changed. It fails when the update touched a file outside `.agents/skills/` and `skills-lock.json`, which would mean the CLI wrote to another agent's folder.

GitHub holds the checks on that pull request because a workflow opened it. The owner (`.github/CODEOWNERS`) reads the diff, then approves the workflow runs on the pull request page, and merges once the checks pass.
