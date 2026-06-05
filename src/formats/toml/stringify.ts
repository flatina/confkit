// Adapted from Deno std @std/toml stringify.ts; Copyright 2018-2026 the Deno authors, MIT license.

import { ConfigSerializationError } from "../../errors";
import { isPlainObject } from "../../utils/is-plain-object";

export interface StringifyTomlOptions {
  keyAlignment?: boolean;
}

export function stringifyToml(
  value: Record<string, unknown>,
  options: StringifyTomlOptions = {},
): string {
  const writer = new TomlWriter(options);
  return writer.write(value);
}

class TomlWriter {
  readonly #lines: string[] = [];
  readonly #options: StringifyTomlOptions;
  #maxKeyLength = 0;

  constructor(options: StringifyTomlOptions) {
    this.#options = options;
  }

  write(value: Record<string, unknown>): string {
    if (!isPlainObject(value)) {
      throw new ConfigSerializationError(
        "TOML root value must be a plain object",
      );
    }
    this.#writeTable(value, []);
    const lines = this.#format();
    return lines.length === 0 ? "" : `${lines.join("\n")}\n`;
  }

  #writeTable(value: Record<string, unknown>, path: string[]): void {
    const entries = Object.entries(value)
      .filter(([, item]) => item !== undefined)
      .sort(([a], [b]) => a.localeCompare(b));

    for (const [key, item] of entries) {
      if (isInlineValue(item)) {
        this.#writeDeclaration(key, item);
      }
    }

    for (const [key, item] of entries) {
      if (item === undefined || isInlineValue(item)) {
        continue;
      }
      if (isPlainObject(item)) {
        if (this.#lines.length > 0) {
          this.#lines.push("");
        }
        this.#lines.push(`[${joinKeys([...path, key])}]`);
        this.#writeTable(item, [...path, key]);
        continue;
      }
      if (Array.isArray(item) && isArrayOfTables(item)) {
        for (const table of item) {
          if (this.#lines.length > 0) {
            this.#lines.push("");
          }
          this.#lines.push(`[[${joinKeys([...path, key])}]]`);
          this.#writeTable(table, [...path, key]);
        }
        continue;
      }
      throw unsupported(item, joinKeys([...path, key]));
    }
  }

  #writeDeclaration(key: string, value: unknown): void {
    const lhs = joinKeys([key]);
    this.#maxKeyLength = Math.max(this.#maxKeyLength, lhs.length);
    this.#lines.push(`${lhs} = ${formatTomlValue(value, lhs)}`);
  }

  #format(): string[] {
    const compact = this.#lines.filter((line, index, lines) => {
      return !(line === "" && lines[index + 1] === "");
    });
    if (!this.#options.keyAlignment) {
      return compact;
    }
    return compact.map((line) => {
      const match = /^(".*"|[^=]*) = /.exec(line);
      if (!match?.[1]) {
        return line;
      }
      return line.replace(match[1], match[1].padEnd(this.#maxKeyLength));
    });
  }
}

function formatTomlValue(value: unknown, path: string): string {
  if (typeof value === "string") {
    return JSON.stringify(value);
  }
  if (typeof value === "number") {
    if (!Number.isFinite(value)) {
      throw new ConfigSerializationError(
        `TOML does not support non-finite numbers at ${path}`,
      );
    }
    return String(value);
  }
  if (typeof value === "boolean") {
    return String(value);
  }
  if (value instanceof Date) {
    if (Number.isNaN(value.getTime())) {
      throw new ConfigSerializationError(`Invalid Date at ${path}`);
    }
    return value.toISOString();
  }
  if (Array.isArray(value)) {
    if (value.length === 0) {
      return "[]";
    }
    if (!value.every(isScalarValue)) {
      throw new ConfigSerializationError(
        `TOML inline arrays only support scalar values at ${path}`,
      );
    }
    const type = scalarType(value[0]);
    if (!value.every((item) => scalarType(item) === type)) {
      throw new ConfigSerializationError(
        `TOML arrays must contain one scalar type at ${path}`,
      );
    }
    return `[${value.map((item) => formatTomlValue(item, path)).join(", ")}]`;
  }
  throw unsupported(value, path);
}

function isInlineValue(value: unknown): boolean {
  return (
    isScalarValue(value) || (Array.isArray(value) && !isArrayOfTables(value))
  );
}

function isScalarValue(value: unknown): boolean {
  return (
    typeof value === "string" ||
    typeof value === "number" ||
    typeof value === "boolean" ||
    value instanceof Date
  );
}

function scalarType(value: unknown): string {
  return value instanceof Date ? "date" : typeof value;
}

function isArrayOfTables(value: unknown[]): value is Record<string, unknown>[] {
  return value.length > 0 && value.every(isPlainObject);
}

function joinKeys(keys: string[]): string {
  return keys
    .map((key) => {
      return key.length === 0 || /[^A-Za-z0-9_-]/.test(key)
        ? JSON.stringify(key)
        : key;
    })
    .join(".");
}

function unsupported(value: unknown, path: string): ConfigSerializationError {
  const type =
    value === null ? "null" : Array.isArray(value) ? "array" : typeof value;
  return new ConfigSerializationError(
    `Unsupported TOML value at ${path}: ${type}`,
  );
}
