import { ConfigParseError } from "../errors";
import { cloneConfigObject } from "../utils/clone";

export function parseJson(
  text: string,
  path?: string,
): Record<string, unknown> {
  try {
    return cloneConfigObject(JSON.parse(text));
  } catch (error) {
    throw new ConfigParseError(`Failed to parse JSON config${suffix(path)}`, {
      cause: error,
      meta: path ? { path } : undefined,
    });
  }
}

export function stringifyJson(value: Record<string, unknown>): string {
  return `${JSON.stringify(value, null, 2)}\n`;
}

function suffix(path?: string): string {
  return path ? `: ${path}` : "";
}
