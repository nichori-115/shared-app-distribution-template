import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, test } from "node:test";
import { gitReleaseCheck } from "../ship/logic.js";

let repo: string;

function git(...args: string[]): string {
  return execFileSync("git", args, { cwd: repo, encoding: "utf8" }).trim();
}

beforeEach(() => {
  repo = mkdtempSync(join(tmpdir(), "git-release-"));
  git("init", "-b", "main");
  git("config", "user.name", "Template Test");
  git("config", "user.email", "template@example.invalid");
  writeFileSync(join(repo, "app.txt"), "one\n");
  git("add", "app.txt");
  git("commit", "-m", "initial");
});

afterEach(() => rmSync(repo, { recursive: true, force: true }));

test("Git release check accepts a clean main commit", () => {
  const shortCommit = git("rev-parse", "--short=12", "HEAD");
  assert.doesNotThrow(() => gitReleaseCheck(repo, `1.0.0+${shortCommit}`, "main"));
});

test("Git release check rejects a version stamped with Git's default abbreviation", () => {
  const shortCommit = git("rev-parse", "--short", "HEAD");
  if (shortCommit.length < 12) {
    assert.throws(
      () => gitReleaseCheck(repo, `1.0.0+${shortCommit}`, "main"),
      /version must match/,
    );
  }
});

test("Git release check refuses a development branch", () => {
  git("switch", "-q", "-c", "dev");
  assert.throws(() => gitReleaseCheck(repo, "1.0.0", "main"), /only main ships/);
});

test("Git release check refuses uncommitted changes", () => {
  writeFileSync(join(repo, "app.txt"), "dirty\n");
  assert.throws(() => gitReleaseCheck(repo, "1.0.0", "main"), /dirty Git worktree/);
});
