# Taskify Ongoing Features (`features/`)

This directory holds **all new ongoing and in-development features** so active work stays isolated, discoverable, testable, and tracked separately from stable core code until ready to ship.

> `features/registry.json`, `features/STATUS.md`, and `features/index.ts` are **auto-generated**. Do not edit them manually — run `npm run features:sync` (also triggered automatically before `dev`, `test`, `build`, and via `.githooks/pre-commit`).

## Quick Commands

| Command | Action |
| :--- | :--- |
| `npm run feature:new -- <slug> --name "Title" --summary "..."` | Scaffolds `features/<slug>/` from `_template/`, updates manifests, and appends an `In Progress` entry to `PROJECT_LEDGER.md` (when present locally). |
| `npm run feature:status -- <slug> <status>` | Moves a feature between `draft`, `in-progress`, `ready`, `shipped`, or `archived`, regenerates manifests, and logs the update in `PROJECT_LEDGER.md`. |
| `npm run features:sync` | Scans `features/*` and regenerates `registry.json`, `STATUS.md`, and `index.ts`. |
| `npm run features:check` | Read-only CI validator verifying every `feature.json` and ensuring generated files are in sync. |
| `npm run features:test` | Runs every `features/<slug>/feature.test.mjs` test suite via Node's test runner. |

## Feature Lifecycle

1. `draft` — Idea or specification under review (`SPEC.md`).
2. `in-progress` — Actively being implemented and tested.
3. `ready` — Implemented and verified; waiting to be wired/promoted into release.
4. `shipped` — Merged into production app experience.
5. `archived` — Superseded or paused; retained for reference.

## Directory Layout

```text
features/
├── README.md            # This guide
├── STATUS.md            # Auto-generated live status table (read by AI agents & devs)
├── registry.json        # Auto-generated JSON registry of all features
├── index.ts             # Auto-generated TypeScript index (`@features`)
├── _template/           # Blueprint copied by `npm run feature:new`
│   ├── feature.json
│   ├── SPEC.md
│   ├── index.ts
│   └── feature.test.mjs
└── <feature-slug>/      # One self-contained folder per ongoing feature
```

## Importing from App Code

Both TypeScript (`tsconfig.json`) and Vite (`vite.config.ts`) expose the `@features/*` alias:

```ts
import { ACTIVE_FEATURES, getFeatureById } from '@features';
```

See [`STATUS.md`](./STATUS.md) for current ongoing work.
