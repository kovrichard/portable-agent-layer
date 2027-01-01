import type { InferenceOptions } from "./inference-types";

const WEB_TOOLS = "WebSearch,WebFetch";
const READ_TOOLS = "Read,Grep,Glob";

/**
 * --tools alone makes the web tools visible; --allowed-tools spares them the prompt.
 * The read tools get no such rule: without one they work inside the folder the
 * call runs in, and a path outside it would need a prompt nobody answers.
 */
export function claudeTools(opts: InferenceOptions): string[] {
  const tools = [
    ...(opts.web ? [WEB_TOOLS] : []),
    ...(opts.readDir ? [READ_TOOLS] : []),
  ].join(",");

  return ["--tools", tools, ...(opts.web ? ["--allowed-tools", WEB_TOOLS] : [])];
}
