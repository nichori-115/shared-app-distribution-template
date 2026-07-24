import { randomUUID } from "node:crypto";
import { spawnSync } from "node:child_process";
import { cpSync, existsSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { isAbsolute, join, resolve } from "node:path";
import {
  bumpVersion,
  gitReleaseCheck,
  promote,
  publish,
  validVersion,
  verify,
  type VersionBump,
} from "./logic.js";
import { prepareRelease } from "./prepare-release.js";
import { publishLauncherBundle } from "./public-launchers.js";
import {
  configuredPath,
  loadSettings,
  requireRemoteEnvironmentFile,
} from "./settings.js";

type Bump = VersionBump;

interface CliArguments {
  repo: string;
  settingsArgument: string;
  sourceBranch?: string;
  finalizeToken?: string;
  bump?: Bump;
  help: boolean;
}

function parseArguments(args: string[]): CliArguments {
  let repo = process.cwd();
  let settingsArgument = "settings.json";
  let finalizeToken: string | undefined;
  let bump: Bump | undefined;
  let help = false;
  const positional: string[] = [];

  for (let index = 0; index < args.length; index += 1) {
    const value = args[index]!;
    if (
      value === "--repo" ||
      value === "--settings" ||
      value === "--finalize" ||
      value === "--bump"
    ) {
      const optionValue = args[index + 1];
      if (optionValue === undefined) throw new Error(`${value} requires a value`);
      if (value === "--repo") repo = optionValue;
      if (value === "--settings") settingsArgument = optionValue;
      if (value === "--finalize") finalizeToken = optionValue;
      if (value === "--bump") {
        if (optionValue !== "major" && optionValue !== "minor" && optionValue !== "patch") {
          throw new Error("--bump must be major, minor, or patch");
        }
        bump = optionValue;
      }
      index += 1;
    } else if (value === "--help" || value === "-h") {
      help = true;
    } else if (value.startsWith("-")) {
      throw new Error(`unknown option: ${value}`);
    } else {
      positional.push(value);
    }
  }

  if (positional.length > 1 || (finalizeToken !== undefined && positional.length > 0)) {
    throw new Error("usage: release [LOCAL_SOURCE_BRANCH] [--bump major|minor|patch]");
  }
  if (finalizeToken !== undefined && bump !== undefined) {
    throw new Error("invalid internal release handoff");
  }
  return {
    repo: resolve(repo),
    settingsArgument,
    sourceBranch: positional[0],
    finalizeToken,
    bump,
    help,
  };
}

function run(repo: string, command: string, args: string[]): string {
  const result = spawnSync(command, args, { cwd: repo, encoding: "utf8", stdio: "pipe" });
  if (result.error) throw result.error;
  if (result.status !== 0) {
    throw new Error(
      result.stderr.trim() || result.stdout.trim() || `${command} ${args.join(" ")} failed`,
    );
  }
  return result.stdout;
}

function runVisible(repo: string, command: string, args: string[]): void {
  const result = spawnSync(command, args, { cwd: repo, stdio: "inherit" });
  if (result.error) throw result.error;
  if (result.status !== 0) throw new Error(`${command} ${args.join(" ")} failed`);
}

function runPnpmCheck(repo: string): void {
  if (process.platform === "win32") {
    runVisible(repo, process.env.ComSpec ?? "cmd.exe", ["/d", "/s", "/c", "pnpm check"]);
  } else {
    runVisible(repo, "pnpm", ["check"]);
  }
}

function git(repo: string, args: string[]): string {
  return run(repo, "git", args);
}

function requireClean(repo: string): void {
  if (git(repo, ["status", "--porcelain"]).length > 0) {
    throw new Error("refusing to release from a dirty Git worktree");
  }
}

function requireNoGitOperation(repo: string): void {
  for (const name of [
    "MERGE_HEAD",
    "CHERRY_PICK_HEAD",
    "REVERT_HEAD",
    "rebase-merge",
    "rebase-apply",
  ]) {
    const gitPath = git(repo, ["rev-parse", "--git-path", name]).trim();
    const path = isAbsolute(gitPath) ? gitPath : resolve(repo, gitPath);
    if (existsSync(path)) throw new Error(`finish or abort the current Git operation: ${name}`);
  }
}

function gitPath(repo: string, name: string): string {
  const value = git(repo, ["rev-parse", "--git-path", name]).trim();
  return isAbsolute(value) ? value : resolve(repo, value);
}

function currentBranch(repo: string): string {
  return git(repo, ["branch", "--show-current"]).trim();
}

function requireLocalBranch(repo: string, branch: string): void {
  if (branch.startsWith("-")) throw new Error("source branch is invalid");
  run(repo, "git", ["check-ref-format", "--branch", branch]);
  const result = spawnSync("git", ["show-ref", "--verify", "--quiet", `refs/heads/${branch}`], {
    cwd: repo,
  });
  if (result.status !== 0) {
    throw new Error(`local source branch does not exist: ${branch}`);
  }
}

function packageVersion(repo: string): string {
  const parsed = JSON.parse(readFileSync(join(repo, "package.json"), "utf8")) as {
    version?: unknown;
  };
  if (typeof parsed.version !== "string") throw new Error("package.json version is missing");
  return validVersion(parsed.version);
}

function bumpPackageVersion(repo: string, bump: Bump): string {
  const packagePath = join(repo, "package.json");
  const source = readFileSync(packagePath, "utf8");
  const parsed = JSON.parse(source) as { version?: unknown };
  if (typeof parsed.version !== "string") throw new Error("package.json version is missing");
  const next = validVersion(bumpVersion(parsed.version, bump));
  const replaced = source.replace(
    `"version": ${JSON.stringify(parsed.version)}`,
    `"version": ${JSON.stringify(next)}`,
  );
  if (replaced === source) {
    throw new Error("could not update the version field in package.json");
  }
  writeFileSync(packagePath, replaced);
  git(repo, ["add", "package.json"]);
  git(repo, ["commit", "-m", `chore(release): v${next}`]);
  return next;
}

function refCommit(repo: string, ref: string): string | undefined {
  const result = spawnSync("git", ["rev-parse", "--verify", "--quiet", `${ref}^{commit}`], {
    cwd: repo,
    encoding: "utf8",
  });
  return result.status === 0 ? result.stdout.trim() : undefined;
}

function restorePublishedContent(remote: string, destination: string): void {
  verify(remote);
  rmSync(destination, { recursive: true, force: true });
  cpSync(remote, destination, { recursive: true });
  rmSync(join(destination, "manifest.json"), { force: true });
  rmSync(join(destination, "manifest.sha256"), { force: true });
}

function requireReleaseExecutable(source: string, executableName: string): string {
  const executable = join(source, executableName);
  let stat: ReturnType<typeof statSync>;
  try {
    stat = statSync(executable);
  } catch {
    throw new Error(`release adapter did not create the configured executable: ${executable}`);
  }
  if (!stat.isFile()) {
    throw new Error(`configured executable is not a regular file: ${executable}`);
  }
  if (process.platform !== "win32" && (stat.mode & 0o111) === 0) {
    throw new Error(`configured executable is not executable: ${executable}`);
  }
  return executable;
}

function mergePhase(cli: CliArguments): never {
  const settingsPath = resolve(cli.repo, cli.settingsArgument);
  if (settingsPath !== join(cli.repo, "settings.json")) {
    throw new Error("release command only uses the repository production settings.json");
  }
  let settings = loadSettings(settingsPath);
  if (settings.distributionMode !== "production") {
    throw new Error("release command only accepts production settings");
  }
  requireNoGitOperation(cli.repo);
  requireClean(cli.repo);

  if (cli.sourceBranch !== undefined) {
    requireLocalBranch(cli.repo, cli.sourceBranch);
    if (currentBranch(cli.repo) !== settings.release.allowedBranch) {
      console.log(`switching to ${settings.release.allowedBranch}`);
      runVisible(cli.repo, "git", ["switch", settings.release.allowedBranch]);
    }
    if (cli.sourceBranch !== settings.release.allowedBranch) {
      console.log(`merging ${cli.sourceBranch} into ${settings.release.allowedBranch}`);
      runVisible(cli.repo, "git", ["merge", "--no-edit", "--", cli.sourceBranch]);
    }
  }

  settings = loadSettings(settingsPath);
  if (settings.distributionMode !== "production") {
    throw new Error("merged settings changed distributionMode away from production");
  }
  const branch = currentBranch(cli.repo);
  if (branch !== settings.release.allowedBranch) {
    throw new Error(
      `refusing to ship from ${JSON.stringify(branch)}; run release SOURCE_BRANCH or switch to ${settings.release.allowedBranch}`,
    );
  }
  requireNoGitOperation(cli.repo);
  requireClean(cli.repo);

  if (cli.bump !== undefined) {
    const next = bumpPackageVersion(cli.repo, cli.bump);
    console.log(`bumped package.json version to ${next}`);
  }

  const expectedHead = git(cli.repo, ["rev-parse", "HEAD"]).trim();
  console.log("running distributor tests");
  runPnpmCheck(cli.repo);
  const compiled = join(cli.repo, "build", "ship", "cli-release.js");
  const token = randomUUID();
  const handoff = gitPath(cli.repo, `ship-release-handoff-${token}.json`);
  writeFileSync(handoff, `${JSON.stringify({ head: expectedHead })}\n`, { mode: 0o600 });
  try {
    runVisible(cli.repo, process.execPath, [
      compiled,
      "--repo",
      cli.repo,
      "--settings",
      cli.settingsArgument,
      "--finalize",
      token,
    ]);
  } finally {
    rmSync(handoff, { force: true });
  }
  // The release succeeded; return to the development branch so day-to-day
  // editing never continues on the allowed branch by accident. Failures above
  // leave the repo on the allowed branch so bin/release can resume.
  if (cli.sourceBranch !== undefined && cli.sourceBranch !== settings.release.allowedBranch) {
    console.log(`switching back to ${cli.sourceBranch}`);
    runVisible(cli.repo, "git", ["switch", cli.sourceBranch]);
  }
  process.exit(0);
}

function finalizePhase(cli: CliArguments): void {
  const token = cli.finalizeToken!;
  if (!/^[0-9a-f]{8}-[0-9a-f-]{27}$/.test(token)) {
    throw new Error("invalid internal release handoff");
  }
  const handoff = gitPath(cli.repo, `ship-release-handoff-${token}.json`);
  if (!existsSync(handoff)) throw new Error("release checks were not completed");
  const proof = JSON.parse(readFileSync(handoff, "utf8")) as { head?: unknown };
  rmSync(handoff, { force: true });
  if (typeof proof.head !== "string" || !/^[0-9a-f]{40,64}$/.test(proof.head)) {
    throw new Error("invalid internal release handoff");
  }
  const expectedHead = proof.head;
  const settingsPath = resolve(cli.repo, cli.settingsArgument);
  if (settingsPath !== join(cli.repo, "settings.json")) {
    throw new Error("release command only uses the repository production settings.json");
  }
  const settings = loadSettings(settingsPath);
  if (settings.distributionMode !== "production") {
    throw new Error("release command only accepts production settings");
  }
  requireNoGitOperation(cli.repo);
  requireClean(cli.repo);

  const branch = currentBranch(cli.repo);
  if (branch !== settings.release.allowedBranch) {
    throw new Error(
      `refusing to ship from ${JSON.stringify(branch)}; only ${settings.release.allowedBranch} ships`,
    );
  }
  const head = git(cli.repo, ["rev-parse", "HEAD"]).trim();
  if (head !== expectedHead) {
    throw new Error("HEAD changed while release checks were running; start release again");
  }

  const shortCommit = git(cli.repo, ["rev-parse", "--short=12", "HEAD"]).trim();
  const version = `${packageVersion(cli.repo)}+${shortCommit}`;
  const tag = `v${version}`;
  const server = configuredPath(settings.paths.sharedServerRoot, settingsPath);
  const app = settings.app.name;
  requireRemoteEnvironmentFile(settings, server);
  const remoteRelease = join(server, app, "releases", version);
  let source = join(cli.repo, "dist", version);
  const executableName =
    process.platform === "win32"
      ? settings.app.windowsExecutable
      : settings.app.nativeExecutable;
  const existingTagCommit = refCommit(cli.repo, `refs/tags/${tag}`);
  let tagCreated = false;
  let releaseReady = false;
  let executable = join(source, executableName);
  if (existingTagCommit !== undefined && existingTagCommit !== head) {
    throw new Error(`${tag} already points to another commit`);
  }

  try {
    let destination: string;
    if (existsSync(remoteRelease)) {
      if (existingTagCommit === undefined) {
        throw new Error(`immutable release exists without its expected tag ${tag}`);
      }
      restorePublishedContent(remoteRelease, source);
      executable = requireReleaseExecutable(source, executableName);
      gitReleaseCheck(cli.repo, version, settings.release.allowedBranch);
      destination = remoteRelease;
      releaseReady = true;
      console.log(`resuming verified immutable release ${remoteRelease}`);
    } else {
      source = prepareRelease(cli.repo, version, cli.settingsArgument);
      executable = requireReleaseExecutable(source, executableName);
      requireClean(cli.repo);
      if (git(cli.repo, ["rev-parse", "HEAD"]).trim() !== expectedHead) {
        throw new Error("HEAD changed while the release binary was being prepared");
      }
      if (existingTagCommit === undefined) {
        git(cli.repo, ["tag", tag]);
        tagCreated = true;
      }
      gitReleaseCheck(cli.repo, version, settings.release.allowedBranch);
      destination = publish(source, server, app, version);
      releaseReady = true;
    }

    const publicDirectory = publishLauncherBundle(cli.repo, cli.settingsArgument);
    const stablePointer = promote(server, app, version, "stable");

    console.log(`shipped ${app} ${version} from ${settings.release.allowedBranch}`);
    console.log(`commit: ${head}`);
    console.log(`tag: ${tag}`);
    console.log(`binary: ${executable}`);
    console.log(`release: ${destination}`);
    console.log(`launchers: ${publicDirectory}`);
    console.log(`stable: ${stablePointer}`);
  } catch (error) {
    if (tagCreated && !releaseReady) {
      spawnSync("git", ["tag", "-d", tag], { cwd: cli.repo, stdio: "ignore" });
      console.error(`release: removed local tag ${tag}`);
    }
    if (releaseReady) {
      console.error(
        `release: ${version} is immutable and tagged, but stable may still be old; rerun bin/release to resume`,
      );
    }
    throw error;
  }
}

try {
  const cli = parseArguments(process.argv.slice(2));
  if (cli.help) {
    console.log("usage: release [LOCAL_SOURCE_BRANCH] [--bump major|minor|patch]");
  } else if (cli.finalizeToken !== undefined) {
    finalizePhase(cli);
  } else {
    mergePhase(cli);
  }
} catch (error) {
  console.error(`release: ${(error as Error).message}`);
  process.exitCode = 1;
}
