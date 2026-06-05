import { ConfigPathNotFoundError, ConfigPathSyntaxError } from "../errors";
import type { ConfigPath } from "../types";
import { isPlainObject } from "./is-plain-object";

export type PathSegment = string | number;

export function parseConfigPath(path: ConfigPath): PathSegment[] {
  if (Array.isArray(path)) {
    if (path.length === 0) {
      throw new ConfigPathSyntaxError("Config path cannot be empty");
    }
    return path.map((segment) => {
      if (typeof segment === "number") {
        if (!Number.isInteger(segment) || segment < 0) {
          throw new ConfigPathSyntaxError(
            `Invalid array index in config path: ${segment}`,
          );
        }
        return segment;
      }
      if (segment.length === 0) {
        throw new ConfigPathSyntaxError("Config path segment cannot be empty");
      }
      return segment;
    });
  }

  if (path.length === 0) {
    throw new ConfigPathSyntaxError("Config path cannot be empty");
  }

  const segments: string[] = [];
  let current = "";
  let escaping = false;

  for (const ch of path) {
    if (escaping) {
      current += ch;
      escaping = false;
      continue;
    }
    if (ch === "\\") {
      escaping = true;
      continue;
    }
    if (ch === ".") {
      pushSegment(segments, current);
      current = "";
      continue;
    }
    current += ch;
  }

  if (escaping) {
    throw new ConfigPathSyntaxError(
      `Config path has a trailing escape: ${path}`,
    );
  }

  pushSegment(segments, current);
  return segments;
}

export function formatConfigPath(segments: readonly PathSegment[]): string {
  return segments
    .map((segment) => {
      if (typeof segment === "number") {
        return String(segment);
      }
      return segment.replaceAll("\\", "\\\\").replaceAll(".", "\\.");
    })
    .join(".");
}

export function assertObjectWritePath(
  segments: readonly PathSegment[],
): string[] {
  return segments.map((segment) => {
    if (typeof segment === "number") {
      throw new ConfigPathSyntaxError(
        "Array-index writes are not supported in v0.1",
      );
    }
    return segment;
  });
}

export function getPath(
  value: unknown,
  path: ConfigPath | readonly PathSegment[],
): { found: boolean; value: unknown } {
  const segments = Array.isArray(path) ? path : parseConfigPath(path);
  let current = value;

  for (const segment of segments) {
    if (typeof segment === "number") {
      if (!Array.isArray(current) || segment >= current.length) {
        return { found: false, value: undefined };
      }
      current = current[segment];
      continue;
    }
    if (
      (isPlainObject(current) || Array.isArray(current)) &&
      Object.hasOwn(current, segment)
    ) {
      current = (current as Record<string, unknown>)[segment];
      continue;
    }
    return { found: false, value: undefined };
  }

  return { found: true, value: current };
}

export function hasPath(value: unknown, path: ConfigPath): boolean {
  return getPath(value, path).found;
}

export function requirePath(value: unknown, path: ConfigPath): unknown {
  const result = getPath(value, path);
  if (!result.found) {
    throw new ConfigPathNotFoundError(
      `Config path not found: ${formatConfigPath(parseConfigPath(path))}`,
      { path: formatConfigPath(parseConfigPath(path)) },
    );
  }
  return result.value;
}

export function setPath(
  target: Record<string, unknown>,
  path: ConfigPath,
  value: unknown,
): void {
  const segments = assertObjectWritePath(parseConfigPath(path));
  let current: Record<string, unknown> = target;

  for (let i = 0; i < segments.length - 1; i++) {
    const segment = segments[i]!;
    const existing = current[segment];
    if (!isPlainObject(existing)) {
      current[segment] = {};
    }
    current = current[segment] as Record<string, unknown>;
  }

  current[segments[segments.length - 1]!] = value;
}

export function unsetPath(
  target: Record<string, unknown>,
  path: ConfigPath,
): boolean {
  const segments = assertObjectWritePath(parseConfigPath(path));
  const parents: Array<[Record<string, unknown>, string]> = [];
  let current: Record<string, unknown> = target;

  for (let i = 0; i < segments.length - 1; i++) {
    const segment = segments[i]!;
    const existing = current[segment];
    if (!isPlainObject(existing)) {
      return false;
    }
    parents.push([current, segment]);
    current = existing;
  }

  const leaf = segments[segments.length - 1]!;
  if (!Object.hasOwn(current, leaf)) {
    return false;
  }

  delete current[leaf];

  for (let i = parents.length - 1; i >= 0; i--) {
    const [parent, segment] = parents[i]!;
    const child = parent[segment];
    if (isPlainObject(child) && Object.keys(child).length === 0) {
      delete parent[segment];
    } else {
      break;
    }
  }

  return true;
}

function pushSegment(segments: string[], segment: string): void {
  if (segment.length === 0) {
    throw new ConfigPathSyntaxError("Config path segment cannot be empty");
  }
  segments.push(segment);
}
