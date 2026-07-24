import { copyFileSync, mkdirSync, rmSync, writeFileSync } from "node:fs";
import { dirname, parse, resolve } from "node:path";
import { execFileSync } from "node:child_process";
import { buildSync } from "esbuild";

const [, , sourceArgument, outputArgument] = process.argv;
if (!sourceArgument || !outputArgument) {
  throw new Error("usage: node scripts/build-binary.mjs SOURCE OUTPUT");
}

const source = resolve(sourceArgument);
const output = resolve(outputArgument);
// Keyed by output name so concurrent app and launcher builds do not collide.
const work = resolve("build/sea", parse(output).name);
const bundle = resolve(work, "app.cjs");
const blob = resolve(work, "app.blob");
const config = resolve(work, "sea-config.json");
mkdirSync(work, { recursive: true });
mkdirSync(dirname(output), { recursive: true });

buildSync({
  entryPoints: [source],
  outfile: bundle,
  bundle: true,
  platform: "node",
  format: "cjs",
  target: "node24",
});
writeFileSync(
  config,
  `${JSON.stringify({
    main: bundle,
    output: blob,
    disableExperimentalSEAWarning: true,
    useCodeCache: false,
  }, null, 2)}\n`,
);
execFileSync(process.execPath, ["--experimental-sea-config", config], { stdio: "inherit" });
copyFileSync(process.execPath, output);

if (process.platform === "darwin") {
  execFileSync("codesign", ["--remove-signature", output], { stdio: "ignore" });
}

const postject = resolve("node_modules/postject/dist/cli.js");
const arguments_ = [
  output,
  "NODE_SEA_BLOB",
  blob,
  "--sentinel-fuse",
  "NODE_SEA_FUSE_fce680ab2cc467b6e072b8b5df1996b2",
];
if (process.platform === "darwin") {
  arguments_.push("--macho-segment-name", "NODE_SEA");
}
execFileSync(process.execPath, [postject, ...arguments_], { stdio: "inherit" });

if (process.platform === "darwin") {
  execFileSync("codesign", ["--sign", "-", output], { stdio: "ignore" });
}
rmSync(blob, { force: true });
console.log(`built standalone binary ${output}`);
