import { isPlainObject } from "./is-plain-object";

export function cloneConfigValue<T>(value: T): T {
  if (value instanceof Date) {
    return new Date(value.getTime()) as T;
  }
  if (Array.isArray(value)) {
    return value.map((item) => cloneConfigValue(item)) as T;
  }
  if (isPlainObject(value)) {
    const out: Record<string, unknown> = {};
    for (const [key, item] of Object.entries(value)) {
      if (item !== undefined) {
        out[key] = cloneConfigValue(item);
      }
    }
    return out as T;
  }
  return value;
}

export function cloneConfigObject(value: unknown): Record<string, unknown> {
  if (value === undefined) {
    return {};
  }
  if (!isPlainObject(value)) {
    throw new TypeError("Config source must load a plain object");
  }
  return cloneConfigValue(value);
}
