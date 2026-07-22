import { copyFileSync, existsSync, mkdirSync } from "node:fs";
import { dirname, join, resolve } from "node:path";

export function nodeLicensePath(nodeExecutable = process.execPath): string {
  const executableDirectory = dirname(resolve(nodeExecutable));
  const candidates = [
    join(executableDirectory, "LICENSE"),
    join(executableDirectory, "LICENSE.txt"),
    resolve(executableDirectory, "..", "LICENSE"),
    resolve(executableDirectory, "..", "LICENSE.txt"),
  ];
  const license = candidates.find((candidate) => existsSync(candidate));
  if (license === undefined) {
    throw new Error(
      `cannot find the license for the Node.js runtime used to build ${nodeExecutable}`,
    );
  }
  return license;
}

export function copyDefaultLegalFiles(
  repo: string,
  destination: string,
  nodeExecutable = process.execPath,
): void {
  const templateLicense = join(repo, "LICENSE");
  const notices = join(repo, "THIRD_PARTY_NOTICES.md");
  for (const source of [templateLicense, notices]) {
    if (!existsSync(source)) {
      throw new Error(`required legal file does not exist: ${source}`);
    }
  }

  const licenses = join(destination, "licenses");
  mkdirSync(licenses, { recursive: true });
  copyFileSync(notices, join(destination, "THIRD_PARTY_NOTICES.md"));
  copyFileSync(
    templateLicense,
    join(licenses, "Shared-App-Distribution-Template-MIT.txt"),
  );
  copyFileSync(nodeLicensePath(nodeExecutable), join(licenses, "Node.js-LICENSE.txt"));
}
