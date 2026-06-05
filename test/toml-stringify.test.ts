import { describe, expect, test } from "bun:test";
import { ConfigSerializationError } from "../src";
import { stringifyToml } from "../src/formats/toml/stringify";

describe("TOML stringify", () => {
  test("writes nested tables, quoted keys, dates, and array of tables", () => {
    expect(
      stringifyToml({
        title: "Demo",
        "feature.flag": {
          enabled: true,
        },
        releases: [
          {
            version: "1.0.0",
            date: new Date("2026-01-02T03:04:05.000Z"),
          },
        ],
      }),
    ).toBe(
      'title = "Demo"\n\n' +
        '["feature.flag"]\n' +
        "enabled = true\n\n" +
        "[[releases]]\n" +
        "date = 2026-01-02T03:04:05.000Z\n" +
        'version = "1.0.0"\n',
    );
  });

  test("rejects unsupported values", () => {
    expect(() => stringifyToml({ value: Number.NaN })).toThrow(
      ConfigSerializationError,
    );
    expect(() => stringifyToml({ value: null })).toThrow(
      ConfigSerializationError,
    );
    expect(() => stringifyToml({ value: [1, "two"] })).toThrow(
      ConfigSerializationError,
    );
  });
});
