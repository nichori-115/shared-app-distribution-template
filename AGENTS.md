# Agent Guide

## Branch policy

- Edit and build-test on a development branch (for example `dev`). Never edit
  directly on `main`; `main` only receives merges through `bin/release`.
- Development builds are validated with the local mimic flow
  (`./scripts/mimic-remote-server`, `settings.mimic.json`). They are not the
  official release.
- Only `main` ships versioned production releases:
  `./bin/release dev --bump minor` (or `major`/`patch`) merges the branch into
  `main`, bumps the version, tests, builds, publishes, updates stable, and
  switches back to the development branch.

## Environment switching

There is no separate dev channel. The environment is carried by two existing
pieces:

- `SHARED_APP_MODE` — set by every launcher from `distributionMode`:
  `mimic` during local development testing, `production` for members.
- The remote `.env` (`<sharedServerRoot>/<app>/config/.env`) — the mimic
  server's copy holds development values; the production share's copy holds
  production values. Secrets and environment-specific settings go there, never
  into `settings*.json` or code.

See `.agents/skills/ship-shared-app/SKILL.md` for the full shipping rules.
