import { afterEach, describe, expect, test } from "bun:test";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createConfig } from "../src";

let dirs: string[] = [];

afterEach(async () => {
  await Promise.all(
    dirs.map((dir) => rm(dir, { recursive: true, force: true })),
  );
  dirs = [];
});

describe("file sources", () => {
  test("deep merge parent and workspace TOML files", async () => {
    const dir = await tempDir();
    const parent = join(dir, "parent.toml");
    const workspace = join(dir, "workspace.toml");

    await writeFile(parent, 'conf1 = "a"\nconf2 = "parent"\n', "utf8");
    await writeFile(workspace, 'conf2 = "workspace"\n', "utf8");

    const config = await createConfig()
      .useTomlFile(parent, { name: "parent" })
      .useTomlFile(workspace, { name: "workspace" })
      .load();

    expect(config.value).toEqual({
      conf1: "a",
      conf2: "workspace",
    });
    expect(config.getTrace("conf2")).toMatchObject([
      {
        source: "parent",
        value: "parent",
        effective: false,
      },
      {
        source: "workspace",
        value: "workspace",
        effective: true,
      },
    ]);
  });

  test("skips missing non-required files", async () => {
    const dir = await tempDir();
    const config = await createConfig()
      .useDefaults({ ok: true })
      .useTomlFile(join(dir, "missing.toml"), { required: false })
      .load();

    expect(config.value).toEqual({ ok: true });
  });

  test("reload picks up external file changes", async () => {
    const dir = await tempDir();
    const path = join(dir, "settings.toml");
    await writeFile(path, 'theme = "light"\n', "utf8");

    const config = await createConfig()
      .useTomlFile(path, { name: "settings" })
      .load();

    const changes: unknown[] = [];
    config.onChange((next) => changes.push(next.value));

    await writeFile(path, 'theme = "dark"\n', "utf8");
    await config.reload();

    expect(config.require<string>("theme")).toBe("dark");
    expect(changes).toEqual([{ theme: "dark" }]);
  });

  test("watch reloads changed files", async () => {
    const dir = await tempDir();
    const path = join(dir, "watched.toml");
    await writeFile(path, 'theme = "light"\n', "utf8");

    const config = await createConfig()
      .useTomlFile(path, { name: "watched", watch: { debounceMs: 10 } })
      .load();

    try {
      const changed = waitForChange(config);
      await writeFile(path, 'theme = "dark"\n', "utf8");
      await changed;
      expect(config.require<string>("theme")).toBe("dark");
    } finally {
      config.dispose();
    }
  });

  test("watch observes optional files created after load", async () => {
    const dir = await tempDir();
    const path = join(dir, "created.toml");

    const config = await createConfig()
      .useDefaults({ theme: "light" })
      .useTomlFile(path, {
        required: false,
        watch: { debounceMs: 10 },
      })
      .load();

    try {
      const changed = waitForChange(config);
      await writeFile(path, 'theme = "dark"\n', "utf8");
      await changed;
      expect(config.require<string>("theme")).toBe("dark");
    } finally {
      config.dispose();
    }
  });

  test("array trace includes winning file path metadata", async () => {
    const dir = await tempDir();
    const first = join(dir, "first.toml");
    const second = join(dir, "second.toml");
    await writeFile(first, 'items = ["a"]\n', "utf8");
    await writeFile(second, 'items = ["b"]\n', "utf8");

    const config = await createConfig()
      .useTomlFile(first)
      .useTomlFile(second)
      .load();

    const winning = config.getTrace("items").find((entry) => entry.effective);
    expect(winning?.meta?.path).toBe(second);
  });
});

async function tempDir(): Promise<string> {
  const dir = await mkdtemp(join(tmpdir(), "confkit-"));
  dirs.push(dir);
  return dir;
}

function waitForChange(config: { onChange(listener: () => void): () => void }) {
  return new Promise<void>((resolve, reject) => {
    const timeout = setTimeout(() => {
      unsubscribe();
      reject(new Error("Timed out waiting for config change"));
    }, 2_000);
    const unsubscribe = config.onChange(() => {
      clearTimeout(timeout);
      unsubscribe();
      resolve();
    });
  });
}
