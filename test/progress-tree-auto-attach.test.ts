import { describe, expect, test } from "bun:test";
import { mkdirSync } from "node:fs";
import { resolve } from "node:path";
import { runPostToolHandlers } from "../src/hooks/lib/post-tool";
import { readEvents } from "../src/progress/progress-tree";
import { renderNodeDetail } from "../src/progress/progress-tree-render";
import {
  attach,
  attachments,
  openNode,
  PR,
  paths,
  SESSION,
  sessionStart,
  startEachTestInAFreshHome,
  tree,
} from "./lib/progress-tree-auto-attach-fixture";

startEachTestInAFreshHome(import.meta.file);

const runClaude = (command: string, stdout = "", extra: Record<string, unknown> = {}) =>
  runPostToolHandlers(
    {
      hook_event_name: "PostToolUse",
      session_id: SESSION,
      tool_name: "Bash",
      tool_input: { command },
      tool_response: { stdout, stderr: "", interrupted: false },
      ...extra,
    },
    ["--only=progress-tree"]
  );

describe("gh pr create attaches the PR", () => {
  test("a successful create attaches the printed URL to the active node", () => {
    openNode();
    runClaude("gh pr create --base canary --fill", `Creating pull request...\n${PR}\n`);
    expect(attachments()).toEqual([["n1", "pr", PR]]);
  });

  test("with no active node the session's node opens and takes the PR", () => {
    runClaude("gh pr create --fill", `${PR}\n`);
    const nodes = [...tree().nodes.values()];
    expect(nodes).toHaveLength(1);
    expect(tree().active).toBe(nodes[0].id);
    expect(nodes[0].artifacts.map((a) => [a.kind, a.ref])).toEqual([["pr", PR]]);
  });

  test("a failed call writes nothing", () => {
    openNode();
    const before = readEvents().length;
    runClaude("gh pr create --fill", "", {
      hook_event_name: "PostToolUseFailure",
      tool_response: undefined,
      error: `Exit code 1\n${PR}`,
    });
    expect(readEvents()).toHaveLength(before);
  });

  test("output with no PR URL writes nothing", () => {
    openNode();
    const before = readEvents().length;
    runClaude("gh pr create --fill", "a pull request already exists\n");
    expect(readEvents()).toHaveLength(before);
  });

  test.each(["view", "list", "checks", "merge"])("gh pr %s never attaches", (verb) => {
    openNode();
    const before = readEvents().length;
    runClaude(`gh pr ${verb} 42`, `title: x\n${PR}\n`);
    expect(readEvents()).toHaveLength(before);
  });

  test("a PR already attached by hand is not attached again", () => {
    openNode();
    attach("n1", "pr", PR);
    runClaude("gh pr create --fill", `${PR}\n`);
    expect(attachments()).toEqual([["n1", "pr", PR]]);
  });

  test("a broken progress-tree log never throws out of the hook", () => {
    mkdirSync(resolve(paths.home, "memory", "progress-tree", "events.jsonl"), {
      recursive: true,
    });
    expect(() => runClaude("gh pr create --fill", `${PR}\n`)).not.toThrow();
  });
});

