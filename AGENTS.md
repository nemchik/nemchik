# Agents

To see pages without a server, run `npm run build`, then `npm run screenshot`.

## Agent skills

### Issue tracker

Issues are tracked in GitHub Issues on `nemchik/nemchik`, via the `gh` CLI. See `docs/agents/issue-tracker.md`.

### Triage labels

The default five triage labels (`needs-triage`, `needs-info`, `ready-for-agent`, `ready-for-human`, `wontfix`). See `docs/agents/triage-labels.md`.

### Domain docs

Single-context: `GLOSSARY.md` and `docs/adr/` at the repo root. See `docs/agents/domain.md`.

### Workflow

ask-matt maps how the skills chain. It is user-invoked, so read it as files rather than calling it: `SKILL.md` and `PHASE-BOUNDARIES.md` in `.agents/skills/ask-matt/`. Read them before the first skill and whenever a skill finishes its job, then end with the next step and the boundary move its tree picks, with the reason. ask-matt lags the skills: before stating what a skill does or skipping a step, read that skill's `SKILL.md`, which wins.

### Skills

Matt Pocock's skills are committed in `.agents/skills/` and managed with `npm run skills:*`. Run `npm run skills:install` after cloning. See `docs/agents/skills.md`.
