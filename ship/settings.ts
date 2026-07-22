import { readFileSync, statSync } from "node:fs";
import { dirname, isAbsolute, join, resolve } from "node:path";

export interface Settings {
  distributionMode: "production" | "mimic";
  app: {
    name: string;
    entry: string;
    windowsExecutable: string;
    nativeExecutable: string;
  };
  paths: {
    sharedServerRoot: string;
    localStoreRoot: string;
    remoteEnvironmentFile: string;
  };
  release: {
    allowedBranch: string;
  };
  copy: {
    retryCount: number;
    retryWaitSeconds: number;
  };
}

const safeName = /^[A-Za-z0-9][A-Za-z0-9._-]*$/;
const safeBranch = /^[A-Za-z0-9][A-Za-z0-9._/-]*$/;

function object(value: unknown, name: string): Record<string, unknown> {
  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    throw new Error(`${name} must be an object`);
  }
  return value as Record<string, unknown>;
}

function keys(value: Record<string, unknown>, allowed: string[], name: string): void {
  const unexpected = Object.keys(value).filter((key) => !allowed.includes(key));
  if (unexpected.length > 0) {
    throw new Error(`${name} contains unsupported settings: ${unexpected.join(", ")}`);
  }
}

function string(value: unknown, name: string): string {
  if (typeof value !== "string" || value.trim().length === 0) {
    throw new Error(`${name} must be a non-empty string`);
  }
  return value;
}

function integer(value: unknown, name: string, minimum: number, maximum: number): number {
  if (!Number.isInteger(value) || (value as number) < minimum || (value as number) > maximum) {
    throw new Error(`${name} must be an integer from ${minimum} to ${maximum}`);
  }
  return value as number;
}

function relativeFile(value: unknown, name: string): string {
  const path = string(value, name);
  const normalized = path.replaceAll("\\", "/");
  if (
    normalized.startsWith("/") ||
    normalized === ".." ||
    normalized.startsWith("../") ||
    normalized.includes("/../")
  ) {
    throw new Error(`${name} must be a safe relative path`);
  }
  return path;
}

export function validateSettings(value: unknown): Settings {
  const root = object(value, "settings");
  const app = object(root.app, "app");
  const paths = object(root.paths, "paths");
  const release = object(root.release, "release");
  const copy = object(root.copy, "copy");
  keys(
    root,
    ["distributionMode", "app", "paths", "release", "copy"],
    "settings",
  );
  keys(app, ["name", "entry", "windowsExecutable", "nativeExecutable"], "app");
  keys(
    paths,
    ["sharedServerRoot", "localStoreRoot", "remoteEnvironmentFile"],
    "paths",
  );
  keys(release, ["allowedBranch"], "release");
  keys(copy, ["retryCount", "retryWaitSeconds"], "copy");
  const name = string(app.name, "app.name");
  const entry = relativeFile(app.entry, "app.entry");
  const windowsExecutable = string(app.windowsExecutable, "app.windowsExecutable");
  const nativeExecutable = string(app.nativeExecutable, "app.nativeExecutable");
  const allowedBranch = string(release.allowedBranch, "release.allowedBranch");
  const distributionMode = string(root.distributionMode, "distributionMode");

  if (!safeName.test(name)) throw new Error("app.name contains unsafe characters");
  if (!safeName.test(nativeExecutable)) {
    throw new Error("app.nativeExecutable contains unsafe characters");
  }
  if (!safeName.test(windowsExecutable) || !windowsExecutable.endsWith(".exe")) {
    throw new Error("app.windowsExecutable must be a safe .exe filename");
  }
  if (!safeBranch.test(allowedBranch)) {
    throw new Error("release.allowedBranch contains unsafe characters");
  }
  if (distributionMode !== "production" && distributionMode !== "mimic") {
    throw new Error("distributionMode must be production or mimic");
  }

  return {
    distributionMode,
    app: { name, entry, windowsExecutable, nativeExecutable },
    paths: {
      sharedServerRoot: string(paths.sharedServerRoot, "paths.sharedServerRoot"),
      localStoreRoot: string(paths.localStoreRoot, "paths.localStoreRoot"),
      remoteEnvironmentFile: relativeFile(
        paths.remoteEnvironmentFile,
        "paths.remoteEnvironmentFile",
      ),
    },
    release: {
      allowedBranch,
    },
    copy: {
      retryCount: integer(copy.retryCount, "copy.retryCount", 0, 20),
      retryWaitSeconds: integer(copy.retryWaitSeconds, "copy.retryWaitSeconds", 0, 60),
    },
  };
}

export function expandEnvironment(value: string): string {
  return value.replace(/%([^%]+)%/g, (match, name: string) => process.env[name] ?? match);
}

export function configuredPath(value: string, settingsPath: string): string {
  const expanded = expandEnvironment(value);
  if (/%[^%]+%/.test(expanded)) {
    throw new Error(`configured path contains an undefined environment variable: ${value}`);
  }
  const windowsAbsolute = expanded.startsWith("\\\\") || /^[A-Za-z]:[\\/]/.test(expanded);
  if (process.platform !== "win32" && windowsAbsolute) {
    throw new Error(
      `Windows path ${JSON.stringify(value)} cannot be used on ${process.platform}; use a mounted absolute path`,
    );
  }
  if (isAbsolute(expanded) || expanded.startsWith("\\\\")) return expanded;
  return resolve(dirname(settingsPath), expanded);
}

export function loadSettings(path = "settings.json"): Settings {
  const absolute = resolve(path);
  let parsed: unknown;
  try {
    parsed = JSON.parse(readFileSync(absolute, "utf8"));
  } catch (error) {
    throw new Error(`cannot read settings ${absolute}: ${(error as Error).message}`);
  }
  return validateSettings(parsed);
}

export function requireRemoteEnvironmentFile(settings: Settings, server: string): string {
  const path = join(server, settings.app.name, settings.paths.remoteEnvironmentFile);
  try {
    if (!statSync(path).isFile()) throw new Error("not a regular file");
  } catch {
    throw new Error(`remote environment file does not exist or is not a file: ${path}`);
  }
  return path;
}
