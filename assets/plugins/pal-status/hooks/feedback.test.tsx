import type { On } from "claude-code";
import { type Engine, expect, mock, test } from "claude-code/testing";

const SHORT = { id: "skill-1", text: "Would this fix it?", reasons: ["The step: push"] };
const LONG = { id: "rule-2", text: `Should I ${"x".repeat(200)}`, reasons: ["because"] };
const WIDE = { id: "rule-3", text: "規".repeat(75), reasons: [] };

const band = (surface: "terminal" | "desktop" = "terminal", more = {}) =>
  ({
    plugin: "pal-status",
    component: "AbovePrompt",
    requestId: "band",
    surface,
    props: {
      hasSurvey: false,
      isCollapsed: false,
      isWorking: false,
      maxRows: 10,
      bodyColumns: 120,
      scroll: { offset: 0, bodyRows: 10 },
      view: {},
      ...more,
    },
  }) as never;

const PANEL = {
  plugin: "pal-status",
  component: "Pane",
  requestId: "pal-feedback",
  surface: "terminal",
  props: {
    title: "PAL asks",
    isFocused: false,
    bodyColumns: 60,
    placement: "dock",
    scroll: { offset: 0, bodyRows: 20 },
    view: {},
  },
} as never;

const typed = (kind = "composer") => ({ text: "hi", origin: { kind } }) as never;

/** Stands for the engine and for `pal`; returns every `pal cli feedback` call. */
function engine(on: On, question: object | null = SHORT, open = [SHORT, LONG]) {
  const calls: string[] = [];
  const opened: string[] = [];
  const toasts: string[] = [];
  const pal = { exitCode: 0, before: async (_: string) => {} };
  const clock = mock.clock(on);
  on("process.run", async (_, { argv }) => {
    const isPal = argv[0] === "pal";
    const call = argv.slice(3).join(" ");

    if (isPal) calls.push(call);

    if (isPal) await pal.before(call);
    const stdout = isPal ? JSON.stringify({ question, open }) : "{}";
    const exitCode = isPal ? pal.exitCode : 0;

    return { value: { exitCode, stdout, stderr: "" } } as never;
  });
  on("command.register", () => ({ value: { command: "pal-questions" } }));
  on("ui.toast", (_, e) => {
    toasts.push(String((e as { text?: string }).text));

    return { value: undefined } as never;
  });
  on("ui.open", (_, e) => {
    opened.push(e.id);

    return { value: { isPlaced: true } };
  });
  on("ui.close", () => ({ value: undefined }));
  on("session.start", (_, e) => ({ cwd: e.cwd }));
  on("session.end", () => ({ sessionId: "s" }) as never);
  on("prompt.submit", (_, e) => ({ text: e.text }));
  on("turn.complete", (_, e) => ({ text: e.answer }));
  on("ui.render", ($, e) => {
    const { Text } = $.ui.resolve(e);

    return <Text>engine</Text>;
  });

  return { calls, opened, toasts, pal, clock };
}

async function settled(): Promise<void> {
  for (let n = 0; n < 200; n++) await Promise.resolve();
}

async function start($: Engine, isInteractive = true): Promise<void> {
  await $.session.start({ cwd: "/", surface: "terminal", isInteractive } as never);
  await settled();
}

async function replied($: Engine, answer: string, more = {}): Promise<void> {
  const turn = { reason: "answer", answer, durationMs: 1, isAborted: false, turnId: "t" };
  await $.turn.complete({ ...turn, ...more } as never);
  await settled();
}

const answers = (calls: string[]) => calls.filter((call) => call.startsWith("answer"));
const passed = (calls: string[]) => calls.filter((call) => call.endsWith("--passed"));

for (const surface of ["terminal", "desktop"] as const)
  test(`a click is saved after the time to undo it, on ${surface}`, async ($, on) => {
    const { calls, clock } = engine(on);
    await start($);
    const ui = await $.ui.mount(band(surface));
    await ui.press({ key: "yes" });
    expect((await ui.find({ type: "Text", text: /^Saved/ }))?.text).toBe("Saved: Yes");
    expect(answers(calls)).toEqual([]);
    await clock.advance(10_000);
    expect(answers(calls)).toEqual(["answer skill-1 yes --from row"]);
    await ui.unmount();
  });

test("undo brings the question back and nothing is saved", async ($, on) => {
  const { calls, clock } = engine(on);
  await start($);
  const ui = await $.ui.mount(band());
  await ui.press({ key: "no" });
  await ui.press({ key: "undo" });
  await clock.advance(20_000);
  expect(answers(calls)).toEqual([]);
  expect((await ui.find({ key: "yes" }))?.type).toBe("Button");
  await ui.unmount();
});

test("the end of the session saves a click that still waits", async ($, on) => {
  const { calls } = engine(on);
  await start($);
  const ui = await $.ui.mount(band());
  await ui.press({ key: "yes" });
  await $.session.end({ reason: "other" } as never);
  expect(answers(calls)).toEqual(["answer skill-1 yes --from row"]);
  await ui.unmount();
});

test("the next message saves a click at once, and once only", async ($, on) => {
  const { calls, clock } = engine(on);
  await start($);
  const ui = await $.ui.mount(band());
  await ui.press({ key: "later" });
  await $.prompt.submit(typed());
  await clock.advance(20_000);
  expect(answers(calls)).toEqual(["answer skill-1 later --from row"]);
  await ui.unmount();
});

