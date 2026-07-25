# Free up `src/` for your own application

## Implemented

This repository is a template for shipping a standalone Node SEA binary to
members without Node.js (immutable releases on a shared server, shell
launchers, one stable channel). The shipping machinery now lives under
`ship/`, and `src/` belongs entirely to the adopting application.

The default adapter reads the application entry from `app.entry`. Obsolete
Node channel-launch commands and the duplicate JSON schema were removed. The
TypeScript settings loader is the runtime source of truth and rejects missing,
unknown, and unsafe fields.

## Adoption story (after the restructure)

1. Put your application code in `src/` with its own entry, e.g. `src/main.ts`.
2. Set `app.entry` to that path in `settings.json` / `settings.mimic.json`,
   and set `app.name` / executables to your app's names.
3. Audit the application dependencies and package their required license and
   NOTICE files with the release.
4. Run `pnpm check`, then `./scripts/mimic-remote-server` as the acceptance
   test for the member-side no-Node workflow.
5. Delete `example/` once your application works.

## Verification

1. Run `pnpm check` from a clean checkout to catch stale paths and type errors.
2. `./scripts/mimic-remote-server` (Node 24.18.0) — end-to-end: build/ship
   v1 and v2, launch via `mimic-remote/public/launch`, rollback promote, cache
   asserts.
3. Confirm no source or command still references `channel-launch`.
4. Smoke-test the consumer story: point `app.entry` at a scratch
   `src/main.ts`, run `./bin/prepare-release <version>` with mimic settings,
   and confirm the binary in `dist/<version>` runs.
