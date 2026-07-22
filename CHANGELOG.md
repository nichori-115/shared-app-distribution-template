# Changelog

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
