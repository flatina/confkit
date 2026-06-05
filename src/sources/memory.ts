import type { WritableConfigSource } from "../source";
import type { ConfigObject, DeepPartial } from "../types";
import { cloneConfigObject, cloneConfigValue } from "../utils/clone";

export interface MemorySourceOptions {
  name?: string | undefined;
  defaultWrite?: boolean | undefined;
}

export function memorySource<T>(
  initial?: DeepPartial<T>,
  options: MemorySourceOptions = {},
): WritableConfigSource<T> {
  let data: ConfigObject =
    initial === undefined ? {} : cloneConfigObject(cloneConfigValue(initial));

  return {
    name: options.name,
    kind: "memory",
    writable: true,
    defaultWrite: options.defaultWrite,
    describe() {
      return {
        name: options.name ?? "memory",
        kind: "memory",
      };
    },
    load() {
      return cloneConfigValue(data);
    },
    save(value) {
      data = cloneConfigObject(value);
    },
  };
}
