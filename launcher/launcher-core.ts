import { randomUUID } from "node:crypto";
import {
  cpSync,
  existsSync,
  mkdirSync,
  readFileSync,
  renameSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { join } from "node:path";
import { validVersion, verify } from "../ship/logic.js";
import { configuredPath, loadSettings, type Settings } from "../ship/settings.js";

export interface LauncherIo {
  log(message: string): void;
  sleep(seconds: number): void;
  start(executable: string, workingDirectory: string, environment: Record<string, string>): void;
}

const lockAttempts = 300;
const lockPollSeconds = 0.2;

export function sleepSync(seconds: number): void {
  Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, seconds * 1000);
}

function isValidRelease(directory: string, executable: string): boolean {
  if (!existsSync(executable)) return false;
  try {
    verify(directory);
    return true;
  } catch {
    return false;
  }
}

function lockOwnerIsAlive(lock: string): boolean {
  let owner: string;
  try {
    owner = readFileSync(join(lock, "owner"), "utf8").split(/\r?\n/, 1)[0] ?? "";
  } catch {
    // The owner file is not written yet or the lock vanished; treat it as live.
    return true;
  }
  if (!/^[0-9]+$/.test(owner)) return true;
  try {
    process.kill(Number(owner), 0);
    return true;
  } catch {
    return false;
  }
}

export function quarantineInstallLock(lock: string): string | undefined {
  const quarantine = `${lock}.stale.${randomUUID()}`;
  try {
    // Renaming is atomic on the lock's filesystem. Once this succeeds, another
    // waiter can create a new lock without that replacement being removed by
    // the process cleaning up this stale lock.
    renameSync(lock, quarantine);
    return quarantine;
  } catch {
    // The lock vanished or another waiter claimed it first.
    return undefined;
  }
}

function acquireInstallLock(lock: string, io: LauncherIo): void {
  for (let attempt = 0; attempt < lockAttempts; attempt += 1) {
    try {
      mkdirSync(lock);
      writeFileSync(join(lock, "owner"), `${process.pid}\n`);
      return;
    } catch {
      if (!lockOwnerIsAlive(lock)) {
        const quarantine = quarantineInstallLock(lock);
        if (quarantine !== undefined) {
          rmSync(quarantine, { recursive: true, force: true });
        }
        continue;
      }
      io.sleep(lockPollSeconds);
    }
  }
  throw new Error("timed out waiting for another installation");
}

function installRelease(remoteRelease: string, localRelease: string, settings: Settings): void {
  const temporary = `${localRelease}.tmp.${process.pid}.${Date.now().toString(36)}`;
  for (let attempt = 0; ; attempt += 1) {
    try {
      rmSync(localRelease, { recursive: true, force: true });
      rmSync(temporary, { recursive: true, force: true });
      mkdirSync(temporary, { recursive: true });
      cpSync(remoteRelease, temporary, { recursive: true });
      verify(temporary);
      renameSync(temporary, localRelease);
      return;
    } catch (error) {
      rmSync(temporary, { recursive: true, force: true });
      if (attempt >= settings.copy.retryCount) throw error;
      sleepSync(settings.copy.retryWaitSeconds);
    }
  }
}

export function launch(settingsPath: string, io: LauncherIo): void {
  const settings = loadSettings(settingsPath);
  const server = configuredPath(settings.paths.sharedServerRoot, settingsPath);
  const cache = configuredPath(settings.paths.localStoreRoot, settingsPath);
  const app = settings.app.name;
  const executableName =
    process.platform === "win32"
      ? settings.app.windowsExecutable
      : settings.app.nativeExecutable;

  const remoteApp = join(server, app);
  const channelFile = join(remoteApp, "channels", "stable.txt");
  if (!existsSync(channelFile)) {
    throw new Error(`channel was not found: ${channelFile}`);
  }
  const version = validVersion(
    readFileSync(channelFile, "utf8").split(/\r?\n/, 1)[0] ?? "",
  );

  const remoteRelease = join(remoteApp, "releases", version);
  const localApp = join(cache, app);
  const localRelease = join(localApp, "versions", version);
  const localExecutable = join(localRelease, executableName);
  verify(remoteRelease);

  if (isValidRelease(localRelease, localExecutable)) {
    io.log(`using cached ${app} ${version}`);
  } else {
    if (existsSync(localRelease)) {
      io.log(`cached ${app} ${version} is invalid; installing it again`);
    }
    mkdirSync(join(localApp, "versions"), { recursive: true });
    const lock = `${localRelease}.installing`;
    acquireInstallLock(lock, io);
    try {
      if (!isValidRelease(localRelease, localExecutable)) {
        installRelease(remoteRelease, localRelease, settings);
        io.log(`installed ${app} ${version}`);
      }
    } finally {
      rmSync(lock, { recursive: true, force: true });
    }
  }
  verify(localRelease);
  if (!existsSync(localExecutable)) {
    throw new Error(`release executable was not found: ${localExecutable}`);
  }

  writeFileSync(join(localApp, "current.txt"), `${version}\n`);
  const environmentFile = join(remoteApp, settings.paths.remoteEnvironmentFile);
  if (!existsSync(environmentFile)) {
    throw new Error(`configuration was not found: ${environmentFile}`);
  }

  io.log(`starting ${app} ${version} from ${localExecutable}`);
  io.start(localExecutable, localRelease, {
    SHARED_APP_ENV_FILE: environmentFile,
    SHARED_APP_VERSION: version,
    SHARED_APP_NAME: app,
    SHARED_APP_MODE: settings.distributionMode,
  });
}
