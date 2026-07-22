import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { test } from "node:test";

test(
  "POSIX launcher rejects Windows environment variables in cache paths",
  { skip: process.platform !== "darwin" },
  () => {
    const root = mkdtempSync(join(tmpdir(), "launcher-settings-"));
    try {
      const settings = JSON.parse(readFileSync(resolve("settings.mimic.json"), "utf8")) as {
        paths: { localStoreRoot: string };
      };
      settings.paths.localStoreRoot = "%LOCALAPPDATA%";
      const settingsPath = join(root, "settings.json");
      writeFileSync(settingsPath, `${JSON.stringify(settings)}\n`);

      const result = spawnSync(resolve("launcher/launch.sh"), ["--settings", settingsPath], {
        encoding: "utf8",
      });
      assert.notEqual(result.status, 0);
      assert.match(result.stderr, /Windows environment variables are not supported/);
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  },
);