test("another click on the same question replaces the waiting one", async ($, on) => {
  const { calls, clock } = engine(on);
  await start($);
  const ui = await $.ui.mount(band());
  await ui.press({ key: "yes" });
  const panel = await $.ui.mount(PANEL);
  await panel.press({ key: "no-skill-1" });
  await clock.advance(20_000);
  expect(answers(calls)).toEqual(["answer skill-1 no --from row"]);
  await panel.unmount();
  await ui.unmount();
});

test("an answer that could not be saved is said out loud", async ($, on) => {
  const { toasts, pal, clock } = engine(on);
  await start($);
  const ui = await $.ui.mount(band());
  pal.exitCode = 1;
  await ui.press({ key: "yes" });
  await clock.advance(10_000);
  expect(toasts.length).toBe(1);
  await ui.unmount();
});

test("a slow look that began before the answer brings nothing back", async ($, on) => {
  const { pal, clock } = engine(on);
  await start($);
  let release = () => {};
  const held = new Promise<void>((done) => {
    release = done;
  });
  pal.before = (call) => (call.startsWith("now") ? held : Promise.resolve());
  const ui = await $.ui.mount(band());
  await replied($, "done");
  await ui.press({ key: "yes" });
  await clock.advance(10_000);
  release();
  await settled();
  expect(await ui.find({ key: "yes" })).toBe(undefined);
  await ui.unmount();
});

test("nor does a look that began while the answer was being saved", async ($, on) => {
  const { calls, pal, clock } = engine(on);
  await start($);
  let saved = () => {};
  const saving = new Promise<void>((done) => {
    saved = done;
  });
  let looked = () => {};
  const looking = new Promise<void>((done) => {
    looked = done;
  });
  pal.before = (call) => (call.startsWith("answer") ? saving : looking);
  const ui = await $.ui.mount(band());
  await ui.press({ key: "yes" });
  const passing = clock.advance(10_000);

  for (let n = 0; n < 50; n++) await ui.find({ key: "undo" });
  expect(answers(calls).length).toBe(1);
  await replied($, "done");
  expect(calls.at(-1)).toContain("now");
  saved();
  await settled();
  looked();
  await settled();
  await passing;
  expect(await ui.find({ key: "yes" })).toBe(undefined);
  await ui.unmount();
});

test("only a typed message past a visible question is counted", async ($, on) => {
  const { calls } = engine(on);
  await start($);

  for (const more of [{ isWorking: true }, { isCollapsed: true }]) {
    const hidden = await $.ui.mount(band("terminal", more));
    await $.prompt.submit(typed());
    await hidden.unmount();
  }

  const ui = await $.ui.mount(band());
  await $.prompt.submit(typed("unclassified"));
  expect(passed(calls)).toEqual([]);
  await $.prompt.submit(typed());
  await settled();
  expect(passed(calls)).toEqual(["now --shown skill-1 --passed"]);
  await ui.unmount();
});

test("the row steps aside for work, a survey and a subagent's view", async ($, on) => {
  engine(on);
  await start($);

  for (const more of [
    { isWorking: true },
    { hasSurvey: true },
    { view: { agentId: "a" } },
  ]) {
    const ui = await $.ui.mount(band("terminal", more));
    expect(await ui.find({ key: "yes" })).toBe(undefined);
    await ui.unmount();
  }
});

test("while a reply offers numbered choices, a digit is the agent's", async ($, on) => {
  const { calls } = engine(on);
  await start($);
  const ui = await $.ui.mount(band());
  await replied($, "Which one?\n\n1. Ship it\n2. Wait");
  expect(await ui.find({ key: "yes" })).toBe(undefined);
  await $.prompt.submit(typed());
  await settled();
  expect(passed(calls)).toEqual([]);
  await replied($, "1. one\n2. two", { agentId: "helper" });
  expect(await ui.find({ key: "yes" })).toBe(undefined);

  for (const reply of ["I did:\n1. this\n2. that", "Shall I go on?", "Ok?\n2027 it is"]) {
    await replied($, reply);
    expect((await ui.find({ key: "yes" }))?.type).toBe("Button");
  }

  for (const choices of [
    "Which?\n1 - a",
    "Which?\n**1** - a",
    "Which?\n**Option 1:** a",
    "Which?\n| 1 | a |",
    "Which?\n1️⃣ a",
    "Pick one:\n1) a",
  ]) {
    await replied($, choices);
    expect(await ui.find({ key: "yes" })).toBe(undefined);
  }

  await ui.unmount();
});

test("a session nobody sits at asks nothing", async ($, on) => {
  const { calls } = engine(on);
  await start($, false);
  await replied($, "done");
  expect(calls).toEqual([]);
});

test("a question that fits offers no more", async ($, on) => {
  engine(on);
  await start($);
  const ui = await $.ui.mount(band());
  expect(await ui.find({ key: "more" })).toBe(undefined);
  await ui.unmount();
});

for (const question of [LONG, WIDE])
  test(`only a click opens the rest of ${question.id}`, async ($, on) => {
    const { opened } = engine(on, question);
    await start($);
    const ui = await $.ui.mount(band());
    expect(opened).toEqual([]);
    await ui.press({ key: "more" });
    expect(opened).toEqual(["pal-feedback"]);
    await ui.unmount();
  });

test("the panel lists every open question and saves the one clicked", async ($, on) => {
  const { calls, clock } = engine(on);
  await start($);
  const ui = await $.ui.mount(PANEL);
  expect((await ui.find({ type: "Text", text: /because/ }))?.text).toContain("because");
  await ui.press({ key: "no-rule-2" });
  await clock.advance(10_000);
  expect(answers(calls)).toEqual(["answer rule-2 no --from panel"]);
  await ui.unmount();
});
