import { mkdir, rename, rm, writeFile } from "node:fs/promises";
import { dirname } from "node:path";
import { ConfigWriteError } from "../errors";

export interface AtomicWriteOptions {
  createDirectory?: boolean | undefined;
}

export async function atomicWriteFile(
  path: string,
  content: string,
  options: AtomicWriteOptions = {},
): Promise<void> {
  const directory = dirname(path);
  if (options.createDirectory) {
    await mkdir(directory, { recursive: true });
  }

  const temp = `${path}.${process.pid}.${Date.now()}.${Math.random()
    .toString(16)
    .slice(2)}.tmp`;

  try {
    await writeFile(temp, content, "utf8");
    await rename(temp, path);
  } catch (error) {
    await rm(temp, { force: true }).catch(() => undefined);
    if (error instanceof ConfigWriteError) {
      throw error;
    }
    throw new ConfigWriteError(`Failed to write config file: ${path}`, {
      cause: error,
      meta: { path },
    });
  }
}
