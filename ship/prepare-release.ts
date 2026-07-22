import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, rmSync } from "node:fs";
import { join, resolve } from "node:path";
import { copyDefaultLegalFiles } from "./legal.js";
import { validVersion } from "./logic.js";
import { loadSettings } from "./settings.js";

/**
 * Application adapter.
 *
 * Existing applications should replace this function so it builds or copies
 * their standalone files into dist/<version>. Keep the surrounding release,
 * manifest, launcher, cache, and rollback code unchanged. Preserve the legal
 * files required by the actual runtime and application dependencies.
 */
export function prepareRelease(
  repo: string,
  versionArgument: string,
  settingsArgument = "settings.json",
): string {
  const root = resolve(repo);
  const version = validVersion(versionArgument);
  const settingsPath = resolve(root, settingsArgument);
  const settings = loadSettings(settingsPath);
  const source = join(root, settings.app.entry);
  const destination = join(root, "dist", version);
  const executableName =
    process.platform === "win32"
      ? settings.app.windowsExecutable
      : settings.app.nativeExecutable;
  const executable = join(destination, executableName);

  if (!existsSync(source)) {
    throw new Error(`configured application entry does not exist: ${settings.app.entry}`);
  }

  execFileSync(process.execPath, [join(root, "scripts", "assert-sea-runtime.mjs")], {
    cwd: root,
    stdio: "inherit",
  });
  rmSync(destination, { recursive: true, force: true });
  mkdirSync(destination, { recursive: true });
  execFileSync(
    process.execPath,
    [join(root, "scripts", "build-binary.mjs"), source, executable],
    {
      cwd: root,
      stdio: "inherit",
    },
  );
  copyDefaultLegalFiles(root, destination);
  return destination;
}
