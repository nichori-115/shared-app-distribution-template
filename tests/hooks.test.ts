import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import {
  chmodSync,
  copyFileSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { test } from "node:test";

function git(repo: string, ...args: string[]): string {
  return execFileSync("git", args, { cwd: repo, encoding: "utf8" }).trim();
}

test("post-commit accepts a root-commit approval marker exactly once", () => {
  const repo = mkdtempSync(join(tmpdir(), "root-hook-"));
  try {
    git(repo, "init", "-b", "main");
    git(repo, "config", "user.name", "Template Test");
    git(repo, "config", "user.email", "template@example.invalid");
    mkdirSync(join(repo, "scripts"));
    copyFileSync(resolve("scripts/read-setting.mjs"), join(repo, "scripts", "read-setting.mjs"));
    writeFileSync(
      join(repo, "scripts", "ship-current"),
      '#!/bin/sh\nset -eu\ntouch "$(git rev-parse --show-toplevel)/shipped"\n',
    );
    chmodSync(join(repo, "scripts", "ship-current"), 0o755);
    copyFileSync(resolve("settings.json"), join(repo, "settings.json"));
    writeFileSync(join(repo, "app.txt"), "root\n");
    git(repo, "add", ".");
    git(repo, "commit", "--no-verify", "-m", "Root release", "-m", "Ship: yes");
    const marker = git(repo, "rev-parse", "--git-path", "ship-approved");
    writeFileSync(join(repo, marker), "root\n");

    execFileSync(resolve(".githooks/post-commit"), [], { cwd: repo });

    assert.equal(existsSync(join(repo, "shipped")), true);
    assert.equal(existsSync(join(repo, marker)), false);
  } finally {
    rmSync(repo, { recursive: true, force: true });
  }
});
