import type { ConfigSource } from "../source";
import type { ConfigPath } from "../types";
import { coerceString } from "../utils/coerce";
import { setPath } from "../utils/object-path";

export interface EnvSourceOptions {
  name?: string | undefined;
  prefix?: string | undefined;
  separator?: string | undefined;
  parse?: boolean | undefined;
  normalize?: "lower" | "none" | undefined;
  env?: Record<string, string | undefined> | undefined;
  map?: Record<string, ConfigPath> | undefined;
}

export function envSource(options: EnvSourceOptions = {}): ConfigSource {
  const separator = options.separator ?? "__";
  const parse = options.parse ?? true;
  const normalize = options.normalize ?? "lower";

  return {
    name: options.name,
    kind: "env",
    describe() {
      return {
        name:
          options.name ?? (options.prefix ? `env:${options.prefix}` : "env"),
        kind: "env",
        meta: options.prefix ? { prefix: options.prefix } : undefined,
      };
    },
    load(ctx) {
      const input = options.env ?? ctx.env;
      const result: Record<string, unknown> = {};

      for (const [rawKey, rawValue] of Object.entries(input)) {
        if (rawValue === undefined) {
          continue;
        }
        const mappedPath = options.map?.[rawKey];
        if (options.map) {
          if (!mappedPath) {
            continue;
          }
          setPath(
            result,
            mappedPath,
            parse ? coerceString(rawValue) : rawValue,
          );
          continue;
        }
        if (options.prefix && !rawKey.startsWith(options.prefix)) {
          continue;
        }
        const key = options.prefix
          ? rawKey.slice(options.prefix.length)
          : rawKey;
        if (key.length === 0) {
          continue;
        }
        const path = key
          .split(separator)
          .filter((segment) => segment.length > 0)
          .map((segment) =>
            normalize === "lower" ? segment.toLowerCase() : segment,
          )
          .join(".");
        if (path.length === 0) {
          continue;
        }
        setPath(result, path, parse ? coerceString(rawValue) : rawValue);
      }

      return result;
    },
  };
}
