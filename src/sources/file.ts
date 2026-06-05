import { watch } from "node:fs";
import { mkdir, readFile, stat } from "node:fs/promises";
import { basename, dirname, extname } from "node:path";
import {
  ConfigLoadError,
  ConfigParseError,
  ConfigSourceNotFoundError,
  ConfigWriteError,
} from "../errors";
import { parseJson, stringifyJson } from "../formats/json";
import { parseToml } from "../formats/toml/parse";
import { stringifyToml } from "../formats/toml/stringify";
import type { ConfigSource, WritableConfigSource } from "../source";
import type { ConfigObject } from "../types";
import { atomicWriteFile } from "../utils/atomic-write";
import { cloneConfigObject } from "../utils/clone";
import { resolveConfigPath } from "../utils/paths";

export type FileFormat = "toml" | "json";

export interface FileSourceOptions {
  name?: string | undefined;
  required?: boolean | undefined;
  format?: FileFormat | undefined;
  watch?: boolean | FileWatchOptions | undefined;
}

export interface WritableFileSourceOptions extends FileSourceOptions {
  create?: boolean | undefined;
  defaultWrite?: boolean | undefined;
}

export interface FileWatchOptions {
  debounceMs?: number | undefined;
}

export function fileSource(
  path: string,
  options: FileSourceOptions = {},
): ConfigSource {
  const format = options.format ?? detectFormat(path);
  const source: ConfigSource = {
    name: options.name,
    kind: "file",
    describe(ctx) {
      const resolvedPath = resolveConfigPath(path, ctx.cwd);
      return {
        name: options.name ?? `file:${resolvedPath}`,
        kind: "file",
        meta: { path: resolvedPath, format },
      };
    },
    async load(ctx) {
      const resolvedPath = resolveConfigPath(path, ctx.cwd);
      const text = await readTextIfPresent(
        resolvedPath,
        options.required ?? true,
      );
      if (text === undefined) {
        return undefined;
      }
      return parseByFormat(format, text, resolvedPath);
    },
  };
  if (options.watch) {
    const watchOptions = options.watch;
    source.watch = (ctx, listener) =>
      watchConfigFile(resolveConfigPath(path, ctx.cwd), watchOptions, listener);
  }
  return source;
}

export function writableFileSource(
  path: string,
  options: WritableFileSourceOptions = {},
): WritableConfigSource {
  const format = options.format ?? detectFormat(path);
  const source: WritableConfigSource = {
    name: options.name,
    kind: "file",
    writable: true,
    defaultWrite: options.defaultWrite,
    describe(ctx) {
      const resolvedPath = resolveConfigPath(path, ctx.cwd);
      return {
        name: options.name ?? `file:${resolvedPath}`,
        kind: "file",
        meta: { path: resolvedPath, format },
      };
    },
    async load(ctx) {
      const resolvedPath = resolveConfigPath(path, ctx.cwd);
      const text = await readTextIfPresent(
        resolvedPath,
        options.required ?? !options.create,
      );
      if (text === undefined) {
        return {};
      }
      return parseByFormat(format, text, resolvedPath);
    },
    async save(value, ctx) {
      const resolvedPath = resolveConfigPath(path, ctx.cwd);
      const data = cloneConfigObject(value);

      if (!options.create) {
        await assertFileExists(resolvedPath);
      } else {
        await mkdir(dirname(resolvedPath), { recursive: true });
      }

      await atomicWriteFile(resolvedPath, serializeByFormat(format, data), {
        createDirectory: options.create,
      });
    },
  };
  if (options.watch) {
    const watchOptions = options.watch;
    source.watch = async (ctx, listener) => {
      const resolvedPath = resolveConfigPath(path, ctx.cwd);
      if (options.create) {
        await mkdir(dirname(resolvedPath), { recursive: true });
      }
      return watchConfigFile(resolvedPath, watchOptions, listener);
    };
  }
  return source;
}

export function tomlFileSource(
  path: string,
  options: FileSourceOptions = {},
): ConfigSource {
  return fileSource(path, { ...options, format: "toml" });
}

export function jsonFileSource(
  path: string,
  options: FileSourceOptions = {},
): ConfigSource {
  return fileSource(path, { ...options, format: "json" });
}

export function writableTomlFileSource(
  path: string,
  options: WritableFileSourceOptions = {},
): WritableConfigSource {
  return writableFileSource(path, { ...options, format: "toml" });
}

export function writableJsonFileSource(
  path: string,
  options: WritableFileSourceOptions = {},
): WritableConfigSource {
  return writableFileSource(path, { ...options, format: "json" });
}

function detectFormat(path: string): FileFormat {
  const extension = extname(path).toLowerCase();
  if (extension === ".toml") {
    return "toml";
  }
  if (extension === ".json") {
    return "json";
  }
  throw new ConfigLoadError(`Unsupported config file extension: ${path}`, {
    meta: { path },
  });
}

async function readTextIfPresent(
  path: string,
  required: boolean,
): Promise<string | undefined> {
  try {
    return await readFile(path, "utf8");
  } catch (error) {
    if (isNotFound(error)) {
      if (!required) {
        return undefined;
      }
      throw new ConfigSourceNotFoundError(`Config file not found: ${path}`, {
        cause: error,
        meta: { path },
      });
    }
    throw new ConfigLoadError(`Failed to read config file: ${path}`, {
      cause: error,
      meta: { path },
    });
  }
}

function parseByFormat(
  format: FileFormat,
  text: string,
  path: string,
): ConfigObject {
  if (format === "toml") {
    return parseToml(text, path);
  }
  if (format === "json") {
    if (text.trim().length === 0) {
      throw new ConfigParseError(`Failed to parse JSON config: ${path}`, {
        meta: { path },
      });
    }
    return parseJson(text, path);
  }
  throw new ConfigLoadError(`Unsupported config file format: ${format}`, {
    meta: { path, format },
  });
}

function serializeByFormat(
  format: FileFormat,
  value: Record<string, unknown>,
): string {
  if (format === "toml") {
    return stringifyToml(value);
  }
  if (format === "json") {
    return stringifyJson(value);
  }
  throw new ConfigWriteError(`Unsupported writable config format: ${format}`);
}

async function assertFileExists(path: string): Promise<void> {
  try {
    await stat(path);
  } catch (error) {
    if (isNotFound(error)) {
      throw new ConfigWriteError(
        `Writable config file does not exist: ${path}`,
        {
          cause: error,
          meta: { path },
        },
      );
    }
    throw error;
  }
}

function isNotFound(error: unknown): boolean {
  return (
    typeof error === "object" &&
    error !== null &&
    "code" in error &&
    (error as { code?: unknown }).code === "ENOENT"
  );
}

async function watchConfigFile(
  path: string,
  options: true | FileWatchOptions,
  listener: () => void,
): Promise<() => void> {
  const debounceMs = options === true ? 50 : (options.debounceMs ?? 50);
  const directory = dirname(path);
  const targetName = basename(path);
  let timer: ReturnType<typeof setTimeout> | undefined;

  try {
    await stat(directory);
  } catch (error) {
    if (isNotFound(error)) {
      return () => undefined;
    }
    throw error;
  }

  const watcher = watch(
    directory,
    { persistent: false },
    (_event, filename) => {
      if (filename && filename.toString() !== targetName) {
        return;
      }
      if (timer) {
        clearTimeout(timer);
      }
      timer = setTimeout(() => {
        timer = undefined;
        listener();
      }, debounceMs);
    },
  );

  return () => {
    if (timer) {
      clearTimeout(timer);
    }
    watcher.close();
  };
}
