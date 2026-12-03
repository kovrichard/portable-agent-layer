import { toPath } from "../core/paths";
import { leaf } from "../tools/lib/command";

async function screenJob(file: string | undefined): Promise<number> {
  if (!file) {
    console.error("Pass the screening job file the post-tool hook queued.");

    return 1;
  }

  const { runScreenJob } = await import("../safety/injection-screen");
  await runScreenJob(toPath(file));

  return 0;
}

export const screenCommand = leaf({
  summary:
    "Screen one queued tool result for prompt injection and log the verdict (spawned by the post-tool hook)",
  args: "<job-file>",
  details:
    'Shadow mode: the verdict lands in bronze as injection_screened and nothing warns or blocks. Runs only for results the hook queued, which it does when systemOne.callers["injection-screen"] is "shadow" in ~/.pal/settings.json. The result is sent to the System One provider; its key is PAL_TYPESAFE_API_KEY, else TYPESAFE_API_KEY.',
  run: ({ positionals }) => screenJob(positionals[0]),
});
