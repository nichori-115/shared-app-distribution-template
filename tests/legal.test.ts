import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { copyDefaultLegalFiles, nodeLicensePath } from "../ship/legal.js";

test("repository license declaration and direct OSS inventory stay synchronized", () => {
  const packageJson = JSON.parse(readFileSync("package.json", "utf8")) as {
    license?: unknown;
    devDependencies?: Record<string, string>;
  };
  assert.equal(packageJson.license, "MIT");
  assert.match(readFileSync("LICENSE", "utf8"), /^MIT License/);

  const notices = readFileSync("THIRD_PARTY_NOTICES.md", "utf8");
  for (const name of ["typescript", "esbuild", "postject", "@types/node"]) {
    const dependency = JSON.parse(
      readFileSync(join("node_modules", name, "package.json"), "utf8"),
    ) as { version?: unknown };
    assert.equal(typeof dependency.version, "string");
    assert.equal(
      notices.includes(String(dependency.version)),
      true,
      `${name} ${String(dependency.version)} is missing from THIRD_PARTY_NOTICES.md`,
    );
    assert.equal(typeof packageJson.devDependencies?.[name], "string");
  }
});

test("Node license lookup supports Unix and Windows distribution layouts", () => {
  const root = mkdtempSync(join(tmpdir(), "node-license-layout-"));
  try {
    const unixBin = join(root, "unix", "bin");
    mkdirSync(unixBin, { recursive: true });
    writeFileSync(join(root, "unix", "LICENSE"), "unix Node license\n");
    assert.equal(nodeLicensePath(join(unixBin, "node")), join(root, "unix", "LICENSE"));

    const windows = join(root, "windows");
    mkdirSync(windows);
    writeFileSync(join(windows, "LICENSE"), "Windows Node license\n");
    assert.equal(nodeLicensePath(join(windows, "node.exe")), join(windows, "LICENSE"));
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test("default legal packaging fails closed when the runtime license is missing", () => {
  const root = mkdtempSync(join(tmpdir(), "missing-node-license-"));
  try {
    assert.throws(
      () => nodeLicensePath(join(root, "bin", "node")),
      /cannot find the license for the Node\.js runtime/,
    );
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test("default release receives exact runtime and template legal files", () => {
  const root = mkdtempSync(join(tmpdir(), "release-legal-"));
  try {
    const repo = join(root, "repo");
    const runtime = join(root, "runtime");
    const destination = join(root, "dist", "1.0.0");
    mkdirSync(repo);
    mkdirSync(runtime);
    mkdirSync(destination, { recursive: true });
    writeFileSync(join(repo, "LICENSE"), "template license\n");
    writeFileSync(join(repo, "THIRD_PARTY_NOTICES.md"), "notices\n");
    writeFileSync(join(runtime, "LICENSE"), "exact Node license\n");

    copyDefaultLegalFiles(repo, destination, join(runtime, "node"));

    assert.equal(
      readFileSync(join(destination, "THIRD_PARTY_NOTICES.md"), "utf8"),
      "notices\n",
    );
    assert.equal(
      readFileSync(
        join(destination, "licenses", "Shared-App-Distribution-Template-MIT.txt"),
        "utf8",
      ),
      "template license\n",
    );
    assert.equal(
      readFileSync(join(destination, "licenses", "Node.js-LICENSE.txt"), "utf8"),
      "exact Node license\n",
    );
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});
