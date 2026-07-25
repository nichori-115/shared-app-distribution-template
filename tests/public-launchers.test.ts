import assert from "node:assert/strict";
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { afterEach, test } from "node:test";
import { removeLegacyLaunchers, publicSettings } from "../ship/public-launchers.js";
import { loadSettings } from "../ship/settings.js";

const temporaryDirectories: string[] = [];

afterEach(() => {
  for (const directory of temporaryDirectories.splice(0)) {
    rmSync(directory, { recursive: true, force: true });
  }
});

test("public settings make mimic paths self-contained", () => {
  const root = mkdtempSync(join(tmpdir(), "public-launchers-"));
  temporaryDirectories.push(root);
  const settingsPath = join(root, "settings.json");
  const mimic = JSON.parse(readFileSync(resolve("settings.mimic.json"), "utf8")) as {
    paths: { sharedServerRoot: string; localStoreRoot: string };
  };
  mimic.paths.sharedServerRoot = "./server";
  mimic.paths.localStoreRoot = "./cache";
  writeFileSync(settingsPath, `${JSON.stringify(mimic)}\n`);

  const publishedSettings = publicSettings(loadSettings(settingsPath), settingsPath);
  assert.equal(publishedSettings.paths.sharedServerRoot, join(root, "server"));
  assert.equal(publishedSettings.paths.localStoreRoot, join(root, "cache"));
});

test("public settings preserve member environment variables", () => {
  const settingsPath = resolve("settings.mimic.json");
  const source = loadSettings(settingsPath);
  source.paths.localStoreRoot = "%LOCALAPPDATA%";
  const settings = publicSettings(source, settingsPath);
  assert.equal(settings.paths.localStoreRoot, "%LOCALAPPDATA%");
});

test("launcher upgrade removes only the legacy script entry points", () => {
  const publicDirectory = mkdtempSync(join(tmpdir(), "public-launchers-upgrade-"));
  temporaryDirectories.push(publicDirectory);
  for (const name of ["launch.cmd", "launcher.ps1", "launch.sh"]) {
    writeFileSync(join(publicDirectory, name), "legacy\n");
  }
  const currentLauncher = process.platform === "win32" ? "launch.exe" : "launch";
  writeFileSync(join(publicDirectory, currentLauncher), "standalone\n");
  mkdirSync(join(publicDirectory, "other"));
  writeFileSync(join(publicDirectory, "other", "keep.txt"), "keep\n");

  removeLegacyLaunchers(publicDirectory);

  for (const name of ["launch.cmd", "launcher.ps1", "launch.sh"]) {
    assert.ok(!existsSync(join(publicDirectory, name)));
  }
  assert.equal(readFileSync(join(publicDirectory, currentLauncher), "utf8"), "standalone\n");
  assert.equal(readFileSync(join(publicDirectory, "other", "keep.txt"), "utf8"), "keep\n");
});
