# Changelog

## Unreleased

### Changed

- The Windows member launcher is now a standalone `launch.exe` built from
  `launcher/launcher-win.ts` with Node SEA during launcher publishing. It
  resolves every path from its own location, so double-clicking it directly on
  a UNC share works. `launch.cmd` and `launcher.ps1` were removed; the exe is
  never committed, so publishing the production launcher bundle requires
  Windows.
- The macOS/Linux member launcher is also a standalone binary now, published
  as `launch` from the same `launcher/launcher-main.ts` entry; `launch.sh` was
  removed. On POSIX the launcher runs the application in the foreground like
  the former `exec`, so output and exit codes reach the caller. The mimic
  acceptance flow builds and runs the native `launch` binary and no longer
  needs macOS-only tooling, so it also runs on Linux.
- Simultaneous Windows launches now coordinate through the same on-disk
  installation lock with stale-owner detection as the macOS/Linux launcher,
  replacing the named mutex.
- Launchers export `SHARED_APP_MODE` (`mimic` or `production`, from
  `distributionMode`) so applications can distinguish a development test launch
  from the official release. Environment-specific values belong in each
  environment's remote `.env`.
- `bin/release` accepts `--bump major|minor|patch` to commit a `package.json`
  version bump on the allowed branch before the release checks run, and
  switches back to the source branch after a successful release.

## 0.3.0 - 2026-07-21

Initial feedback release of the shared-app distribution template.

### Included

- TypeScript release tooling for standalone business-application binaries.
- Main-only immutable releases with one administrator-controlled stable channel.
- Public Windows and macOS/Linux launchers with verified local caching.
- Local mimic server covering install, upgrade, rollback, and cache repair.
- Git release CLI, optional commit hooks, Windows command wrappers, and agent skill.
- MIT licensing, third-party inventory, and packaged Node.js license notices.
- Node.js 24.18.0 LTS single-executable packaging.

### Validation status

- macOS standalone build and full member workflow: verified.
- Distributor contract tests: verified.
- Fresh-repository adoption and feature-to-main release: verified on macOS.
- Windows PowerShell launcher and `.exe` packaging: implemented and statically
  checked, but awaiting field validation on a real Windows machine.

Feedback from an actual Windows deployment should be treated as release input
for the next version.
