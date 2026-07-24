import { createHash, randomUUID } from "node:crypto";
import {
  cpSync,
  existsSync,
  mkdirSync,
  readFileSync,
  readdirSync,
  renameSync,
  rmSync,
  statSync,
  writeFileSync,
} from "node:fs";
import { dirname, join, relative, sep } from "node:path";
import { spawnSync } from "node:child_process";

export type Channel = "stable" | "test";
export type Manifest = Record<string, string>;

const versionPattern = /^[0-9A-Za-z][0-9A-Za-z._+-]*$/;

export function validVersion(value: string): string {
  if (!versionPattern.test(value)) {
    throw new Error(`unsafe version: ${JSON.stringify(value)}`);
  }
  return value;
}

export type VersionBump = "major" | "minor" | "patch";

export function bumpVersion(version: string, bump: VersionBump): string {
  const match = /^(\d+)\.(\d+)\.(\d+)$/.exec(version);
  if (!match) {
    throw new Error(`--bump requires a plain MAJOR.MINOR.PATCH version: ${version}`);
  }
  const [major, minor, patch] = [Number(match[1]), Number(match[2]), Number(match[3])];
  if (bump === "major") return `${major + 1}.0.0`;
  if (bump === "minor") return `${major}.${minor + 1}.0`;
  return `${major}.${minor}.${patch + 1}`;
}

function filesBelow(directory: string, current = directory): string[] {
  return readdirSync(current)
    .sort()
    .flatMap((name) => {
      const path = join(current, name);
      return statSync(path).isDirectory() ? filesBelow(directory, path) : [path];
    });
}

function digest(path: string): string {
  return createHash("sha256").update(readFileSync(path)).digest("hex");
}

function isReleaseControlFile(directory: string, path: string): boolean {
  return path === join(directory, "manifest.json") || path === join(directory, "manifest.sha256");
}

function isIgnoredMetadata(path: string): boolean {
  return path.split(sep).at(-1) === ".DS_Store";
}

export function manifestFor(directory: string): Manifest {
  return Object.fromEntries(
    filesBelow(directory)
      .filter((path) => !isReleaseControlFile(directory, path) && !isIgnoredMetadata(path))
      .map((path) => [relative(directory, path).split(sep).join("/"), digest(path)]),
  );
}

export function verify(directory: string): void {
  const expected = JSON.parse(readFileSync(join(directory, "manifest.json"), "utf8")) as Manifest;
  const actual = manifestFor(directory);
  if (JSON.stringify(actual) !== JSON.stringify(expected)) {
    throw new Error(`release verification failed: ${directory}`);
  }
}

function git(repo: string, args: string[]): string {
  const result = spawnSync("git", args, { cwd: repo, encoding: "utf8" });
  if (result.status !== 0) {
    throw new Error(result.stderr.trim() || `git ${args.join(" ")} failed`);
  }
  return result.stdout;
}

export function gitBranchCheck(repo: string, allowedBranch = "main"): void {
  if (git(repo, ["status", "--porcelain"]).length > 0) {
    throw new Error("refusing to ship from a dirty Git worktree");
  }
  const branch = git(repo, ["branch", "--show-current"]).trim();
  if (branch !== allowedBranch) {
    throw new Error(
      `refusing to ship from branch ${JSON.stringify(branch)}; only ${allowedBranch} ships`,
    );
  }
}

export function gitReleaseCheck(repo: string, version: string, allowedBranch = "main"): void {
  gitBranchCheck(repo, allowedBranch);
  const shortCommit = git(repo, ["rev-parse", "--short=12", "HEAD"]).trim();
  const tags = git(repo, ["tag", "--points-at", "HEAD"]).trim().split(/\r?\n/);
  if (!tags.includes(`v${version}`) && !version.endsWith(`+${shortCommit}`)) {
    throw new Error(`version must match tag v${version} or end with +${shortCommit}`);
  }
}

function stagingPath(destination: string, version: string): string {
  return join(dirname(destination), `.${version}.${randomUUID()}.tmp`);
}

export function publish(source: string, server: string, app: string, version: string): string {
  validVersion(version);
  const destination = join(server, app, "releases", version);
  if (existsSync(destination)) {
    throw new Error(`release already exists and is immutable: ${destination}`);
  }
  mkdirSync(dirname(destination), { recursive: true });
  const staging = stagingPath(destination, version);
  try {
    cpSync(source, staging, { recursive: true, errorOnExist: true });
    const manifest = manifestFor(staging);
    writeFileSync(join(staging, "manifest.json"), `${JSON.stringify(manifest, null, 2)}\n`);
    writeFileSync(
      join(staging, "manifest.sha256"),
      Object.entries(manifest)
        .map(([path, hash]) => `${hash}  ${path}`)
        .join("\n") + "\n",
    );
    verify(staging);
    renameSync(staging, destination);
  } finally {
    rmSync(staging, { force: true, recursive: true });
  }
  return destination;
}

export function promote(
  server: string,
  app: string,
  version: string,
  channel: Channel,
): string {
  validVersion(version);
  const release = join(server, app, "releases", version);
  if (!existsSync(release)) {
    throw new Error(`release does not exist: ${release}`);
  }
  verify(release);
  const pointer = join(server, app, "channels", `${channel}.txt`);
  mkdirSync(dirname(pointer), { recursive: true });
  const temporary = `${pointer}.${randomUUID()}.tmp`;
  try {
    writeFileSync(temporary, `${version}\n`);
    renameSync(temporary, pointer);
  } finally {
    rmSync(temporary, { force: true });
  }
  return pointer;
}

export function install(
  server: string,
  cache: string,
  app: string,
  channel: Channel,
): { version: string; local: string } {
  const version = validVersion(
    readFileSync(join(server, app, "channels", `${channel}.txt`), "utf8").trim(),
  );
  const remote = join(server, app, "releases", version);
  verify(remote);
  const local = join(cache, app, "versions", version);
  if (!existsSync(local)) {
    mkdirSync(dirname(local), { recursive: true });
    const staging = stagingPath(local, version);
    try {
      cpSync(remote, staging, { recursive: true, errorOnExist: true });
      verify(staging);
      renameSync(staging, local);
    } finally {
      rmSync(staging, { force: true, recursive: true });
    }
  } else {
    verify(local);
  }
  const current = join(cache, app, "current.txt");
  mkdirSync(dirname(current), { recursive: true });
  writeFileSync(current, `${version}\n`);
  return { version, local };
}
