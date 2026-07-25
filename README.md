# Shared App Distribution Template

This TypeScript template distributes an existing desktop application through a
shared file server. Members always get the administrator-selected stable
version. They do not need Node.js, Git, or release knowledge.

The member instruction is one sentence:

> Open `\\server\shared-apps\public\launch.exe`.

The launcher verifies the release, copies it into the member's local cache, and
starts the local copy. It never runs the application from the shared server.

## Responsibility boundary

This repository is a distribution wrapper, not a business-application
framework. A graphical interface is optional.

- The application team owns producing the complete `dist/<version>` artifact
  through `ship/prepare-release.ts`: binary, runtime files, and
  application-specific legal notices.
- The business binary owns inputs, business rules, data access, user
  interaction, outputs, business logs, errors, and exit codes.
- After the adapter returns, this template owns immutable publication, stable
  selection, hash verification, local caching, repair, rollback, and starting
  the verified binary.
- The shared-server administrator owns access control, backups, availability,
  storage policy, and preventing members from modifying published releases.

The template's runtime responsibility ends when the verified local executable
starts. Business-specific arguments and decisions belong inside the binary,
not the generic launcher.

## Release status

Version 0.3.0 is the initial feedback release. The macOS standalone build,
member launcher, fresh-repository adoption, upgrade, rollback, and cache repair
have been verified. The Windows member launcher is a standalone `launch.exe`
built with Node SEA during publishing; real Windows packaging and member launch
remain field-validation items because the project currently has no Windows test
machine. See [CHANGELOG.md](CHANGELOG.md).

## Try it locally (macOS/Linux)

Developers need Node 24.18.0 LTS and pnpm for the included standalone-binary
demo.

```sh
pnpm install
./scripts/mimic-remote-server
```

The acceptance script:

1. creates a local shared server under `mimic-remote/`;
2. publishes the real member bundle under `mimic-remote/public/`;
3. ships standalone versions 1.0.0 and 2.0.0;
4. launches both without Node in the member path;
5. rolls stable back to the already cached 1.0.0;
6. confirms rollback did not copy 1.0.0 again.

Afterward, the member entry point for the mimic is:

```sh
./mimic-remote/public/launch
```

## Adopt it for an existing application

The removable boundary is deliberate:

| Path | What to do |
| --- | --- |
| `example/` | Delete after connecting your real application. |
| `ship/prepare-release.ts` | Default TypeScript-to-binary adapter; replace it for another build system. |
| `src/` | Reserved for your application; the distributor does not occupy it. |
| `tests/` | Keep. These test the distributor, not the example app. |
| `mimic-remote/*` | Generated shared-server state. Keep only `.gitkeep`. |
| `mimic-user-cache/*` | Generated member-cache state. Keep only `.gitkeep`. |

To adopt the template:

1. Put your application in `src/`, for example `src/main.ts`.
2. Edit `settings.json`: set `app.entry` to your entry file and configure the
   application name and executable filenames. Then copy the same `app` and
   `paths.remoteEnvironmentFile` values into `settings.mimic.json`. Keep the
   mimic mode and local mimic roots unchanged.
3. Create the production environment file at the configured shared-server
   location. It may be empty, but it must exist before stable can change.
4. Keep the default `prepareRelease()` for a TypeScript/Node SEA application.
   For another build system, replace it with an adapter that creates
   `dist/<version>` containing the configured executable and runtime files.
5. Audit the application dependencies, update `THIRD_PARTY_NOTICES.md`, and
   extend the adapter/legal-copy step to place every required notice under
   `dist/<version>/licenses/`.
6. Run `pnpm check` and `./scripts/mimic-remote-server`.
7. Delete `example/` and the optional `bin/build-demo*` aliases.
8. Keep `tests/`, the launchers, release code, hooks, and mimic validation.

Do not add a broad "remove demo" script. A clearly isolated `example/`
directory is safer: deletion cannot accidentally remove distributor tests.

The launcher passes no command-line arguments to your app. It sets four
context environment variables that existing applications may ignore:

- `SHARED_APP_NAME`
- `SHARED_APP_VERSION`
- `SHARED_APP_ENV_FILE`
- `SHARED_APP_MODE` — `mimic` for a local development/test launch, `production`
  for members. Branch on it for development-only behavior, and keep
  environment-specific values in the remote `.env`: the mimic server's `.env`
  carries development values, the production share's `.env` carries production
  values.

## Configure it

`settings.json` is the production source:

```json
{
  "distributionMode": "production",
  "app": {
    "name": "MyApp",
    "entry": "example/demo-app.ts",
    "windowsExecutable": "MyApp.exe",
    "nativeExecutable": "MyApp"
  },
  "paths": {
    "sharedServerRoot": "\\\\server\\shared-apps",
    "localStoreRoot": "%LOCALAPPDATA%",
    "remoteEnvironmentFile": "config\\.env"
  },
  "release": {
    "allowedBranch": "main"
  },
  "copy": {
    "retryCount": 2,
    "retryWaitSeconds": 1
  }
}
```

The TypeScript settings loader rejects missing, unknown, and unsafe fields.
Do not put secrets in settings. Keep the environment file only at
`<sharedServerRoot>/<app.name>/<remoteEnvironmentFile>`; it is never copied into
the member cache. The file may be empty, but a release refuses to change stable
until it exists as a regular file.

The generated server layout is:

```text
<sharedServerRoot>/
├── public/
│   ├── launch.exe   (Windows publish) or launch   (macOS/Linux publish)
│   ├── settings.json
│   ├── LICENSE
│   └── THIRD_PARTY_NOTICES.md
└── <app.name>/
    ├── channels/stable.txt
    ├── config/.env
    └── releases/<version>/
        ├── manifest.json
        ├── manifest.sha256
        ├── THIRD_PARTY_NOTICES.md
        ├── licenses/
        │   ├── Node.js-LICENSE.txt
        │   └── Shared-App-Distribution-Template-MIT.txt
        └── <standalone application files>
```

