import type { Asker } from "../sync/credential-setup";

type Typed = { text: string; end?: "enter" | "cancel" };

/** What one keystroke does to a hidden line: Enter ends it, Ctrl-C cancels, Backspace erases. */
function keystroke(text: string, ch: string): Typed {
  if (ch === "\r" || ch === "\n") return { text, end: "enter" };

  if (ch === "\u0003") return { text, end: "cancel" };

  return { text: ch === "\u007f" || ch === "\b" ? text.slice(0, -1) : text + ch };
}

/** One line typed without echo; only a person at a real terminal can answer. */
export function askHidden(question: string): Promise<string> {
  process.stdout.write(question);
  process.stdin.setRawMode(true);
  process.stdin.resume();

  return new Promise((done, fail) => {
    let typed: Typed = { text: "" };
    const onData = (chunk: Buffer) => {
      for (const ch of chunk.toString("utf8")) {
        typed = keystroke(typed.text, ch);
        if (typed.end) break;
      }

      if (!typed.end) return;
      process.stdin.off("data", onData);
      process.stdin.setRawMode(false);
      process.stdin.pause();
      process.stdout.write("\n");

      if (typed.end === "enter") done(typed.text);
      else fail(new Error("cancelled"));
    };
    process.stdin.on("data", onData);
  });
}

export const terminalAsker = (): Asker => ({
  interactive: Boolean(process.stdin.isTTY && process.stdout.isTTY),
  visible: askLine,
  hidden: askHidden,
});

/** One line from the person at the terminal, or all of stdin when it is piped. */
export async function askLine(question: string): Promise<string> {
  if (!process.stdin.isTTY) return await Bun.stdin.text();
  const { createInterface } = await import("node:readline");
  const rl = createInterface({ input: process.stdin, output: process.stdout });

  return new Promise((done) =>
    rl.question(question, (answer) => {
      rl.close();
      done(answer);
    })
  );
}
