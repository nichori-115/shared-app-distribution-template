import { randomUUID } from "node:crypto";
import { execFileSync } from "node:child_process";
import {
  chmodSync,
  copyFileSync,
  existsSync,
  mkdirSync,
  renameSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { dirname, isAbsolute, join, resolve } from "node:path";
import { gitBranchCheck } from "./logic.js";
import { configuredPath, loadSettings, type Settings } from "./settings.js";

const launcherFiles = ["launch.sh"] as const;
const legalFiles = ["LICENSE", "THIRD_PARTY_NOTICES.md"] as const;
export const windowsLauncherName = "launch.exe";

// The Windows member launcher is a standalone exe built from
// launcher/launcher-win.ts. It is never committed; it is rebuilt on every
// publish, which requires a Windows host (Node SEA does not cross-compile).
export function buildWindowsLauncher(root: string): string {
  if (process.platform !== "win32") {
    throw new Error("the Windows launcher exe must be built on Windows");
  }
  const output = join(root, "build", "launcher", windowsLauncherName);
  execFileSync(process.execPath, [join(root, "scripts", "assert-sea-runtime.mjs")], {
    cwd: root,
    stdio: "inherit",
  });
  execFileSync(
    process.execPath,
    [
      join(root, "scripts", "build-binary.mjs"),
      join(root, "launcher", "launcher-win.ts"),
      output,
    ],
    { cwd: root, stdio: "inherit" },
  );
  return output;
}

function isPortableAbsolutePath(value: string): boolean {
  return (
    isAbsolute(value) ||
    value.startsWith("\\\\") ||
    /^[A-Za-z]:[\\/]/.test(value) ||
    /^%[^%]+%/.test(value)
  );
}

function publicPath(value: string, settingsPath: string): string {
  return isPortableAbsolutePath(value) ? value : resolve(dirname(settingsPath), value);
}

export function publicSettings(settings: Settings, settingsPath: string): Settings {
  return {
    ...settings,
    app: { ...settings.app },
    paths: {
      ...settings.paths,
      sharedServerRoot: publicPath(settings.paths.sharedServerRoot, settingsPath),
      localStoreRoot: publicPath(settings.paths.localStoreRoot, settingsPath),
    },
    release: { ...settings.release },
    copy: { ...settings.copy },
  };
}

function replaceFile(staging: string, destination: string): void {
  try {
    renameSync(staging, destination);
    return;
  } catch (error) {
    if (!existsSync(destination)) throw error;
  }

  const backup = `${destination}.${randomUUID()}.old`;
  renameSync(destination, backup);
  try {
    renameSync(staging, destination);
  } catch (error) {
    renameSync(backup, destination);
    throw error;
  }
  rmSync(backup, { force: true });
}

export function publishLauncherBundle(
  repo: string,
  settingsArgument = "settings.json",
): string {
  const root = resolve(repo);
  const settingsPath = resolve(root, settingsArgument);
  const settings = loadSettings(settingsPath);
  const server = configuredPath(settings.paths.sharedServerRoot, settingsPath);
  const repositoryMimic =
    settings.distributionMode === "mimic" &&
    settingsPath === join(root, "settings.mimic.json") &&
    server === join(root, "mimic-remote");
  if (settings.distributionMode === "mimic" && !repositoryMimic) {
    throw new Error("mimic mode is restricted to this repository's mimic server");
  }
  if (!repositoryMimic) {
    gitBranchCheck(root, settings.release.allowedBranch);
  }
  if (settings.distributionMode === "production" && process.platform !== "win32") {
    throw new Error(
      "production launcher publishing requires Windows: the member launch.exe is built on the publishing host",
    );
  }
  const destination = join(server, "public");
  const suffix = randomUUID();
  const staged: Array<{ staging: string; destination: string }> = [];

  mkdirSync(destination, { recursive: true });
  try {
    for (const name of launcherFiles) {
      const source = join(root, "launcher", name);
      if (!existsSync(source)) {
        throw new Error(`launcher source does not exist: ${source}`);
      }
      const staging = join(destination, `.${name}.${suffix}.tmp`);
      copyFileSync(source, staging);
      staged.push({ staging, destination: join(destination, name) });
    }
    // The mimic acceptance flow runs launch.sh, so a non-Windows mimic publish
    // skips the exe instead of failing.
    if (process.platform === "win32") {
      const exeSource = buildWindowsLauncher(root);
      const staging = join(destination, `.${windowsLauncherName}.${suffix}.tmp`);
      copyFileSync(exeSource, staging);
      staged.push({ staging, destination: join(destination, windowsLauncherName) });
    }
    for (const name of legalFiles) {
      const source = join(root, name);
      if (!existsSync(source)) {
        throw new Error(`legal file does not exist: ${source}`);
      }
      const staging = join(destination, `.${name}.${suffix}.tmp`);
      copyFileSync(source, staging);
      staged.push({ staging, destination: join(destination, name) });
    }

    const settingsStaging = join(destination, `.settings.json.${suffix}.tmp`);
    writeFileSync(
      settingsStaging,
      `${JSON.stringify(publicSettings(settings, settingsPath), null, 2)}\n`,
    );
    loadSettings(settingsStaging);
    staged.push({ staging: settingsStaging, destination: join(destination, "settings.json") });

    // Settings goes last so every published settings file sees a complete launcher bundle.
    for (const file of staged) replaceFile(file.staging, file.destination);
    if (process.platform !== "win32") chmodSync(join(destination, "launch.sh"), 0o755);
  } finally {
    for (const file of staged) rmSync(file.staging, { force: true });
  }

  return destination;
}
