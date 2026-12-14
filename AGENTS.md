# Agent instructions

`@multipliers-dev/savepoints-lite` — instruction-only npm package (router + Notion provider skills). No application runtime in this repo.

## Commands

| Command | Purpose |
| --- | --- |
| `npm test` | Vitest package/skill invariant tests |
| `npm run verify` | Skill tree + `npm pack --dry-run` tarball expectations |
| `npm run validate:plans` | Structural checks for `.cursor/plans/*.plan.md` (`@multipliers-dev/plan-validator`) |
| `npm run verify:git-hooks` | Confirm Husky shims are runnable in this checkout |

## Git hooks

Do not blur hook infrastructure with commit checks or CI.

| Layer | Question | Mechanism |
| --- | --- | --- |
| **1 — Hook availability** | Are Git hooks wired and runnable in *this* checkout? | `prepare-git-hooks.sh`, `verify-git-hooks.sh`, `ensure-hooks.sh`, `husky-shim-repair.sh`, `session-ensure-git-hooks.sh` (`.cursor/hooks/ensure-git-hooks.sh`); `sessionStart` verify/repair/warn |
| **2a — Agent feedback** | Not used | No Prettier / `afterFileEdit` |
| **2b — Commit correctness** | What must pass before a commit lands locally? | `.husky/pre-commit`: `npm test` then `npm run verify` |
| **3 — Authoritative enforcement** | Backstop when local/agent machinery fails? | CI (`npm test`, `npm run verify`; separate **Validate plans** workflow on `.cursor/plans/`) |

An agent must not assume Git hooks are active merely because `core.hooksPath` is configured. After `git worktree add`, run `npm run prepare` (or `npm run verify:git-hooks` after prepare) in the new worktree before committing.

Cloud Agents: committed `.cursor/environment.json` runs `npm ci` (triggers `prepare`) then `sh scripts/cloud-agent-start.sh` (blocking `ENSURE_HOOKS_MODE=wait` until agent-hooks bridge is live). No `cloud-agent-session-path.sh` or install wrappers (no `.nvmrc` pin). Installing the team-harness marketplace plugin does not wire this repo by itself. After merging lifecycle changes, trigger and promote a new environment Build.

Session logging for hub work uses the global **team-harness** Savepoints integration (Cursor User Rules + marketplace plugin), not per-repo `AGENTS.md` activation. Package verification (`npm test`, `npm run verify`) still uses the pinned registry devDependency under `node_modules/` for published-artifact layout checks. Manual behavioral verification: [`skills/savepoints/verification.md`](skills/savepoints/verification.md). Consumer snippet: [`templates/consumer/AGENTS.md.snippet`](templates/consumer/AGENTS.md.snippet).

## Distribution compatibility

Savepoints Lite supports both standalone npm installation and vendored distribution through [Cursor Team Marketplace](https://github.com/multipliers-dev/cursor-team-marketplace) (`multipliers-dev/cursor-team-marketplace`, team-harness plugin).

Architectural changes must preserve both paths:

- Keep canonical behaviour in Savepoints Lite; distribution layers (e.g. [Cursor Team Marketplace](https://github.com/multipliers-dev/cursor-team-marketplace) wrappers) handle integration-specific configuration and paths.
- Do not assume consuming repositories have `node_modules`, npm dependencies, or a Node.js runtime.
- Keep distributed skills, schemas, mappings, and optional executables portable within the vendored package layout.
- Runtime-dependent features must remain optional and fail open.
- Prefer installation-relative paths over consumer-repository-relative paths.

See [`docs/architecture.md`](docs/architecture.md) § Distribution compatibility for the distribution contract.

## Architectural constraints

Principle: [README § Design principle: deterministic capabilities, flexible orchestration](README.md#design-principle-deterministic-capabilities-flexible-orchestration). The package provides the capabilities; consumers own the orchestration.

- Do not bundle vendor-specific orchestration or enforcement in the core package: no hooks, lifecycle integrations, or mandatory execution (including mandatory verification).
- Do not make external orchestration harder. Keep the CLI contract stable and standalone: documented input shapes, JSON output, and exit codes; no Notion calls and no host coupling.
- Low invocation is not a defect. Skipped verification is acceptable; incorrectly performed verification is a tooling or instruction usability concern. Apply this when reviewing audit metrics.
- Scope: this limits what the package enforces. It does not change the session-logging contract an operator opts into through their own activation (User Rules or root `AGENTS.md`); that stays separate, outside the package.

## Discipline

- Pre-commit runs `npm test` and `npm run verify`; do not bypass hooks.
- Keep changes focused; do not add product scaffolding (frameworks, databases, deploy pipelines) unless the task requires it.
- Commit in small, logical steps with clear messages.
