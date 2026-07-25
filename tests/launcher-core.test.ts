import assert from "node:assert/strict";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { afterEach, beforeEach, test } from "node:test";
import { buildSync } from "esbuild";
import {
  launch,
  quarantineInstallLock,
  type LauncherIo,
} from "../launcher/launcher-core.js";
import { publish, promote } from "../ship/logic.js";

const app = "MyApp";
const version = "1.0.0";
const executableName = process.platform === "win32" ? "MyApp.exe" : "MyApp";

interface RecordedStart {
  executable: string;
  workingDirectory: string;
  environment: Record<string, string>;
}

let root: string;
let settingsPath: string;
let localRelease: string;
let logs: string[];
let starts: RecordedStart[];

const io: LauncherIo = {
  log: (message) => logs.push(message),
  sleep: () => {},
  start: (executable, workingDirectory, environment) =>
    starts.push({ executable, workingDirectory, environment }),
};

beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), "launcher-win-"));
  logs = [];
  starts = [];
  const server = join(root, "server");
  const source = join(root, "source");
  mkdirSync(source, { recursive: true });
  writeFileSync(join(source, executableName), "binary fixture\n");
  writeFileSync(join(source, "data.txt"), "resource\n");
  publish(source, server, app, version);
  mkdirSync(join(server, app, "config"), { recursive: true });
  writeFileSync(join(server, app, "config", ".env"), "GREETING=dev\n");
  promote(server, app, version, "stable");

  settingsPath = join(root, "settings.json");
  writeFileSync(
    settingsPath,
    `${JSON.stringify({
      distributionMode: "mimic",
      app: {
        name: app,
        entry: "example/demo-app.ts",
        windowsExecutable: "MyApp.exe",
        nativeExecutable: "MyApp",
      },
      paths: {
        sharedServerRoot: "./server",
        localStoreRoot: "./cache",
        remoteEnvironmentFile: "config/.env",
      },
      release: { allowedBranch: "main" },
      copy: { retryCount: 1, retryWaitSeconds: 0 },
    })}\n`,
  );
  localRelease = join(root, "cache", app, "versions", version);
});

afterEach(() => rmSync(root, { recursive: true, force: true }));

test("launcher installs, records the version, and starts with the shared context", () => {
  launch(settingsPath, io);
  assert.equal(starts.length, 1);
  const started = starts[0]!;
  assert.equal(started.executable, join(localRelease, executableName));
  assert.equal(started.workingDirectory, localRelease);
  assert.equal(started.environment.SHARED_APP_NAME, app);
  assert.equal(started.environment.SHARED_APP_VERSION, version);
  assert.equal(started.environment.SHARED_APP_MODE, "mimic");
  assert.equal(
    started.environment.SHARED_APP_ENV_FILE,
    join(root, "server", app, "config/.env"),
  );
  assert.equal(
    readFileSync(join(root, "cache", app, "current.txt"), "utf8").trim(),
    version,
  );
  assert.ok(!existsSync(`${localRelease}.installing`));
});

test("launcher reuses a valid cached release", () => {
  launch(settingsPath, io);
  launch(settingsPath, io);
  assert.equal(starts.length, 2);
  assert.ok(logs.some((line) => line.startsWith("using cached")));
});

test("launcher repairs a tampered cached release", () => {
  launch(settingsPath, io);
  writeFileSync(join(localRelease, "data.txt"), "tampered\n");
  launch(settingsPath, io);
  assert.equal(readFileSync(join(localRelease, "data.txt"), "utf8"), "resource\n");
});

test("launcher removes an unlisted file from the cache", () => {
  launch(settingsPath, io);
  writeFileSync(join(localRelease, "unlisted.txt"), "unexpected\n");
  launch(settingsPath, io);
  assert.ok(!existsSync(join(localRelease, "unlisted.txt")));
});

test("launcher takes over a stale installation lock", () => {
  const lock = `${localRelease}.installing`;
  mkdirSync(lock, { recursive: true });
  // A pid that cannot be running: beyond typical pid_max on the platforms we test.
  writeFileSync(join(lock, "owner"), "999999999\n");
  launch(settingsPath, io);
  assert.equal(starts.length, 1);
  assert.ok(!existsSync(lock));
});

test("stale lock cleanup cannot remove a replacement lock", () => {
  const lock = `${localRelease}.installing`;
  mkdirSync(lock, { recursive: true });
  writeFileSync(join(lock, "owner"), "999999999\n");

  const quarantine = quarantineInstallLock(lock);
  assert.ok(quarantine);
  mkdirSync(lock);
  writeFileSync(join(lock, "owner"), `${process.pid}\n`);

  rmSync(quarantine, { recursive: true, force: true });
  assert.equal(readFileSync(join(lock, "owner"), "utf8"), `${process.pid}\n`);
});

test("launcher rejects a tampered remote release", () => {
  writeFileSync(join(root, "server", app, "releases", version, "data.txt"), "evil\n");
  assert.throws(() => launch(settingsPath, io), /verification failed/);
  assert.equal(starts.length, 0);
});

test(
  "launcher rejects Windows environment variables in cache paths on POSIX",
  { skip: process.platform === "win32" },
  () => {
    const settings = JSON.parse(readFileSync(settingsPath, "utf8")) as {
      paths: { localStoreRoot: string };
    };
    settings.paths.localStoreRoot = "%LOCALAPPDATA%";
    writeFileSync(settingsPath, `${JSON.stringify(settings)}\n`);
    delete process.env.LOCALAPPDATA;
    assert.throws(() => launch(settingsPath, io), /undefined environment variable/);
    assert.equal(starts.length, 0);
  },
);

test("launcher entry bundles standalone", () => {
  const result = buildSync({
    entryPoints: [resolve("launcher/launcher-main.ts")],
    bundle: true,
    write: false,
    platform: "node",
    format: "cjs",
    target: "node24",
  });
  assert.equal(result.errors.length, 0);
  assert.ok(result.outputFiles[0]!.text.length > 0);
});
