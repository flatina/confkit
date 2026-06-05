import { isPlainObject } from "./is-plain-object";

export function deepFreeze<T>(value: T): T {
  if (value === null || typeof value !== "object" || Object.isFrozen(value)) {
    return value;
  }
  Object.freeze(value);
  if (Array.isArray(value)) {
    for (const item of value) {
      deepFreeze(item);
    }
    return value;
  }
  if (value instanceof Date) {
    return value;
  }
  if (isPlainObject(value)) {
    for (const item of Object.values(value)) {
      deepFreeze(item);
    }
  }
  return value;
}
