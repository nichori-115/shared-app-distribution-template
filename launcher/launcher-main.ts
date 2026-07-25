import { spawn, spawnSync } from "node:child_process";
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
  // The launcher is opened from the public share; resolve settings.json next
  // to the launcher binary itself, never from the working directory (UNC-safe).
  return join(dirname(process.execPath), "settings.json");
}

const io: LauncherIo = {
  log: (message) => console.log(message),
  sleep: sleepSync,
  start: (executable, workingDirectory, environment) => {
    if (process.platform === "win32") {
      // Double-clicked launcher: exit immediately, leave the app running.
      spawn(executable, [], {
        cwd: workingDirectory,
        env: { ...process.env, ...environment },
        detached: true,
        stdio: "ignore",
      }).unref();
      return;
    }
    // Terminal launcher: run the app in the foreground, like the former
    // launch.sh exec, so its output and exit code reach the caller.
    const result = spawnSync(executable, [], {
      cwd: workingDirectory,
      env: { ...process.env, ...environment },
      stdio: "inherit",
    });
    if (result.error) throw result.error;
    process.exitCode = result.status ?? 1;
  },
};

try {
  launch(settingsPathFromArguments(process.argv.slice(2)), io);
} catch (error) {
  console.error(`launch: ${(error as Error).message}`);
  process.exitCode = 1;
}
