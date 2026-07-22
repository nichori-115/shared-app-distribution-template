export function option(args: string[], name: string): string | undefined {
  const index = args.indexOf(name);
  return index >= 0 ? args[index + 1] : undefined;
}

export function requiredOption(args: string[], name: string): string {
  const value = option(args, name);
  if (value === undefined) {
    throw new Error(`${name} is required`);
  }
  return value;
}

export function positional(args: string[], position: number): string {
  const values: string[] = [];
  const flags = new Set(["--skip-git-check", "--no-run"]);
  for (let index = 0; index < args.length; index += 1) {
    const value = args[index]!;
    if (value.startsWith("--")) {
      if (!flags.has(value)) {
        index += 1;
      }
    } else {
      values.push(value);
    }
  }
  const value = values[position];
  if (value === undefined) {
    throw new Error("version is required");
  }
  return value;
}
