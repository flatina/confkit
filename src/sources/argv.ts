import type { ConfigSource } from "../source";
import type { ConfigPath } from "../types";
import { coerceString } from "../utils/coerce";
import { setPath } from "../utils/object-path";

export interface ArgvSourceOptions {
  name?: string | undefined;
  argv?: readonly string[] | undefined;
  parse?: boolean | undefined;
  map?: Record<string, ConfigPath> | undefined;
}

export function argvSource(options: ArgvSourceOptions = {}): ConfigSource {
  const parse = options.parse ?? true;

  return {
    name: options.name,
    kind: "argv",
    describe() {
      return {
        name: options.name ?? "argv",
        kind: "argv",
      };
    },
    load(ctx) {
      const argv = options.argv ?? ctx.argv;
      const result: Record<string, unknown> = {};

      for (const arg of argv) {
        if (arg === "--") {
          break;
        }
        if (!arg.startsWith("--") || arg.length === 2) {
          continue;
        }

        const body = arg.slice(2);
        const equalsIndex = body.indexOf("=");
        const key = equalsIndex === -1 ? body : body.slice(0, equalsIndex);
        const rawValue =
          equalsIndex === -1 ? "true" : body.slice(equalsIndex + 1);

        if (key.length === 0) {
          continue;
        }

        const path = options.map ? options.map[key] : key;
        if (!path) {
          continue;
        }

        setPath(result, path, parse ? coerceString(rawValue) : rawValue);
      }

      return result;
    },
  };
}
