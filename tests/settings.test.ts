import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { test } from "node:test";
import {
  configuredPath,
  loadSettings,
  requireRemoteEnvironmentFile,
  validateSettings,
} from "../ship/settings.js";

test("production and mimic settings are valid", () => {
  assert.equal(loadSettings("settings.json").distributionMode, "production");
  assert.equal(loadSettings("settings.mimic.json").distributionMode, "mimic");
});

test("mimic settings use the production application contract", () => {
  const production = loadSettings("settings.json");
  const mimic = loadSettings("settings.mimic.json");
  assert.deepEqual(mimic.app, production.app);
  assert.equal(
    mimic.paths.remoteEnvironmentFile.replaceAll("\\", "/"),
    production.paths.remoteEnvironmentFile.replaceAll("\\", "/"),
  );
});

test("relative mimic paths resolve beside the settings file", () => {
  const path = configuredPath("./mimic-remote", "settings.mimic.json");
  assert.equal(path, resolve("mimic-remote"));
});

test("Windows paths are rejected on a non-Windows release host", () => {
  if (process.platform !== "win32") {
    assert.throws(
      () => configuredPath("\\\\server\\shared-apps", "settings.json"),
      /Windows path .* cannot be used/,
    );
  }
});

test("stable promotion requires the remote environment file", () => {
  const server = mkdtempSync(join(tmpdir(), "ship-environment-"));
  const settings = loadSettings("settings.mimic.json");
  try {
    assert.throws(
      () => requireRemoteEnvironmentFile(settings, server),
      /does not exist or is not a file/,
    );
    const file = join(server, settings.app.name, settings.paths.remoteEnvironmentFile);
    mkdirSync(resolve(file, ".."), { recursive: true });
    writeFileSync(file, "");
    assert.equal(requireRemoteEnvironmentFile(settings, server), file);
  } finally {
    rmSync(server, { recursive: true, force: true });
  }
});

test("unsafe remote environment paths are rejected", () => {
  assert.throws(
    () =>
      validateSettings({
        app: {
          name: "MyApp",
          entry: "example/demo-app.ts",
          windowsExecutable: "MyApp.exe",
          nativeExecutable: "MyApp",
        },
        distributionMode: "mimic",
        paths: {
          sharedServerRoot: ".",
          localStoreRoot: ".",
          remoteEnvironmentFile: "../secret.env",
        },
        release: { allowedBranch: "main" },
        copy: { retryCount: 2, retryWaitSeconds: 1 },
      }),
    /safe relative path/,
  );
});

test("unknown settings are rejected instead of silently ignored", () => {
  const valid = JSON.parse(JSON.stringify(loadSettings("settings.mimic.json")));
  valid.paths.sharedServer = "./typo";
  assert.throws(() => validateSettings(valid), /unsupported settings: sharedServer/);
});

test("unsafe application entry paths are rejected", () => {
  const valid = JSON.parse(JSON.stringify(loadSettings("settings.mimic.json")));
  valid.app.entry = "../outside.ts";
  assert.throws(() => validateSettings(valid), /app.entry must be a safe relative path/);
});
