---
name: ship-shared-app
description: Build, adapt, validate, and ship this repository's shared desktop application through immutable releases and one stable channel. Use when changing settings, ship/prepare-release.ts, the public member launcher bundle, release CLI, cache behavior, Git hooks, the local mimic server, rollback behavior, or when merging a local branch into main and shipping it.
---

# Ship Shared App

Read `settings.json` before changing or running the production release flow.
Read `settings.mimic.json` before changing or running the local validation flow.
Use [settings.md](references/settings.md) for field rules.

## Adopt an existing app

1. Put the application in `src/` and set `app.entry` in both settings files.
2. Keep the default `prepareRelease()` for a TypeScript/Node SEA application,
   or replace it for another build system.
3. Make the adapter write the complete standalone app to `dist/<version>`.
4. Keep the configured executable filename in that directory.
5. Preserve and update `THIRD_PARTY_NOTICES.md` and the applicable files under
   `licenses/` for everything actually redistributed.
6. Keep `app` and `paths.remoteEnvironmentFile` identical in production and
   mimic settings.
7. Provision the production remote environment file; it may be empty.
8. Delete `example/` after the real adapter works.
9. Keep `tests/`; they test the distributor contract, not the example app.

Do not require member PCs to have Node.js.
Do not pass application-specific command-line arguments from the generic
launcher. Use the optional `SHARED_APP_*` environment context if needed.
The launcher exports `SHARED_APP_MODE` (`mimic` for local development testing,
`production` for members); keep environment-specific values in each
environment's remote `.env`, not in code or settings.

Develop and test on a development branch with the mimic flow. Only the allowed
branch ships versioned production releases.

## Validate locally

1. Run `pnpm check`.
2. Run `./scripts/mimic-remote-server`.
3. Confirm `mimic-remote/public` contains the self-contained member bundle.
4. Confirm that versions 1.0.0 and 2.0.0 were installed.
5. Confirm that stable rollback reused cached version 1.0.0.
6. Confirm each release contains `THIRD_PARTY_NOTICES.md`, the exact Node
   license, and the template MIT attribution, and that the public launcher
   bundle contains `LICENSE` and `THIRD_PARTY_NOTICES.md`.
7. Confirm that generated mimic contents remain ignored and both `.gitkeep` files remain tracked.

Treat the mimic as the acceptance test for the member-side no-Node workflow.
Run `mimic-remote/public/launch`, not a repository source file.
Use the exact SEA build runtime declared by `package.json` and `.nvmrc`.

## Ship

1. Confirm `settings.json` contains the intended application and production paths.
2. Confirm the worktree is clean.
3. Run `bin/release LOCAL_SOURCE_BRANCH` to merge that branch into the configured
   allowed branch and ship, or run `bin/release` while already on the allowed branch.
   Add `--bump major|minor|patch` to commit a `package.json` version bump on the
   allowed branch before the release checks run.
4. On Windows, use `bin\release.cmd`.
5. Report the commit, tag, binary path, public launcher path, stable pointer, and
   verification results.

After a successful release the command switches back to the source branch;
after a failure it stays on the allowed branch so `bin/release` can resume.

Invoking `release` is explicit shipping approval. It must never fetch, pull,
push, delete a branch, or ship after a merge conflict.

The member launcher is a standalone binary built by launcher publishing for
the publishing host's platform (`launch.exe` on Windows, `launch` on
macOS/Linux) and is never committed, so publishing the production launcher
bundle requires Windows. A non-Windows mimic publish builds and validates the
native `launch` binary.

Never ship from another branch.
Never overwrite an existing release directory.
Never commit the remote `.env`, built binaries, manifests, or member caches.
If an immutable release was published but promotion failed, keep its tag and
rerun `bin/release` to verify and resume it.
For rollback, run
`bin/ship promote VERSION --settings settings.json --channel stable` from a
clean allowed branch.

## Preserve the optional Git decision

`scripts/install-hooks` sets `core.hooksPath` to `.githooks`.

- `prepare-commit-msg` prompts only for an interactive allowed-branch commit.
- A yes answer appends the exact `Ship: yes` trailer and creates a one-commit
  approval marker under Git metadata.
- `post-commit` ships only when both the marker and trailer are present.
- Development branches and noninteractive commits never ship.
- `pre-push` checks that pushed release tags still have a local release binary.

Do not infer shipping approval from a noninteractive commit.

## Preserve the member experience

Publish launchers and sanitized settings to `<sharedServerRoot>/public`.
Keep the member workflow to double-clicking that public `launch.exe`.
Always read `channels/stable.txt`; do not expose channel or version selection.
Run only a verified local cached binary.
Repair a corrupted cached version by recopying the verified remote release.
Keep older cached versions invisible and available for administrator rollback.
