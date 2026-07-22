# Removable example application

`demo-app.ts` exists only to prove that this template can build and distribute
a standalone binary.

For a real application:

1. Put your TypeScript application in `src/`.
2. Set `app.entry` in both settings files, for example to `src/main.ts`.
3. Replace `prepareRelease()` only if your application needs another build system.
4. Audit bundled dependencies and update `THIRD_PARTY_NOTICES.md` plus the
   legal files copied into `dist/<version>/licenses/`.
5. Delete this `example/` directory.

The launcher starts the application without command-line arguments. It provides
optional context through `SHARED_APP_NAME`, `SHARED_APP_VERSION`, and
`SHARED_APP_ENV_FILE` environment variables, which an existing application may
ignore.
