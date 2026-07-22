import { resolve } from "node:path";
import { option } from "./arguments.js";
import { publishLauncherBundle } from "./public-launchers.js";

const args = process.argv.slice(2);

try {
  const repo = resolve(option(args, "--repo") ?? process.cwd());
  const settings = option(args, "--settings") ?? "settings.json";
  const destination = publishLauncherBundle(repo, settings);
  console.log(`published member launchers to ${destination}`);
} catch (error) {
  console.error(`publish-launchers: ${(error as Error).message}`);
  process.exitCode = 1;
}
