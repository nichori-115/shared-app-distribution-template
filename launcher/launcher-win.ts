import { spawn } from "node:child_process";
import { dirname, join, resolve } from "node:path";
import { isSea } from "node:sea";
import { launch, sleepSync, type LauncherIo } from "./launcher-core.js";

function settingsPathFromArguments(args: string[]): string {
  let settings: string | undefined;
  for (let index = 0; index < args.length; index += 1) {
    if (args[index] === "--settings") {
      const value = args[index + 1];
      if (value === undefined) throw new Error("--settings requires a path");
      settings = value;
      index += 1;
    } else {
      throw new Error(`unknown argument: ${args[index]}`);
    }
  }
  if (settings !== undefined) return resolve(settings);
  if (!isSea()) {
    throw new Error("pass --settings PATH when running outside the standalone launcher");
  }
  // The exe is double-clicked from the public share; resolve settings.json
  // next to the exe itself, never from the working directory (UNC-safe).
  return join(dirname(process.execPath), "settings.json");
}

const io: LauncherIo = {
  log: (message) => console.log(message),
  sleep: sleepSync,
  start: (executable, workingDirectory, environment) => {
    spawn(executable, [], {
      cwd: workingDirectory,
      env: { ...process.env, ...environment },
      detached: true,
      stdio: "ignore",
    }).unref();
  },
};

try {
  launch(settingsPathFromArguments(process.argv.slice(2)), io);
} catch (error) {
  console.error(`launch: ${(error as Error).message}`);
  process.exitCode = 1;
}
