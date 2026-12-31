import assert from "node:assert/strict";
import { mkdir } from "node:fs/promises";
import path from "node:path";
import test from "node:test";

import { claudeCodeAdapter } from "../src/adapters/claude-code";
import { locateClaudeCodeRoot } from "../src/adapters/claude-code/location";
import { codexAdapter } from "../src/adapters/codex";
import { locateCodexTargets } from "../src/adapters/codex/location";
import { copilotAdapter } from "../src/adapters/copilot";
import { locateCopilotRoot } from "../src/adapters/copilot/location";
import { runCli } from "../src/cli/main";
import { resolveTargetRoots } from "../src/cli/target-root";
import { withTemporaryRoot } from "./helpers";

const SOURCE_ROOT = path.resolve(import.meta.dirname, "..");

test("WS2 harness home helpers use consistent empty-string fallbacks", () => {
  const home = "/home/example";
  assert.equal(
    locateCopilotRoot({
      scope: "user",
      env: { COPILOT_HOME: "" },
      homeDirectory: home,
    }).root,
    path.join(home, ".copilot"),
  );
  assert.equal(
    locateClaudeCodeRoot({
      scope: "user",
      env: { CLAUDE_CONFIG_DIR: "" },
      homeDirectory: home,
    }).root,
    path.join(home, ".claude"),
  );
  assert.equal(
    locateCodexTargets({
      scope: "user",
      env: { CODEX_HOME: "" },
      homeDirectory: home,
    })[1].root,
    path.join(home, ".codex"),
  );
});

test("WS2 Claude Code rejects an explicit Copilot user root collision", async () => {
  await withTemporaryRoot("agent-toolkit-harness-", async (home) => {
    const env = {
      COPILOT_HOME: "",
      CLAUDE_CONFIG_DIR: path.join(home, ".copilot"),
    };
    await assert.rejects(
      runCli(["install", "--scope", "user", "--harness", "claude-code"], {
        sourceRoot: SOURCE_ROOT,
        homeDirectory: home,
        env,
      }),
      /resolve to the same directory/,
    );
  });
});

test("WS2 Codex rejects an explicit Copilot user root collision", async () => {
  await withTemporaryRoot("agent-toolkit-harness-", async (home) => {
    const env = {
      COPILOT_HOME: "",
      CODEX_HOME: path.join(home, ".copilot"),
    };
    await assert.rejects(
      runCli(
        [
          "install",
          "--scope",
          "user",
          "--harness",
          "codex",
          "--accept-degraded",
        ],
        {
          sourceRoot: SOURCE_ROOT,
          homeDirectory: home,
          env,
        },
      ),
      /resolve to the same directory/,
    );
  });
});

test("WS2 Copilot rejects the Claude Code user root as a collision", async () => {
  await withTemporaryRoot("agent-toolkit-harness-", async (home) => {
    const env = { COPILOT_HOME: path.join(home, ".claude") };
    await assert.rejects(
      runCli(["install", "--scope", "user", "--harness", "copilot"], {
        sourceRoot: SOURCE_ROOT,
        homeDirectory: home,
        env,
      }),
      /resolve to the same directory/,
    );
  });
});

test("WS2 distinct default harness roots do not conflict", async () => {
  await withTemporaryRoot("agent-toolkit-harness-", async (home) => {
    await mkdir(home, { recursive: true });
    for (const adapter of [copilotAdapter, claudeCodeAdapter, codexAdapter]) {
      const locations = await resolveTargetRoots(
        adapter,
        { scope: "user" },
        { env: {}, homeDirectory: home },
      );
      assert.ok(locations.length > 0);
    }
  });
});
