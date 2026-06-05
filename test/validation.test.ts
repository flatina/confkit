import { afterEach, describe, expect, test } from "bun:test";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { ConfigValidationError, createConfig } from "../src";

let dirs: string[] = [];

afterEach(async () => {
  await Promise.all(
    dirs.map((dir) => rm(dir, { recursive: true, force: true })),
  );
  dirs = [];
});

describe("validation", () => {
  test("validates initial load", async () => {
    await expect(
      createConfig<{ port: number }>()
        .useDefaults({ port: "bad" } as unknown as { port: number })
        .validate((value) => {
          if (typeof value.port !== "number") {
            throw new Error("port must be a number");
          }
        })
        .load(),
    ).rejects.toBeInstanceOf(ConfigValidationError);
  });

  test("reload failure keeps previous snapshot", async () => {
    const dir = await tempDir();
    const path = join(dir, "settings.toml");
    await writeFile(path, "port = 3000\n", "utf8");

    const config = await createConfig<{ port: number }>()
      .useTomlFile(path)
      .validate((value) => {
        if (typeof value.port !== "number") {
          throw new Error("port must be a number");
        }
      })
      .load();

    await writeFile(path, 'port = "bad"\n', "utf8");

    await expect(config.reload()).rejects.toBeInstanceOf(ConfigValidationError);
    expect(config.value).toEqual({ port: 3000 });
  });

  test("write failure does not persist invalid values", async () => {
    const dir = await tempDir();
    const path = join(dir, "settings.toml");

    const config = await createConfig<{ port: number }>()
      .useDefaults({ port: 1000 })
      .useWritableTomlFile(path, {
        create: true,
        defaultWrite: true,
      })
      .validate((value) => {
        if (typeof value.port !== "number") {
          throw new Error("port must be a number");
        }
      })
      .load();

    await expect(config.set("port", "bad")).rejects.toBeInstanceOf(
      ConfigValidationError,
    );
    await config.set("port", 3000);

    expect(await readFile(path, "utf8")).toContain("port = 3000");
  });

  test("validator can normalize values", async () => {
    const config = await createConfig<{ port: number }>()
      .useDefaults({ port: 3000 })
      .validate((value) => ({ ...value, port: value.port + 1 }))
      .load();

    expect(config.value).toEqual({ port: 3001 });
  });

  test("watched reload validation errors keep previous snapshot", async () => {
    const dir = await tempDir();
    const path = join(dir, "watched.toml");
    await writeFile(path, "port = 3000\n", "utf8");
    const errors: unknown[] = [];

    const config = await createConfig<{ port: number }>({
      onReloadError(error) {
        errors.push(error);
      },
    })
      .useTomlFile(path, { watch: { debounceMs: 10 } })
      .validate((value) => {
        if (typeof value.port !== "number") {
          throw new Error("port must be a number");
        }
      })
      .load();

    try {
      await writeFile(path, 'port = "bad"\n', "utf8");
      await waitFor(() => errors.length > 0);

      expect(errors[0]).toBeInstanceOf(ConfigValidationError);
      expect(config.value).toEqual({ port: 3000 });
    } finally {
      config.dispose();
    }
  });
});

async function tempDir(): Promise<string> {
  const dir = await mkdtemp(join(tmpdir(), "confkit-"));
  dirs.push(dir);
  return dir;
}

async function waitFor(check: () => boolean): Promise<void> {
  const deadline = Date.now() + 2_000;
  while (Date.now() < deadline) {
    if (check()) {
      return;
    }
    await new Promise((resolve) => setTimeout(resolve, 10));
  }
  throw new Error("Timed out waiting for condition");
}
