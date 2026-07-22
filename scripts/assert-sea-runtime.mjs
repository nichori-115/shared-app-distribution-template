import { readFileSync } from "node:fs";

const packageJson = JSON.parse(readFileSync(new URL("../package.json", import.meta.url), "utf8"));
const expected = packageJson.config?.seaBuildNode;
const actual = process.version.replace(/^v/, "");

if (actual !== expected) {
  console.error(
    `SEA build: Node ${expected} is required for reproducible packaging; current is ${actual}`,
  );
  process.exit(1);
}
