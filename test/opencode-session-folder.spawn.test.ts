import { beforeEach, describe, expect, test } from "bun:test";
import { mkdirSync } from "node:fs";
import { resolve } from "node:path";
import { reload } from "../src/core/settings";
import { addOpinion } from "../src/opinions/adaptation-rules";
import { appendEvent } from "../src/progress/progress-tree";
import { writeProject } from "../src/progress/projects";
import { fakeProject, projectsHome } from "./lib/projects-lib-fixture";
import { removeOnceReleased } from "./lib/remove-once-released";
import { outsideRepoHome } from "./lib/test-home";

// One opencode server serves sessions of many folders, so neither the folder it
// started in nor the one a plugin instance loaded in says where a session works.

const HOME = projectsHome(import.meta.file);
const FOLDERS = outsideRepoHome(import.meta.file);

let shop: string;
let blog: string;

function project(name: string): string {
  const path = resolve(FOLDERS, name);
  mkdirSync(resolve(path, ".git"), { recursive: true });
  writeProject(fakeProject({ name, path, remote: `github.com/demo/${name}` }));
  addOpinion({ when: `In ${name}`, steering: "Do it so.", evidence: [] }, [name]);
  appendEvent(name, `${name}-node`, "open", { title: `${name} work`, parent: null });

  return path;
}

beforeEach(() => {
  process.env.PAL_AGENT = "opencode";
  removeOnceReleased(HOME);
  mkdirSync(resolve(HOME, "memory"), { recursive: true });
  reload();
  shop = project("shop");
  blog = project("blog");
  process.env.CLAUDE_PROJECT_DIR = shop;
});

type Get = () => Promise<unknown>;

const NO_FOLDER: Record<string, Get> = {
  throws: async () => {
    throw new Error("no such session");
  },
  "returns an error": async () => ({ error: { name: "NotFoundError" } }),
  "never answers": () => new Promise(() => {}),
};

const palPlugin = async () =>
  (await import("../src/targets/opencode/plugin")).default as never as {
    // biome-ignore lint/suspicious/noExplicitAny: opencode's own types
    server(input: unknown): Promise<Record<string, any>>;
    setup(ctx: unknown): Promise<unknown>;
  };

interface Texts {
  start: string;
  prompt: string;
}

async function v1Texts(get: Get): Promise<Texts> {
  const hooks = await (await palPlugin()).server({
    directory: shop,
    client: { session: { get } },
  });
  const system: string[] = [];
  await hooks["experimental.chat.system.transform"]({ sessionID: "oc1" }, { system });
  const output = { parts: [{ type: "text", text: "go on" }] };
  await hooks["chat.message"]({ sessionID: "oc1" }, output);

  return { start: system.join("\n"), prompt: output.parts[0].text };
}

type Hook = (event: Record<string, unknown>) => Promise<void>;

async function v2Texts(get: Get): Promise<Texts> {
  const hooks = new Map<string, Hook>();
  const hook = async (name: string, run: Hook) => hooks.set(name, run);
  await (await palPlugin()).setup({
    location: { directory: shop },
    tool: { hook },
    permission: { hook },
    shell: { hook },
    session: { hook, get },
    event: { subscribe: async function* () {} },
  });
  const system: { text: string }[] = [];
  await hooks.get("prompt")?.({ sessionID: "oc2", prompt: { text: "go on" } });
  await hooks.get("context")?.({ sessionID: "oc2", system });

  return { start: system[0]?.text ?? "", prompt: system[1]?.text ?? "" };
}

describe.each([
  ["1.x", v1Texts],
  ["2.x", v2Texts],
])("the text opencode %s is given for one session", (_, textsFor) => {
  test("is that of the session's own folder, not of the one opencode started in", async () => {
    const { start, prompt } = await textsFor(async () => ({
      data: { directory: blog },
      location: { directory: blog },
    }));

    expect(start).toContain("- In blog: Do it so.");
    expect(start).toContain("blog work");
    expect(start).not.toContain("- In shop: Do it so.");
    expect(start).not.toContain("shop work");
    expect(prompt).toContain("Progress: blog root");
    expect(prompt).not.toContain("shop");
  });

  test.each(Object.entries(NO_FOLDER))(
    "has no project's rules when opencode %s",
    async (_case, get) => {
      const { start, prompt } = await textsFor(get);

      expect(start).not.toContain("Opinions for");
      expect(start).not.toContain("Do it so.");
      expect(start).toContain("shop work");
      expect(prompt).toContain("Progress: shop root");
    },
    4_000
  );
});
