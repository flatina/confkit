import type { ConfigSource } from "../source";
import type { DeepPartial } from "../types";
import { cloneConfigValue } from "../utils/clone";

export interface DefaultsSourceOptions {
  name?: string | undefined;
}

export function defaultsSource<T>(
  value: DeepPartial<T>,
  options: DefaultsSourceOptions = {},
): ConfigSource<T> {
  return {
    name: options.name,
    kind: "defaults",
    describe() {
      return {
        name: options.name ?? "defaults",
        kind: "defaults",
      };
    },
    load() {
      return cloneConfigValue(value);
    },
  };
}
