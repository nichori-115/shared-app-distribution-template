import { readFileSync } from "node:fs";

function environment(name: string): string {
  const value = process.env[name];
  if (value === undefined) {
    throw new Error(`${name} is required`);
  }
  return value;
}

function readEnvironment(path: string): Record<string, string> {
  return Object.fromEntries(
    readFileSync(path, "utf8")
      .split(/\r?\n/)
      .filter((line) => line.length > 0 && !line.trimStart().startsWith("#") && line.includes("="))
      .map((line) => {
        const separator = line.indexOf("=");
        return [line.slice(0, separator).trim(), line.slice(separator + 1).trim()];
      }),
  );
}

// "mimic" while testing a development build locally, "production" for members.
const mode = process.env.SHARED_APP_MODE ?? "production";

console.log(
  JSON.stringify({
    app: environment("SHARED_APP_NAME"),
    version: environment("SHARED_APP_VERSION"),
    mode,
    config: readEnvironment(environment("SHARED_APP_ENV_FILE")),
  }),
);
