# Settings

`settings.json` is the production source. `settings.mimic.json` is the committed
zero-setup local example.

Keep `app` and `paths.remoteEnvironmentFile` identical in both files. Only the
distribution mode and server/cache roots should differ for the mimic.

- `distributionMode`: `production` or `mimic`; only mimic permits Git-check
  bypass. The launcher exports it to the application as `SHARED_APP_MODE`.
- `app.name`: Safe directory and application name.
- `app.entry`: Safe repository-relative TypeScript entry file used by the default adapter.
- `app.windowsExecutable`: Standalone Windows binary filename.
- `app.nativeExecutable`: Standalone macOS/Linux binary filename.
- `paths.sharedServerRoot`: Parent directory containing the application folder.
- `paths.localStoreRoot`: Parent directory for the per-user application cache.
- `paths.remoteEnvironmentFile`: Relative path inside the remote application folder.
- `release.allowedBranch`: The only Git branch allowed to ship.
- `copy.retryCount`: Launcher copy retry count.
- `copy.retryWaitSeconds`: Delay between launcher copy retries.

Stable is intentionally not configurable. Member launchers always read
`channels/stable.txt`.

Do not put secrets in either settings file. Keep `.env` only in the shared
server's application configuration directory. The configured file may be
empty, but it must exist as a regular file before a channel can be promoted.

Use UNC or drive-letter roots only on Windows. On macOS/Linux, use an absolute
mounted path. Undefined `%ENVIRONMENT_VARIABLE%` expressions are rejected.

`bin/publish-launchers` writes a sanitized copy to
`<sharedServerRoot>/public/settings.json`. It resolves relative mimic roots to
absolute paths and preserves member-side expressions such as `%LOCALAPPDATA%`.
The launcher expands those expressions on Windows. On macOS/Linux they are
undefined and rejected; configure an absolute local cache path for those
platforms.
