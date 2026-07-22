# Third-party notices

This file documents the open-source software used by the unmodified template.
An adopted application must add notices for its own source, dependencies,
assets, fonts, drivers, and other redistributed material.

## Notices packaged with default standalone releases

### Node.js 24.18.0

- Purpose: runtime copied and injected with the application bundle to create
  the standalone executable.
- License: MIT, plus licenses for third-party components included by Node.js.
- Source: https://github.com/nodejs/node/tree/v24.18.0
- Complete terms: `licenses/Node.js-LICENSE.txt` beside each default release.
  The build copies this file from the exact Node executable installation used
  for packaging.

### Shared App Distribution Template

- Purpose: the template is distributed as source, and its member launchers are
  distributed in the shared server's `public/` bundle.
- License: MIT.
- Complete terms: `LICENSE` in the repository and public launcher bundle, and
  an attribution copy at
  `licenses/Shared-App-Distribution-Template-MIT.txt` beside each default release.

## Build and development tools

These direct dependencies build or type-check the default release. They and
their transitive dependencies are not copied into the release directory by the
template:

| Package | Locked version | License |
| --- | ---: | --- |
| TypeScript | 7.0.2 | Apache-2.0 |
| esbuild | 0.28.1 | MIT |
| postject | 1.0.0-alpha.6 | MIT; bundled LIEF is Apache-2.0 |
| `@types/node` | 26.1.1 | MIT |

The exact resolved versions are recorded in `pnpm-lock.yaml`. Their complete
license and notice files are installed with the packages under `node_modules/`.

## Application-specific responsibility

The default esbuild configuration may bundle dependencies imported by the
application entry point. Those dependencies are not covered by this template's
inventory. Before shipping an adopted application:

1. inventory everything included in the standalone binary and release folder;
2. confirm that commercial and internal redistribution is permitted;
3. preserve every required copyright, license, NOTICE, attribution, source
   offer, or modification notice;
4. add the resulting notices to this file or another file in the release; and
5. have the responsible organization perform its own legal or policy review.

If `ship/prepare-release.ts` is replaced or the release no longer contains
Node.js, update these notices to match the actual shipped files.
