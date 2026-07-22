import { resolve } from "node:path";
import { option, positional } from "./arguments.js";
import { gitBranchCheck, gitReleaseCheck, promote, publish, type Channel } from "./logic.js";
import { configuredPath, loadSettings, requireRemoteEnvironmentFile } from "./settings.js";

const args = process.argv.slice(2);

function channel(): Channel | undefined {
  const value = option(args, "--channel");
  if (value !== undefined && value !== "stable" && value !== "test") {
    throw new Error("--channel must be stable or test");
  }
  return value;
}

try {
  const promoting = positional(args, 0) === "promote";
  const version = positional(args, promoting ? 1 : 0);
  const repo = resolve(option(args, "--repo") ?? process.cwd());
  const settingsPath = resolve(repo, option(args, "--settings") ?? "settings.json");
  const settings = loadSettings(settingsPath);
  const server = configuredPath(settings.paths.sharedServerRoot, settingsPath);
  const app = settings.app.name;
  const selectedChannel = channel();
  const repositoryMimic =
    settings.distributionMode === "mimic" &&
    settingsPath === resolve(repo, "settings.mimic.json") &&
    server === resolve(repo, "mimic-remote");
  if (settings.distributionMode === "mimic" && !repositoryMimic) {
    throw new Error("mimic mode is restricted to this repository's mimic server");
  }
  if (args.includes("--skip-git-check")) {
    if (!repositoryMimic) {
      throw new Error("--skip-git-check is restricted to this repository's mimic server");
    }
  }

  if (promoting) {
    if (selectedChannel === undefined) {
      throw new Error("--channel is required");
    }
    if (!repositoryMimic) {
      gitBranchCheck(repo, settings.release.allowedBranch);
    }
    requireRemoteEnvironmentFile(settings, server);
    const pointer = promote(server, app, version, selectedChannel);
    console.log(`${selectedChannel} -> ${version} (${pointer})`);
  } else {
    const source = resolve(option(args, "--source") ?? `${repo}/dist/${version}`);
    if (!args.includes("--skip-git-check")) {
      gitReleaseCheck(repo, version, settings.release.allowedBranch);
    }
    const destination = publish(source, server, app, version);
    console.log(`published ${app} ${version} to ${destination}`);
    if (selectedChannel !== undefined) {
      promote(server, app, version, selectedChannel);
      console.log(`${selectedChannel} -> ${version}`);
    }
  }
} catch (error) {
  console.error(`ship: ${(error as Error).message}`);
  process.exitCode = 1;
}
