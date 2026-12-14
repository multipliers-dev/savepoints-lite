import { createHash } from "node:crypto";
import { spawnSync } from "node:child_process";
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  statSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, it, expect, afterEach } from "vitest";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const CANONICAL_TEAM_HARNESS_SHA = "09e837f";

/** SHA-256 of team-harness scripts at merge commit 09e837f (canonical-lifecycle-release). */
const CANONICAL_SCRIPT_SHA256 = {
  "scripts/ensure-hooks.sh":
    "a453df567a7739b18a837c97c446514b9d69cfaeca4acc48abae0c177fc66b2a",
  "scripts/prepare-git-hooks.sh":
    "d696b775f6237745c5e1fa2d921ed8517db858cdeb3bddec7b10921a13372f4f",
  "scripts/verify-git-hooks.sh":
    "2d7466b9681b75714687ad28148f972d6f5e5d04149451f5aa6965b58b0b2f22",
  "scripts/husky-shim-repair.sh":
    "852caeebcb759c92dcd4a167e6618dca3cfda95ff0b1e130b89d75075c1f15fa",
  "scripts/session-ensure-git-hooks.sh":
    "e90ee33e3c06555146f359e456bd752571ba3907a781a1a92671385ed65518dd",
  "scripts/cloud-agent-start.sh":
    "18e330c6c0d4a59d44af57c25b775d86cbc6fe4333da9ded5dc8dbc9c7c2fa06",
};

const vendoredLayer1 = [
  "scripts/ensure-hooks.sh",
  "scripts/prepare-git-hooks.sh",
  "scripts/verify-git-hooks.sh",
  "scripts/husky-shim-repair.sh",
  "scripts/session-ensure-git-hooks.sh",
  "scripts/cloud-agent-start.sh",
];

function read(rel) {
  return readFileSync(join(root, rel), "utf8");
}

function sha256File(rel) {
  return createHash("sha256")
    .update(readFileSync(join(root, rel)))
    .digest("hex");
}

function expectExecutable(path) {
  expect(statSync(path).mode & 0o111, `${path} must be executable`).toBeTruthy();
}

const tempDirs = [];

afterEach(() => {
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop();
    if (dir) rmSync(dir, { recursive: true, force: true });
  }
});

describe("Cloud Agent lifecycle (team-harness canonical)", () => {
  it("environment.json uses start-only cloud-agent-start (C2 / P9)", () => {
    const env = JSON.parse(read(".cursor/environment.json"));
    expect(env.install).toBe("npm ci");
    expect(env.start).toBe("sh scripts/cloud-agent-start.sh");
    expect(env.start).not.toContain("session-path");
    expect(env.start).not.toContain("ensure-hooks.sh");
  });

  it("sessionStart hook is exec-only wrapper to session-ensure-git-hooks.sh (C4)", () => {
    const hook = read(".cursor/hooks/ensure-git-hooks.sh").trimEnd();
    expect(hook).toBe(
      [
        "#!/usr/bin/env sh",
        'exec sh "$(git rev-parse --show-toplevel 2>/dev/null)/scripts/session-ensure-git-hooks.sh" "$@"',
      ].join("\n"),
    );
    expect(read(".cursor/hooks/ensure-git-hooks.sh")).not.toContain(
      "ENSURE_HOOKS_MODE=wait",
    );
  });

  it("cloud-agent-start blocks on ensure-hooks wait without sourcing session-path (D11 / P9)", () => {
    const start = read("scripts/cloud-agent-start.sh");
    expect(start).toContain("ENSURE_HOOKS_MODE=wait");
    expect(start).toContain("ENSURE_HOOKS_START_WAIT_SECS:-120");
    expect(start).toContain("ensure-hooks.sh");
    expect(start).not.toContain('. "$SCRIPT_DIR/cloud-agent-session-path.sh"');
    expect(existsSync(join(root, "scripts/cloud-agent-session-path.sh"))).toBe(
      false,
    );
    expect(existsSync(join(root, "scripts/cloud-agent-install.sh"))).toBe(false);
  });

  it(`Layer-1 + start scripts are byte-identical to team-harness ${CANONICAL_TEAM_HARNESS_SHA} (C3)`, () => {
    for (const rel of vendoredLayer1) {
      expect(sha256File(rel)).toBe(CANONICAL_SCRIPT_SHA256[rel]);
    }
    const marketplaceRoot =
      process.env.TEAM_HARNESS_CANONICAL_ROOT ??
      join(root, "..", "cursor-team-marketplace");
    if (!existsSync(join(marketplaceRoot, ".git"))) {
      return;
    }
    for (const rel of vendoredLayer1) {
      const base = rel.replace("scripts/", "");
      const show = spawnSync(
        "git",
        [
          "-C",
          marketplaceRoot,
          "show",
          `${CANONICAL_TEAM_HARNESS_SHA}:plugins/team-harness/scripts/${base}`,
        ],
        { encoding: "buffer" },
      );
      expect(show.status).toBe(0);
      expect(Buffer.compare(readFileSync(join(root, rel)), show.stdout)).toBe(0);
    }
  });

  it("keeps portable hook scripts executable", () => {
    for (const rel of vendoredLayer1) {
      expectExecutable(join(root, rel));
    }
    expectExecutable(join(root, ".cursor/hooks/ensure-git-hooks.sh"));
  });

  it("session-ensure-git-hooks is fail-open with HOOKS NOT RUNNABLE warning (D11)", () => {
    expect(read("scripts/session-ensure-git-hooks.sh")).toContain(
      "HOOKS NOT RUNNABLE",
    );
    const result = spawnSync(
      "sh",
      [join(root, ".cursor/hooks/ensure-git-hooks.sh")],
      { cwd: root, encoding: "utf8" },
    );
    expect(result.status).toBe(0);
  });
});
