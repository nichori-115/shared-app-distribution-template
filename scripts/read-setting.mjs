import { readFileSync } from "node:fs";
import { dirname, isAbsolute, resolve } from "node:path";

const [, , fileArgument, key, mode] = process.argv;
if (!fileArgument || !key) {
  throw new Error("usage: node scripts/read-setting.mjs FILE dotted.key [--resolve]");
}

const file = resolve(fileArgument);
const settings = JSON.parse(readFileSync(file, "utf8"));
const value = key.split(".").reduce((current, part) => current?.[part], settings);
if (typeof value !== "string" && typeof value !== "number") {
  throw new Error(`setting is missing or not scalar: ${key}`);
}

if (mode === "--resolve" && typeof value === "string") {
  const expanded = value.replace(/%([^%]+)%/g, (match, name) => process.env[name] ?? match);
  if (/%[^%]+%/.test(expanded)) {
    throw new Error(`configured path contains an undefined environment variable: ${value}`);
  }
  const windowsAbsolute = expanded.startsWith("\\\\") || /^[A-Za-z]:[\\/]/.test(expanded);
  if (process.platform !== "win32" && windowsAbsolute) {
    throw new Error(
      `Windows path ${JSON.stringify(value)} cannot be used on ${process.platform}; use a mounted absolute path`,
    );
  }
  console.log(isAbsolute(expanded) || expanded.startsWith("\\\\") ? expanded : resolve(dirname(file), expanded));
} else {
  console.log(value);
}
