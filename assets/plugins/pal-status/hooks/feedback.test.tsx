import type { On } from "claude-code";
import { expect, mock, test } from "claude-code/testing";

const SHORT = { id: "skill-1", text: "Would this fix it?", reasons: ["The step: push"] };
const LONG = { id: "rule-2", text: `Should I ${"x".repeat(200)}`, reasons: ["because"] };

const band = (surface: "terminal" | "desktop", more = {}) =>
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

const typed = { text: "hi", origin: { kind: "composer" } } as never;
const start = (isInteractive = true) =>
  ({ cwd: "/", surface: "terminal", isInteractive }) as never;

/** Stands for the engine and for `pal`; returns every `pal cli feedback` call. */
function engine(on: On, question: object | null = SHORT, open = [SHORT, LONG]) {
  const calls: string[] = [];
  const opened: string[] = [];
  const clock = mock.clock(on);
  on("process.run", (_, { argv }) => {
    const isPal = argv[0] === "pal";
    if (isPal) calls.push(argv.slice(3).join(" "));
    const stdout = isPal ? JSON.stringify({ question, open }) : "{}";

    return { value: { exitCode: 0, stdout, stderr: "" } } as never;
  });
  on("command.register", () => ({ value: { command: "pal-questions" } }));
  on("ui.open", (_, e) => {
    opened.push(e.id);

    return { value: { isPlaced: true } };
  });
  on("ui.close", () => ({ value: undefined }));
  on("session.start", (_, e) => ({ cwd: e.cwd }));
  on("session.end", () => ({ sessionId: "s" }) as never);
  on("prompt.submit", (_, e) => ({ text: e.text }));
  on("ui.render", ($, e) => {
    const { Text } = $.ui.resolve(e);

    return <Text>engine</Text>;
  });

  return { calls, opened, clock };
}

const answers = (calls: string[]) => calls.filter((call) => call.startsWith("answer"));

for (const surface of ["terminal", "desktop"] as const)
  test(`a click is saved after the time to undo it, on ${surface}`, async ($, on) => {
    const { calls, clock } = engine(on);
    await $.session.start(start());
    const ui = await $.ui.mount(band(surface));
    await ui.press({ key: "yes" });
    expect((await ui.find({ type: "Text", text: /^Saved/ }))?.text).toBe("Saved: Yes");
    expect(answers(calls)).toEqual([]);
    await clock.advance(10_000);
    expect(answers(calls)).toEqual(["answer skill-1 yes --row"]);
    await ui.unmount();
  });

test("undo brings the question back and nothing is saved", async ($, on) => {
  const { calls, clock } = engine(on);
  await $.session.start(start());
  const ui = await $.ui.mount(band("terminal"));
  await ui.press({ key: "no" });
  await ui.press({ key: "undo" });
  await clock.advance(20_000);
  expect(answers(calls)).toEqual([]);
  expect((await ui.find({ key: "yes" }))?.type).toBe("Button");
  await ui.unmount();
});

test("the end of the session saves a click that still waits", async ($, on) => {
  const { calls } = engine(on);
  await $.session.start(start());
  const ui = await $.ui.mount(band("terminal"));
  await ui.press({ key: "yes" });
  await $.session.end({ reason: "other" } as never);
  expect(answers(calls)).toEqual(["answer skill-1 yes --row"]);
  await ui.unmount();
});

test("the next message saves a click at once, and once only", async ($, on) => {
  const { calls, clock } = engine(on);
  await $.session.start(start());
  const ui = await $.ui.mount(band("terminal"));
  await ui.press({ key: "later" });
  await $.prompt.submit(typed);
  await clock.advance(20_000);
  expect(answers(calls)).toEqual(["answer skill-1 later --row"]);
  await ui.unmount();
});

test("a message past a visible question is counted, one past a hidden row is not", async ($, on) => {
  const { calls } = engine(on);
  await $.session.start(start());
  const hidden = await $.ui.mount(band("terminal", { isWorking: true }));
  await $.prompt.submit(typed);
  expect(calls).toEqual(["now"]);
  await hidden.unmount();
  const ui = await $.ui.mount(band("terminal"));
  await $.prompt.submit(typed);
  expect(calls).toEqual(["now", "now --past skill-1"]);
  await ui.unmount();
});

test("the row steps aside for work, a survey and a subagent's view", async ($, on) => {
  engine(on);
  await $.session.start(start());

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

test("a session nobody sits at asks nothing", async ($, on) => {
  const { calls } = engine(on);
  await $.session.start(start(false));
  expect(calls).toEqual([]);
});

test("only a question that does not fit offers more, and only a click opens it", async ($, on) => {
  const { opened } = engine(on, LONG);
  await $.session.start(start());
  const ui = await $.ui.mount(band("terminal"));
  expect(opened).toEqual([]);
  await ui.press({ key: "more" });
  expect(opened).toEqual(["pal-feedback"]);
  await ui.unmount();
});

test("the panel lists every open question and saves the one clicked", async ($, on) => {
  const { calls, clock } = engine(on);
  await $.session.start(start());
  const ui = await $.ui.mount({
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
  } as never);
  expect((await ui.find({ type: "Text", text: /because/ }))?.text).toContain("because");
  await ui.press({ key: "no-rule-2" });
  await clock.advance(10_000);
  expect(answers(calls)).toEqual(["answer rule-2 no --row"]);
  await ui.unmount();
});
