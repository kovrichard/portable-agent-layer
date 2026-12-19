import type { Plugin } from "@opencode/plugin/promise/plugin";

function runGates(directory: string): string | null {
  try {
    const result = Bun.spawnSync(["bun", ".agents/hooks/gates.ts", "--opencode"], {
      cwd: directory,
      stdout: "pipe",
      stderr: "pipe",
    });

    if (result.exitCode === 0) return null;

    const output = [result.stdout.toString(), result.stderr.toString()]
      .map((text) => text.trim())
      .filter(Boolean)
      .join("\n");

    return output || `gates failed with exit code ${result.exitCode}`;
  } catch (error) {
    return error instanceof Error ? error.message : String(error);
  }
}

const LintPlugin: Plugin = {
  id: "lint",
  async setup(ctx) {
    await ctx.session.hook("experimental.idle", async (event) => {
      const failure = runGates(ctx.location.directory);
      if (!failure) return;

      await ctx.session.synthetic({
        sessionID: event.sessionID,
        text: `Repository gates failed:\n\n${failure}`,
        description: "repository gates failed",
      });
    });
  },
};

export default LintPlugin;
