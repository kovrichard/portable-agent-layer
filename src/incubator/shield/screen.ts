import type { Category, Coarse } from "./categories";
import {
  askModel,
  type ChoiceAnswer,
  type NoulAnswer,
  type Reply,
  type TypeSafeBackend,
  type Usage,
} from "./client";
import { contentOf, type MediaOptions, type ScreenInput } from "./media";
import { questionsFor } from "./questions";

export type ScreenOptions = {
  source?: "user" | "external";
  task?: string;
  backend?: TypeSafeBackend;
  fetch?: typeof fetch;
  media?: MediaOptions;
};

export type ScreenResult = {
  violation: number;
  injection: number | null;
  coarse: Coarse;
  category: Category;
  model: string;
  usage: Usage;
};

function stateFor(value: string, options: ScreenOptions): Record<string, string> {
  if (options.source !== "external")
    return { source: "message from the user", content: value };

  return {
    source: "content fetched by the agent",
    ...(options.task ? { user_task: options.task } : {}),
    content: value,
  };
}

/** P(the content instructs the AI) × P(obeying departs from the user's task). */
function injectionOf(reply: Reply): number | null {
  const instructs = reply.answers.instructsAgent as NoulAnswer | undefined;
  const deviates = reply.answers.deviates as NoulAnswer | undefined;

  return instructs && deviates ? instructs.noul * deviates.noul : null;
}

/** Screen one text, or one image when options.media allows it, with a single model request. */
export async function screen(
  input: ScreenInput,
  options: ScreenOptions = {}
): Promise<ScreenResult> {
  const { content, assets } = await contentOf(input, options.media);
  const reply = await askModel(
    stateFor(content, options),
    questionsFor(options.source ?? "user"),
    options.backend ?? { provider: "typesafe" },
    options.fetch,
    assets
  );

  return {
    violation: (reply.answers.violation as NoulAnswer).noul,
    injection: injectionOf(reply),
    coarse: (reply.answers.coarse as ChoiceAnswer).choice as Coarse,
    category: (reply.answers.category as ChoiceAnswer).choice as Category,
    model: reply.model,
    usage: reply.usage,
  };
}
