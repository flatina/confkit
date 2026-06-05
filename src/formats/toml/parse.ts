import { ConfigParseError } from "../../errors";
import { cloneConfigObject } from "../../utils/clone";

export function parseToml(
  text: string,
  path?: string,
): Record<string, unknown> {
  try {
    return cloneConfigObject(Bun.TOML.parse(text));
  } catch (error) {
    throw new ConfigParseError(`Failed to parse TOML config${suffix(path)}`, {
      cause: error,
      meta: path ? { path } : undefined,
    });
  }
}

function suffix(path?: string): string {
  return path ? `: ${path}` : "";
}
