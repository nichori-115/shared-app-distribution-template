import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, test } from "node:test";
import { bumpVersion, install, promote, publish, verify } from "../ship/logic.js";

let root: string;
let server: string;
let cache: string;

beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), "channel-ship-"));
  server = join(root, "server");
  cache = join(root, "cache");
  mkdirSync(join(server, "MyApp", "config"), { recursive: true });
  writeFileSync(join(server, "MyApp", "config", ".env"), "MODE=test\n");
});

afterEach(() => rmSync(root, { recursive: true, force: true }));

function source(version: string): string {
  const directory = join(root, `source-${version}`);
  mkdirSync(directory);
  writeFileSync(join(directory, "MyApp"), "binary fixture\n");
  return directory;
}

test("install keeps previous versions and rollback only changes the pointer", () => {
  for (const version of ["1.0.0", "2.0.0"]) {
    publish(source(version), server, "MyApp", version);
  }
  promote(server, "MyApp", "2.0.0", "stable");
  const two = install(server, cache, "MyApp", "stable");
  promote(server, "MyApp", "1.0.0", "stable");
  const one = install(server, cache, "MyApp", "stable");
  assert.equal(two.version, "2.0.0");
  assert.equal(one.version, "1.0.0");
  assert.equal(readFileSync(join(cache, "MyApp", "current.txt"), "utf8").trim(), "1.0.0");
});

test("tampered remote release is rejected", () => {
  const release = publish(source("1.0.0"), server, "MyApp", "1.0.0");
  writeFileSync(join(release, "VERSION"), "evil\n");
  assert.throws(() => verify(release), /verification failed/);
});

test("release directories are immutable", () => {
  const directory = source("1.0.0");
  publish(directory, server, "MyApp", "1.0.0");
  assert.throws(() => publish(directory, server, "MyApp", "1.0.0"), /immutable/);
});

test("nested manifest filenames are ordinary application files", () => {
  const directory = source("1.0.0");
  mkdirSync(join(directory, "resources"));
  writeFileSync(join(directory, "resources", "manifest.json"), "application data\n");
  const release = publish(directory, server, "MyApp", "1.0.0");
  assert.doesNotThrow(() => verify(release));
  const manifest = JSON.parse(readFileSync(join(release, "manifest.json"), "utf8")) as Record<
    string,
    string
  >;
  assert.equal(typeof manifest["resources/manifest.json"], "string");
});

test("version bump raises the requested component and resets the lower ones", () => {
  assert.equal(bumpVersion("1.2.3", "major"), "2.0.0");
  assert.equal(bumpVersion("1.2.3", "minor"), "1.3.0");
  assert.equal(bumpVersion("1.2.3", "patch"), "1.2.4");
});

test("version bump refuses prerelease or stamped versions", () => {
  assert.throws(() => bumpVersion("1.2.3+abc", "patch"), /plain MAJOR\.MINOR\.PATCH/);
  assert.throws(() => bumpVersion("1.2", "patch"), /plain MAJOR\.MINOR\.PATCH/);
});

test("macOS metadata does not invalidate an immutable release", () => {
  const release = publish(source("1.0.0"), server, "MyApp", "1.0.0");
  writeFileSync(join(release, ".DS_Store"), "filesystem metadata\n");
  assert.doesNotThrow(() => verify(release));
});