The cache is
`<localStoreRoot>/<app.name>/versions/<version>`. Old versions stay cached but
members cannot select them.

## Release: one command

From a clean feature branch, pass its local branch name:

```sh
./bin/release feature-name
```

On Windows:

```bat
bin\release.cmd feature-name
```

The command switches to the configured allowed branch, merges the feature
branch, runs tests, builds the standalone release, creates a Git tag, publishes
the immutable release and public launcher bundle, then updates stable. After a
successful release it switches back to the source branch, so day-to-day editing
continues on the development branch, not on the allowed branch.

To raise the release version while shipping, add `--bump`:

```sh
./bin/release feature-name --bump minor
```

`--bump major|minor|patch` commits a `package.json` version bump on the allowed
branch before the release checks run, so only shipped `main` commits carry new
version numbers; development branches never bump.

To ship the current clean main commit without merging:

```sh
./bin/release
```

Running `release` is the shipping decision. A merge conflict stops before any
tag, binary, launcher, or stable pointer is published. The command does not
fetch, pull, push, or delete the feature branch.

The included SEA adapter builds the current platform only. Run production
Windows releases on Windows to create `MyApp.exe`; a macOS run does not
cross-compile a Windows binary. A Windows UNC or drive path is rejected on
macOS/Linux instead of being mistaken for a local folder; use a mounted POSIX
path there. Publishing the production launcher bundle also requires Windows,
because the member `launch.exe` is built on the publishing host and is never
committed to the repository.

## Roll back stable

From a clean main branch, point stable to an older verified release:

```sh
pnpm build
./bin/ship promote VERSION --settings settings.json --channel stable
```

On Windows, use `bin\ship.cmd` for the second command. Rollback does not rebuild
or overwrite anything; members reuse the older cached version when available.

## Optional Git commit prompt

Enable the repository hooks once:

```sh
./scripts/install-hooks
```

The hooks in `.githooks/` work like this:

- `prepare-commit-msg` asks "Ship?" only for an interactive commit on the
  configured allowed branch.
- Answering yes adds the exact trailer `Ship: yes` and a one-commit approval
  marker under Git's private metadata.
- `post-commit` requires both before it runs the same release command.
- Development branches never ask and never ship.
- Noninteractive commits, cherry-picks, and reused messages cannot inherit an
  old `Ship: yes` decision.
- `pre-push` checks release tags against the local binary without requiring
  the pushing computer to mount the shared server.

Git for Windows runs these hook files through its bundled shell. The committed
`bin/*.cmd` files provide equivalent Windows developer commands.

## Member workflow

Publish or shortcut this file:

```text
<sharedServerRoot>\public\launch.exe
```

Members only double-click it. The standalone Windows launcher resolves every
path from its own location — not the working directory — so launching directly
from a UNC share works. It:

1. reads `channels/stable.txt`;
2. verifies the remote SHA-256 manifest;
3. copies a missing version through a temporary directory;
4. verifies the local copy;
5. starts the local executable.

Simultaneous launches coordinate through an on-disk installation lock with
stale-owner detection, on Windows and macOS/Linux alike. A cached stable
version is reused. If its hashes fail, the launcher removes and recopies it
once. Rollback only changes `stable.txt`; the launcher reuses an older
verified cache.

The macOS/Linux launcher is the same standalone binary published as `launch`;
it runs the application in the foreground so output and exit codes reach the
caller, matching the former shell launcher. Windows-only expressions such as
`%LOCALAPPDATA%` are rejected on POSIX as undefined environment variables;
configure an absolute local cache path on those platforms.
Release verification ignores `.DS_Store`, but every other unlisted file
invalidates the release or cache.

Hashes detect incomplete copies and corruption. They assume the shared server
and its manifest are trusted. If server tampering is part of your threat model,
sign the application and verify its signature too.

## License and open-source compliance

The distribution template source and launchers are available under the
[MIT License](LICENSE). That license applies to this template only. It does not
automatically license an adopter's business code, data, assets, or complete
application binary.

The default SEA release contains a copy of Node.js 24.18.0 LTS. During packaging,
the adapter copies the complete license file from the exact Node installation
used to build the executable into:

```text
dist/<version>/licenses/Node.js-LICENSE.txt
```

That Node file includes licenses and required notices for third-party
components bundled with Node. The release also includes this template's MIT
terms and [third-party inventory](THIRD_PARTY_NOTICES.md). The public launcher
bundle includes the template license and notices as well.

The locked default toolchain is:

| Component | Version | License | Shipped in the default release |
| --- | ---: | --- | --- |
| Node.js | 24.18.0 LTS | MIT plus bundled third-party terms | Yes |
| TypeScript | 7.0.2 | Apache-2.0 | No; build tool |
| esbuild | 0.28.1 | MIT | No; build tool |
| postject | 1.0.0-alpha.6 | MIT; bundled LIEF is Apache-2.0 | No; build tool |
| `@types/node` | 26.1.1 | MIT | No; development types |

This establishes the template's default OSS baseline; it is not a blanket
legal-compliance guarantee for an adopted application. esbuild can bundle
packages imported by `app.entry`. The adopting team must inventory those
packages and every other redistributed file, confirm the permitted use, and
preserve any required licenses, NOTICE files, attributions, source offers, and
modification notices. If the adapter or runtime changes, update the packaged
notices to match the actual release.

## Repository agent support

The repository-local skill is `.agents/skills/ship-shared-app`.
`.claude/skills` is a symlink to `.agents/skills`, so both harness layouts read
the same skill without copied company-specific configuration.
