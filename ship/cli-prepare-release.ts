import { resolve } from "node:path";
import { option, positional } from "./arguments.js";
import { prepareRelease } from "./prepare-release.js";

const args = process.argv.slice(2);

try {
  const repo = resolve(option(args, "--repo") ?? process.cwd());
  const settings = option(args, "--settings") ?? "settings.json";
  const version = positional(args, 0);
  const destination = prepareRelease(repo, version, settings);
  console.log(`prepared release files in ${destination}`);
} catch (error) {
  console.error(`prepare-release: ${(error as Error).message}`);
  process.exitCode = 1;
}
