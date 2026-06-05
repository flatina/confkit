import { cloneConfigValue } from "./clone";
import { isPlainObject } from "./is-plain-object";

export function mergeConfigObjects(
  base: Record<string, unknown>,
  patch: Record<string, unknown>,
): Record<string, unknown> {
  const out = cloneConfigValue(base);
  mergeInto(out, patch);
  return out;
}

export function mergeInto(
  target: Record<string, unknown>,
  source: Record<string, unknown>,
): void {
  for (const [key, value] of Object.entries(source)) {
    if (value === undefined) {
      continue;
    }
    const current = target[key];
    if (isPlainObject(current) && isPlainObject(value)) {
      mergeInto(current, value);
    } else {
      target[key] = cloneConfigValue(value);
    }
  }
}
