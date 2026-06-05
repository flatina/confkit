import { describe, expect, test } from "bun:test";
import {
  getPath,
  parseConfigPath,
  setPath,
  unsetPath,
} from "../src/utils/object-path";

describe("object path", () => {
  test("parses escaped dots", () => {
    expect(parseConfigPath("feature\\.flag.enabled")).toEqual([
      "feature.flag",
      "enabled",
    ]);
  });

  test("reads array indexes from array paths", () => {
    const value = { servers: [{ port: 3000 }] };
    expect(getPath(value, ["servers", 0, "port"])).toEqual({
      found: true,
      value: 3000,
    });
  });

  test("sets and prunes object paths", () => {
    const value: Record<string, unknown> = {};
    setPath(value, "theme.mode", "dark");
    expect(value).toEqual({ theme: { mode: "dark" } });
    expect(unsetPath(value, "theme.mode")).toBe(true);
    expect(value).toEqual({});
  });

  test("rejects array-index writes", () => {
    expect(() => setPath({}, ["items", 0, "name"], "a")).toThrow(
      "Array-index writes",
    );
  });
});