describe("a published artifact attaches its URL", () => {
  const URL = "https://claude.ai/artifact/UaUjbDTmpECFALyrtswoFF";
  const published = { url: URL, title: "Suspect Van", seq: 1 };
  const runArtifact = (
    input: Record<string, unknown>,
    response: unknown = published,
    extra: Record<string, unknown> = {}
  ) =>
    runPostToolHandlers(
      {
        hook_event_name: "PostToolUse",
        session_id: SESSION,
        tool_name: "Artifact",
        tool_input: input,
        tool_response: response,
        ...extra,
      },
      ["--only=progress-tree"]
    );
  const labels = () =>
    [...tree().nodes.values()].flatMap((n) => n.artifacts.map((a) => a.label));

  test("a publish attaches the URL with the page's title to the active node", () => {
    openNode();
    runArtifact({ file_path: "/tmp/van.html", icon: "car" });
    expect(attachments()).toEqual([["n1", "artifact", URL]]);
    expect(labels()).toEqual(["Suspect Van"]);
  });

  test("an explicit publish action attaches too", () => {
    openNode();
    runArtifact({ action: "publish", file_path: "/tmp/van.html" });
    expect(attachments()).toEqual([["n1", "artifact", URL]]);
  });

  test("with no active node the session's node opens and takes the artifact", () => {
    runArtifact({ file_path: "/tmp/van.html" });
    const nodes = [...tree().nodes.values()];
    expect(nodes).toHaveLength(1);
    expect(nodes[0].artifacts.map((a) => [a.kind, a.ref])).toEqual([["artifact", URL]]);
  });

  test("a republish of the same page is not attached again", () => {
    openNode();
    runArtifact({ file_path: "/tmp/van.html" });
    runArtifact({ file_path: "/tmp/van.html" }, { ...published, seq: 2 });
    expect(attachments()).toEqual([["n1", "artifact", URL]]);
  });

  test.each([
    ["read", { action: "read", url: URL }, published],
    ["list", { action: "list" }, { artifacts: [{ url: URL }], total: 1 }],
    ["delete", { action: "delete", url: URL }, { artifact_delete: { url: URL } }],
    ["open", { action: "open", url: URL }, published],
    ["an asset upload", { url: URL, file_path: "/tmp/a.png", asset: true }, published],
  ])("%s attaches nothing", (_, input, response) => {
    openNode();
    const before = readEvents().length;
    runArtifact(input, response);
    expect(readEvents()).toHaveLength(before);
  });

  test("a failed publish attaches nothing", () => {
    openNode();
    const before = readEvents().length;
    runArtifact({ file_path: "/tmp/van.html" }, undefined, {
      hook_event_name: "PostToolUseFailure",
      error: "Publish refused",
    });
    expect(readEvents()).toHaveLength(before);
  });

  test("a result with no URL attaches nothing", () => {
    openNode();
    const before = readEvents().length;
    runArtifact({ file_path: "/tmp/van.html" }, "Published somewhere");
    expect(readEvents()).toHaveLength(before);
  });

  test("Claude Code runs the progress-tree handler on Artifact calls", async () => {
    const settings = await Bun.file(
      resolve(import.meta.dir, "../assets/templates/settings.claude.json")
    ).json();
    const matchers = (
      settings.hooks.PostToolUse as { matcher: string; hooks: { command: string }[] }[]
    )
      .filter((h) => h.hooks.some((c) => c.command.includes("--only=progress-tree")))
      .map((h) => h.matcher);
    expect(matchers.some((m) => new RegExp(`^(?:${m})$`).test("Artifact"))).toBe(true);
  });
});

describe("one payload shape per agent", () => {
  const create = "gh pr create --fill";
  const out = `${PR}\n`;
  const shapes: [string, Record<string, unknown>][] = [
    [
      "codex",
      {
        hook_event_name: "PostToolUse",
        session_id: SESSION,
        tool_name: "Bash",
        tool_input: { command: create },
        tool_response: out,
      },
    ],
    [
      "cursor",
      {
        hook_event_name: "postToolUse",
        conversation_id: SESSION,
        tool_name: "Shell",
        tool_input: { command: create },
        tool_output: out,
      },
    ],
    [
      "copilot",
      {
        sessionId: SESSION,
        toolName: "bash",
        toolArgs: JSON.stringify({ command: create }),
        toolResult: { resultType: "success", textResultForLlm: out },
      },
    ],
    [
      "antigravity",
      {
        hook_event_name: "PostToolUse",
        session_id: SESSION,
        toolCall: { name: "run_command", args: { CommandLine: create } },
        tool_response: out,
      },
    ],
    [
      "opencode",
      {
        tool_name: "bash",
        tool_input: { command: create },
        session_id: SESSION,
        tool_response: out,
      },
    ],
  ];

  test.each(shapes)("%s: the URL reaches the active node", (agent, payload) => {
    process.env.PAL_AGENT = agent;
    openNode();
    runPostToolHandlers(payload, ["--only=progress-tree"]);
    expect(attachments()).toEqual([["n1", "pr", PR]]);
  });

  test("copilot: a failed result writes nothing", () => {
    process.env.PAL_AGENT = "copilot";
    openNode();
    const before = readEvents().length;
    runPostToolHandlers(
      {
        sessionId: SESSION,
        toolName: "bash",
        toolArgs: JSON.stringify({ command: create }),
        toolResult: { resultType: "failure", textResultForLlm: out },
      },
      ["--only=progress-tree"]
    );
    expect(readEvents()).toHaveLength(before);
  });

  test("Claude Code's post-tool registration runs the progress-tree handler", async () => {
    const template = await Bun.file(
      resolve(import.meta.dir, "../assets/templates/settings.claude.json")
    ).text();
    expect(template).toContain(
      "PostToolOrchestrator.ts --agent=claude --only=progress-tree"
    );
  });
});

describe("a run of the retired dark factory", () => {
  const OLD_RUN = "dark-factory:2026-10-20-some-task";

  test("stays on the node it was recorded on, and starting its script records no other", () => {
    openNode();
    attach("n1", "run", OLD_RUN);
    runClaude("node /plugins/dark-factory/scripts/build.mjs 2026-12-30-another-task");
    sessionStart();

    expect(attachments()).toEqual([["n1", "run", OLD_RUN]]);
    const [node] = tree().nodes.values();
    expect(renderNodeDetail(tree(), node)).toContain(`run ${OLD_RUN}`);
  });
});
