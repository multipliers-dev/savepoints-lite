import { spawnSync } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, describe, expect, it } from "vitest";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const buildScript = join(root, "scripts/build-validate.mjs");

const tempDirs = [];

function gitConfig(args, cwd = root) {
  return spawnSync("git", ["config", ...args], { cwd, encoding: "utf8" });
}

afterEach(() => {
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop();
    if (dir) rmSync(dir, { recursive: true, force: true });
  }
});

describe("npm pack --json stdout contract", () => {
  it("build-validate emits success only on stderr", () => {
    const result = spawnSync(process.execPath, [buildScript], {
      cwd: root,
      encoding: "utf8",
    });
    expect(result.status).toBe(0);
    expect(result.stdout).toBe("");
    expect(result.stderr).toMatch(/ok built .+savepoints-lite-validate\.mjs/);
  });

  it("full npm pack --json is strict JSON with isolated local hook configuration", () => {
    const isolatedHome = mkdtempSync(join(tmpdir(), "savepoints-pack-home-"));
    const packDir = mkdtempSync(join(tmpdir(), "savepoints-pack-out-"));
    tempDirs.push(isolatedHome, packDir);

    const previousHooksPath = gitConfig([
      "--get",
      "core.hooksPath",
    ]);
    const hadHooksPath = previousHooksPath.status === 0;
    const savedPath = hadHooksPath ? previousHooksPath.stdout.trim() : "";

    gitConfig(["core.hooksPath", ".husky/_"]);

    const result = spawnSync(
      "npm",
      ["pack", "--json", "--pack-destination", packDir],
      {
        cwd: root,
        encoding: "utf8",
        env: {
          ...process.env,
          HOME: isolatedHome,
          CI: "true",
          HUSKY: "0",
        },
      },
    );

    if (hadHooksPath) {
      gitConfig(["core.hooksPath", savedPath]);
    } else {
      gitConfig(["--unset", "core.hooksPath"]);
    }

    expect(result.status, result.stderr).toBe(0);
    const trimmed = result.stdout.trim();
    expect(() => JSON.parse(trimmed)).not.toThrow();
    const packs = JSON.parse(trimmed);
    expect(Array.isArray(packs)).toBe(true);
    expect(packs).toHaveLength(1);
    expect(packs[0].name).toBe("@multipliers-dev/savepoints-lite");
  });
});