import { spawnSync } from "node:child_process";
import { copyFileSync, mkdirSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, describe, expect, it } from "vitest";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const buildScript = join(root, "scripts/build-validate.mjs");

const tempDirs = [];

function run(cmd, args, options = {}) {
  return spawnSync(cmd, args, { encoding: "utf8", ...options });
}

function snapshotCheckoutGitLocalConfig() {
  const list = run("git", ["config", "--local", "--list"], { cwd: root });
  expect(list.status).toBe(0);
  return list.stdout;
}

function applyWorkingTreeToClone(sourceRoot, cloneRoot) {
  const status = run("git", ["status", "--porcelain"], { cwd: sourceRoot });
  expect(status.status).toBe(0);
  for (const line of status.stdout.split("\n")) {
    if (!line.trim()) continue;
    if (line.startsWith("!!")) continue;
    const path = line.startsWith("??")
      ? line.slice(3).trim()
      : line.slice(3).trim();
    if (!path) continue;
    const src = join(sourceRoot, path);
    const dest = join(cloneRoot, path);
    mkdirSync(dirname(dest), { recursive: true });
    copyFileSync(src, dest);
  }
}

/**
 * Disposable clone with isolated HOME and local core.hooksPath — never mutates
 * the source checkout's Git configuration.
 */
function prepareDisposablePackRepo(sourceRoot) {
  const isolatedHome = mkdtempSync(join(tmpdir(), "savepoints-pack-home-"));
  const packDir = mkdtempSync(join(tmpdir(), "savepoints-pack-out-"));
  const cloneRoot = mkdtempSync(join(tmpdir(), "savepoints-pack-clone-"));
  tempDirs.push(isolatedHome, packDir, cloneRoot);

  const clone = run("git", ["clone", "--no-local", sourceRoot, cloneRoot]);
  expect(clone.status, clone.stderr).toBe(0);

  applyWorkingTreeToClone(sourceRoot, cloneRoot);

  const hooks = run("git", ["config", "core.hooksPath", ".husky/_"], {
    cwd: cloneRoot,
  });
  expect(hooks.status, hooks.stderr).toBe(0);

  const ci = run("npm", ["ci", "--ignore-scripts"], {
    cwd: cloneRoot,
    env: { ...process.env, HOME: isolatedHome, CI: "true", HUSKY: "0" },
  });
  expect(ci.status, ci.stderr).toBe(0);

  return { cloneRoot, packDir, isolatedHome };
}

afterEach(() => {
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop();
    if (dir) rmSync(dir, { recursive: true, force: true });
  }
});

describe.sequential("npm pack --json stdout contract", () => {
  it("build-validate emits success only on stderr", () => {
    const result = run(process.execPath, [buildScript], { cwd: root });
    expect(result.status).toBe(0);
    expect(result.stdout).toBe("");
    expect(result.stderr).toMatch(/ok built .+savepoints-lite-validate\.mjs/);
  });

  it(
    "full npm pack --json is strict JSON in a disposable repo with local hooks",
    () => {
    const localConfigBefore = snapshotCheckoutGitLocalConfig();
    let disposable;

    try {
      disposable = prepareDisposablePackRepo(root);

      const result = run(
        "npm",
        ["pack", "--json", "--pack-destination", disposable.packDir],
        {
          cwd: disposable.cloneRoot,
          env: {
            ...process.env,
            HOME: disposable.isolatedHome,
            CI: "true",
            HUSKY: "0",
          },
        },
      );

      expect(result.status, result.stderr).toBe(0);
      const trimmed = result.stdout.trim();
      expect(() => JSON.parse(trimmed)).not.toThrow();
      const packs = JSON.parse(trimmed);
      expect(Array.isArray(packs)).toBe(true);
      expect(packs).toHaveLength(1);
      expect(packs[0].name).toBe("@multipliers-dev/savepoints-lite");
    } finally {
      while (tempDirs.length > 0) {
        const dir = tempDirs.pop();
        if (dir) rmSync(dir, { recursive: true, force: true });
      }
    }

    const localConfigAfter = snapshotCheckoutGitLocalConfig();
    expect(localConfigAfter).toBe(localConfigBefore);
    },
    120_000,
  );
});